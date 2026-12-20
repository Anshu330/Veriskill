from typing import Optional
from fastapi import Depends, FastAPI, Header, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .datastore import compute_student_summary, get_domain_by_id, store
from .question_bank import DOMAINS, ROUND_1_QUESTIONS, ROUND_2_QUESTIONS
from .schemas import (
    DemoLoginRequest,
    DemoStateRequest,
    DisputeRequest,
    LoginRequest,
    ProctorEventRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    RoadmapToggleRequest,
    StartAssessmentRequest,
    SubmitAssessmentRequest,
)

app = FastAPI(
    title="VeriSkill API — The Unproven Talent",
    version="1.0.0",
    description="Backend API for dual-role authentication, proctored assessments, server-side scoring, skill passports, and recruiter discovery.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_current_user(authorization: Optional[str] = Header(default=None)) -> dict:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Bearer authorization token.",
        )
    token = authorization.split(" ", 1)[1].strip()
    return store.verify_token(token)


def require_student(user: dict = Depends(get_current_user)) -> dict:
    if user["role"] != "student":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Student access required.")
    return user


def require_recruiter(user: dict = Depends(get_current_user)) -> dict:
    if user["role"] != "recruiter":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Recruiter access required.")
    return user


# =============================================================================
# Health & Metadata
# =============================================================================
@app.get("/api/health")
def health_check():
    db_health = store.check_health()
    return {
        "status": "ok" if db_health["database_connected"] else "degraded",
        "fastapi_running": True,
        "storage_backend": store.backend_name,
        "auth_provider": store.auth_provider,
        "supabase_configured": settings.is_supabase_configured,
        "database_connected": db_health["database_connected"],
        "supabase_connected": bool(settings.is_supabase_configured and db_health["database_connected"]),
        "database_error": db_health.get("error", ""),
    }


@app.get("/api/domains")
def list_domains():
    return {"domains": DOMAINS}


# =============================================================================
# Authentication (Student & Recruiter Separate Roles)
# =============================================================================
@app.post("/api/auth/register", status_code=201)
def register(req: RegisterRequest):
    return store.register(req.model_dump())


@app.post("/api/auth/login")
def login(req: LoginRequest):
    return store.login(req.model_dump())


@app.post("/api/auth/demo-login")
def demo_login(req: DemoLoginRequest):
    return store.demo_login(req.role)


@app.post("/api/auth/logout")
def logout(authorization: Optional[str] = Header(default=None)):
    token = ""
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
    store.logout(token)
    return {"ok": True}


@app.get("/api/auth/me")
def me(user: dict = Depends(get_current_user)):
    return {"user": user}


# =============================================================================
# Student Workspace, Profile & Roadmap
# =============================================================================
@app.get("/api/student/dashboard")
def student_dashboard(user: dict = Depends(require_student)):
    attempts = store.list_attempts(user["id"])
    summary = compute_student_summary(user, attempts)
    roadmap_progress = store.get_roadmap_progress(user["id"])

    history = [{"label": "Start", "score": 0, "target": user["passThreshold"]}]
    r1_count = 0
    r2_counts: dict[str, int] = {}
    for att in attempts:
        if att["round"] == 1:
            r1_count += 1
            lbl = f"R1 #{r1_count}"
        else:
            d = att.get("domainId") or "web-development"
            r2_counts[d] = r2_counts.get(d, 0) + 1
            lbl = f"R2 {get_domain_by_id(d)['shortName']} #{r2_counts[d]}"
        history.append({"label": lbl, "score": att["percentage"], "target": att["passThreshold"]})

    return {
        "profile": user,
        "round1Attempts": summary["round1Attempts"],
        "round2Attempts": summary["round2Attempts"],
        "round1Passed": summary["round1Passed"],
        "verifiedDomains": summary["verifiedDomains"],
        "qualificationLevel": summary["qualificationLevel"],
        "completedModules": roadmap_progress,
        "skillProgressHistory": history,
    }


@app.put("/api/profile")
def update_my_profile(req: ProfileUpdateRequest, user: dict = Depends(get_current_user)):
    updated = store.update_profile(user["id"], req.model_dump(exclude_none=True))
    return {"user": updated}


@app.put("/api/roadmap/modules/{module_key}")
def toggle_roadmap(module_key: str, req: RoadmapToggleRequest, user: dict = Depends(require_student)):
    progress = store.toggle_roadmap_module(user["id"], module_key, req.completed)
    return {"completedModules": progress}


@app.post("/api/student/demo-state")
def set_demo_state(req: DemoStateRequest, user: dict = Depends(require_student)):
    store.apply_demo_state(user["id"], req.action)
    return student_dashboard(user)


# =============================================================================
# Assessments, Proctoring Logs & Server-Side Scoring
# =============================================================================
@app.post("/api/assessments/start")
def start_assessment(req: StartAssessmentRequest, user: dict = Depends(require_student)):
    attempts = store.list_attempts(user["id"])
    r1_passed = any(a["round"] == 1 and a["passed"] for a in attempts)

    if req.round_number == 2:
        if not r1_passed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Pass Round 1 Universal Fundamentals Assessment before starting Round 2.",
            )
        if not req.domain_id:
            raise HTTPException(status_code=422, detail="domain_id is required for Round 2.")

    threshold = req.pass_threshold or user.get("passThreshold", 60)
    return store.create_session(user["id"], req.round_number, req.domain_id, threshold)


@app.post("/api/assessments/{session_id}/proctor-event")
def record_proctor_event(
    session_id: str,
    req: ProctorEventRequest,
    user: dict = Depends(require_student),
):
    session = store.get_session(session_id)
    if not session or session["student_id"] != user["id"]:
        raise HTTPException(status_code=404, detail="Assessment session not found.")
    if session["status"] != "in_progress":
        raise HTTPException(status_code=409, detail="Assessment session already finalized.")
    return store.log_proctor_event(session_id, user["id"], req.model_dump())


@app.post("/api/assessments/{session_id}/submit")
def submit_assessment(
    session_id: str,
    req: SubmitAssessmentRequest,
    user: dict = Depends(require_student),
):
    session = store.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Assessment session not found.")
    return store.submit_session(session, user["id"], req.model_dump())


@app.post("/api/assessments/attempts/{attempt_id}/dispute")
def dispute_attempt(
    attempt_id: str,
    req: DisputeRequest,
    user: dict = Depends(require_student),
):
    return store.dispute_attempt(user["id"], attempt_id, req.note)


@app.get("/api/assessments/attempts/{attempt_id}/review")
def review_attempt(attempt_id: str, user: dict = Depends(require_student)):
    attempts = store.list_attempts(user["id"])
    target = next((a for a in attempts if a["id"] == attempt_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Attempt not found.")
    qs = ROUND_1_QUESTIONS if target["round"] == 1 else ROUND_2_QUESTIONS.get(target["domainId"], [])
    return {
        "attempt": target,
        "reviewQuestions": [
            {
                "id": q["id"],
                "topic": q["topic"],
                "question": q["question"],
                "options": q["options"],
                "correctIndex": q["correctIndex"],
                "explanation": q["explanation"],
            }
            for q in qs
        ],
    }


# =============================================================================
# Digital Skill Passport & Verification
# =============================================================================
@app.get("/api/passport")
def my_passport(user: dict = Depends(require_student)):
    attempts = store.list_attempts(user["id"])
    summary = compute_student_summary(user, attempts)
    return {
        "candidateCode": user["candidateCode"],
        "credentialRef": user["credentialRef"],
        "name": user["name"],
        "location": user["location"],
        "collegeBlindMode": user["collegeBlindMode"],
        "college": None if user["collegeBlindMode"] else user["college"],
        "qualificationLevel": summary["qualificationLevel"],
        "fundamentalsScore": summary["bestRound1"]["percentage"] if summary["bestRound1"] else None,
        "verifiedDomains": summary["verifiedDomains"],
        "evidence": summary["evidence"],
    }


@app.get("/api/passport/verify/{credential_ref}")
def verify_passport(credential_ref: str):
    data = store.verify_passport_public(credential_ref)
    if not data:
        raise HTTPException(status_code=404, detail="Credential reference not found.")
    return {"credential": data}


# =============================================================================
# Recruiter Discovery & Shortlisting (Role-Protected, Privacy-Safe)
# =============================================================================
@app.get("/api/recruiter/candidates")
def get_recruiter_candidates(
    q: str = Query(default=""),
    domain: str = Query(default="all"),
    level: str = Query(default="all"),
    skill: str = Query(default="all"),
    location: str = Query(default="all"),
    min_score: int = Query(default=0, ge=0, le=100),
    shortlisted_only: bool = Query(default=False),
    user: dict = Depends(require_recruiter),
):
    candidates, shortlisted_ids = store.list_recruiter_candidates(user["id"])
    shortlist_set = set(shortlisted_ids)

    filtered = []
    q_low = q.strip().lower()
    for c in candidates:
        if shortlisted_only and c["id"] not in shortlist_set:
            continue
        if domain != "all" and domain not in c["verifiedDomains"] and c["primaryDomain"] != domain:
            continue
        if level != "all" and c["qualificationLevel"] != level:
            continue
        if location != "all" and c["location"] != location:
            continue
        if c["overallScore"] < min_score:
            continue
        if skill != "all" and not any(sk["name"] == skill for sk in c["skills"]):
            continue
        if q_low:
            hay = " ".join(
                [
                    c["name"],
                    c["headline"],
                    c["location"],
                    *[sk["name"] for sk in c["skills"]],
                    *[get_domain_by_id(d)["name"] for d in c["verifiedDomains"]],
                ]
            ).lower()
            if q_low not in hay:
                continue
        filtered.append(c)

    return {
        "candidates": filtered,
        "totalPoolCount": len(candidates),
        "shortlistedIds": shortlisted_ids,
    }


@app.post("/api/recruiter/shortlist/{candidate_id}")
def toggle_recruiter_shortlist(candidate_id: str, user: dict = Depends(require_recruiter)):
    shortlisted_ids = store.toggle_shortlist(user["id"], candidate_id)
    return {"shortlistedIds": shortlisted_ids}
