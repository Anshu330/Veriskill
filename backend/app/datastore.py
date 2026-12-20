import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import jwt
from fastapi import HTTPException, status

from .config import settings
from .question_bank import (
    DOMAINS,
    ROUND_1_QUESTIONS,
    ROUND_2_QUESTIONS,
    SEED_RECRUITER_CANDIDATES,
)


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def today_date() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def compute_initials(name: str) -> str:
    parts = [p for p in (name or "").split() if p]
    return "".join(p[0].upper() for p in parts[:2]) or "VS"


def hash_password_pbkdf2(password: str, salt_hex: Optional[str] = None) -> tuple[str, str]:
    salt = salt_hex or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        bytes.fromhex(salt),
        120_000,
    ).hex()
    return salt, digest


def verify_password_pbkdf2(password: str, salt_hex: str, expected_hash: str) -> bool:
    _, computed = hash_password_pbkdf2(password, salt_hex)
    return hmac.compare_digest(computed, expected_hash)


def build_topic_breakdown(questions: list[dict], answers: dict[str, int]) -> list[dict]:
    buckets: dict[str, dict] = {}
    for idx, q in enumerate(questions):
        topic = q["topic"]
        if topic not in buckets:
            buckets[topic] = {"topic": topic, "correct": 0, "total": 0}
        buckets[topic]["total"] += 1
        chosen = answers.get(str(idx))
        if chosen is None and idx in answers:
            chosen = answers[idx]
        if chosen == q["correctIndex"]:
            buckets[topic]["correct"] += 1
    return [
        {
            **b,
            "percentage": round((b["correct"] / max(1, b["total"])) * 100),
        }
        for b in buckets.values()
    ]


def get_domain_by_id(domain_id: str) -> dict:
    for d in DOMAINS:
        if d["id"] == domain_id:
            return d
    return DOMAINS[0]


def compute_student_summary(profile: dict, attempts: list[dict]) -> dict:
    r1_attempts = [a for a in attempts if a["round"] == 1]
    r2_attempts_map: dict[str, list[dict]] = {}
    for a in attempts:
        if a["round"] == 2 and a.get("domainId"):
            r2_attempts_map.setdefault(a["domainId"], []).append(a)

    r1_passed = any(a["passed"] for a in r1_attempts)
    best_r1 = max(r1_attempts, key=lambda a: a["percentage"], default=None)
    verified_domains = [
        dom_id
        for dom_id, dom_list in r2_attempts_map.items()
        if any(a["passed"] for a in dom_list)
    ]

    if verified_domains:
        qual_level = "Skilled"
    elif r1_passed:
        qual_level = "Semi-Skilled"
    elif r1_attempts:
        qual_level = "In Progress"
    else:
        qual_level = "Not Started"

    # Build sanitized candidate snapshot (no email, phone, or failed attempt history)
    skills: list[dict] = []
    if verified_domains:
        dom_id = verified_domains[0]
        passed_list = [a for a in r2_attempts_map[dom_id] if a["passed"]]
        best_r2 = max(passed_list, key=lambda a: a["percentage"])
        for tb in best_r2["topicBreakdown"]:
            skills.append({"name": tb["topic"], "score": tb["percentage"], "verified": True})
    if best_r1:
        for tb in best_r1["topicBreakdown"][:3]:
            if not any(s["name"] == tb["topic"] for s in skills):
                skills.append({"name": tb["topic"], "score": tb["percentage"], "verified": True})

    best_overall = 0
    if best_r1:
        if verified_domains:
            best_r2_score = max(
                max(a["percentage"] for a in r2_attempts_map[d] if a["passed"])
                for d in verified_domains
            )
            best_overall = round((best_r1["percentage"] + best_r2_score) / 2)
        else:
            best_overall = best_r1["percentage"]

    evidence: list[dict] = []
    if r1_passed and best_r1:
        evidence.append({
            "title": "Universal Fundamentals Verification (Round 1)",
            "stack": "6 Core Dimensions",
            "summary": f"Passed with {best_r1['percentage']}% verified fundamentals score.",
        })
    for dom_id in verified_domains:
        dom = get_domain_by_id(dom_id)
        best_d = max(a["percentage"] for a in r2_attempts_map[dom_id] if a["passed"])
        evidence.append({
            "title": f"{dom['name']} Verification (Round 2)",
            "stack": ", ".join(dom["skills"][:3]),
            "summary": f"Earned Skilled status with {best_d}% verified assessment score.",
        })

    return {
        "round1Passed": r1_passed,
        "bestRound1": best_r1,
        "verifiedDomains": verified_domains,
        "qualificationLevel": qual_level,
        "overallScore": best_overall,
        "skills": skills,
        "evidence": evidence,
        "round1Attempts": r1_attempts,
        "round2Attempts": r2_attempts_map,
    }


# =============================================================================
# Local SQLite DataStore (Active when SUPABASE_URL is not configured)
# =============================================================================
class LocalSQLiteDataStore:
    backend_name = "local_sqlite_dev"
    auth_provider = "local_pbkdf2_dev"

    def __init__(self, db_path: str):
        self.db_path = db_path
        os.makedirs(os.path.dirname(db_path) or ".", exist_ok=True)
        self._init_db()

    def _conn(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    def _init_db(self) -> None:
        with self._conn() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    role TEXT NOT NULL CHECK (role IN ('student', 'recruiter')),
                    full_name TEXT NOT NULL,
                    email TEXT NOT NULL,
                    phone TEXT NOT NULL DEFAULT '',
                    password_salt TEXT NOT NULL,
                    password_hash TEXT NOT NULL,
                    location TEXT NOT NULL DEFAULT '',
                    headline TEXT NOT NULL DEFAULT '',
                    college TEXT NOT NULL DEFAULT '',
                    college_blind_mode INTEGER NOT NULL DEFAULT 1,
                    availability TEXT NOT NULL DEFAULT '',
                    company TEXT NOT NULL DEFAULT '',
                    designation TEXT NOT NULL DEFAULT '',
                    candidate_code TEXT UNIQUE,
                    credential_ref TEXT UNIQUE,
                    preferred_language TEXT NOT NULL DEFAULT 'en',
                    preferred_theme TEXT NOT NULL DEFAULT 'dark',
                    pass_threshold INTEGER NOT NULL DEFAULT 60,
                    created_at TEXT NOT NULL,
                    UNIQUE (email, role)
                );

                CREATE TABLE IF NOT EXISTS assessment_sessions (
                    id TEXT PRIMARY KEY,
                    student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    round_number INTEGER NOT NULL,
                    domain_id TEXT,
                    question_ids TEXT NOT NULL,
                    duration_minutes INTEGER NOT NULL,
                    pass_threshold INTEGER NOT NULL,
                    status TEXT NOT NULL DEFAULT 'in_progress',
                    started_at TEXT NOT NULL,
                    ended_at TEXT
                );

                CREATE TABLE IF NOT EXISTS assessment_attempts (
                    id TEXT PRIMARY KEY,
                    session_id TEXT,
                    student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    round_number INTEGER NOT NULL,
                    domain_id TEXT,
                    date TEXT NOT NULL,
                    timestamp TEXT NOT NULL,
                    correct INTEGER NOT NULL,
                    incorrect INTEGER NOT NULL,
                    total INTEGER NOT NULL,
                    percentage INTEGER NOT NULL,
                    passed INTEGER NOT NULL,
                    time_taken_seconds INTEGER NOT NULL,
                    pass_threshold INTEGER NOT NULL,
                    topic_breakdown TEXT NOT NULL,
                    answers TEXT NOT NULL,
                    auto_submitted INTEGER NOT NULL DEFAULT 0,
                    termination_reason TEXT NOT NULL DEFAULT '',
                    termination_timestamp TEXT NOT NULL DEFAULT '',
                    proctoring_summary TEXT,
                    dispute_note TEXT NOT NULL DEFAULT '',
                    dispute_status TEXT NOT NULL DEFAULT '',
                    disputed_at TEXT NOT NULL DEFAULT ''
                );

                CREATE TABLE IF NOT EXISTS proctoring_logs (
                    id TEXT PRIMARY KEY,
                    session_id TEXT NOT NULL REFERENCES assessment_sessions(id) ON DELETE CASCADE,
                    student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    source TEXT NOT NULL DEFAULT 'camera',
                    event_type TEXT NOT NULL,
                    severity TEXT NOT NULL,
                    confidence REAL,
                    warning_count INTEGER NOT NULL DEFAULT 0,
                    message TEXT NOT NULL,
                    metadata TEXT NOT NULL,
                    occurred_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS roadmap_progress (
                    student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    module_key TEXT NOT NULL,
                    completed INTEGER NOT NULL DEFAULT 0,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY (student_id, module_key)
                );

                CREATE TABLE IF NOT EXISTS recruiter_shortlists (
                    recruiter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    candidate_id TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    PRIMARY KEY (recruiter_id, candidate_id)
                );
                """
            )
            cols = {r[1] for r in conn.execute("PRAGMA table_info(proctoring_logs)").fetchall()}
            if "source" not in cols:
                conn.execute("ALTER TABLE proctoring_logs ADD COLUMN source TEXT NOT NULL DEFAULT 'camera'")
            if "confidence" not in cols:
                conn.execute("ALTER TABLE proctoring_logs ADD COLUMN confidence REAL")
            if "warning_count" not in cols:
                conn.execute("ALTER TABLE proctoring_logs ADD COLUMN warning_count INTEGER NOT NULL DEFAULT 0")
            conn.commit()

    def check_health(self) -> dict:
        try:
            with self._conn() as conn:
                conn.execute("SELECT 1").fetchone()
                conn.execute("SELECT COUNT(*) FROM users").fetchone()
            return {"database_connected": True, "error": ""}
        except Exception as exc:
            return {"database_connected": False, "error": str(exc)}

    def logout(self, token: str = "") -> None:
        return None

    def _issue_token(self, user_row: dict) -> str:
        payload = {
            "sub": user_row["id"],
            "role": user_row["role"],
            "email": user_row["email"],
            "exp": datetime.now(timezone.utc) + timedelta(days=7),
        }
        return jwt.encode(payload, settings.LOCAL_JWT_SECRET, algorithm="HS256")

    def verify_token(self, token: str) -> dict:
        try:
            decoded = jwt.decode(token, settings.LOCAL_JWT_SECRET, algorithms=["HS256"])
        except jwt.PyJWTError:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired session token.")
        profile = self.get_profile(decoded["sub"])
        if not profile:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account not found.")
        return profile

    def _row_to_profile(self, row: sqlite3.Row) -> dict:
        d = dict(row)
        return {
            "id": d["id"],
            "role": d["role"],
            "name": d["full_name"],
            "email": d["email"],
            "phone": d["phone"],
            "location": d["location"],
            "headline": d["headline"],
            "college": d["college"],
            "collegeBlindMode": bool(d["college_blind_mode"]),
            "availability": d["availability"],
            "company": d["company"],
            "designation": d["designation"],
            "candidateCode": d["candidate_code"],
            "credentialRef": d["credential_ref"],
            "initials": compute_initials(d["full_name"]),
            "preferredLanguage": d["preferred_language"],
            "preferredTheme": d["preferred_theme"],
            "passThreshold": d["pass_threshold"],
            "authMode": self.auth_provider,
        }

    def register(self, req: dict) -> dict:
        email = req["email"].strip().lower()
        role = req["role"]
        with self._conn() as conn:
            existing = conn.execute(
                "SELECT id FROM users WHERE email = ?", (email,)
            ).fetchone()
            if existing:
                raise HTTPException(status_code=409, detail="An account with this email already exists.")

            user_id = f"{role}-{uuid.uuid4().hex[:12]}"
            salt, pw_hash = hash_password_pbkdf2(req["password"])
            code_num = secrets.randbelow(9000) + 1000
            initials = compute_initials(req["name"])
            cand_code = f"VS-2026-{code_num}" if role == "student" else None
            cred_ref = f"MOCK-CRED-{initials}-{code_num}" if role == "student" else None

            conn.execute(
                """
                INSERT INTO users (
                    id, role, full_name, email, phone, password_salt, password_hash,
                    location, headline, college, availability,
                    company, designation, candidate_code, credential_ref, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, '', '', '', '', ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    role,
                    req["name"].strip(),
                    email,
                    (req.get("phone") or "").strip(),
                    salt,
                    pw_hash,
                    (req.get("company") or "").strip(),
                    (req.get("designation") or "").strip(),
                    cand_code,
                    cred_ref,
                    now_iso(),
                ),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            profile = self._row_to_profile(row)
            token = self._issue_token(profile)
            return {"access_token": token, "token_type": "bearer", "user": profile}

    def login(self, req: dict) -> dict:
        email = req["email"].strip().lower()
        role = req["role"]
        with self._conn() as conn:
            row = conn.execute(
                "SELECT * FROM users WHERE email = ? AND role = ?", (email, role)
            ).fetchone()
            if not row:
                other = conn.execute("SELECT role FROM users WHERE email = ?", (email,)).fetchone()
                if other:
                    raise HTTPException(
                        status_code=403,
                        detail=f"ROLE_MISMATCH: This email is registered as a {other['role']}.",
                    )
                raise HTTPException(status_code=401, detail="Invalid email or password.")

            if not verify_password_pbkdf2(req["password"], row["password_salt"], row["password_hash"]):
                raise HTTPException(status_code=401, detail="Invalid email or password.")

            profile = self._row_to_profile(row)
            token = self._issue_token(profile)
            return {"access_token": token, "token_type": "bearer", "user": profile}

    def demo_login(self, role: str) -> dict:
        if role == "recruiter":
            email = "neha.kapoor@talent-demo.example"
            name = "Neha Kapoor"
            company = "MeritFirst Labs"
            designation = "Lead Technical Recruiter"
            uid = "demo-recruiter-01"
        else:
            email = "aarav.sharma@example.edu"
            name = "Aarav Sharma"
            company = ""
            designation = ""
            uid = "demo-student-01"

        with self._conn() as conn:
            row = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
            if not row:
                salt, pw_hash = hash_password_pbkdf2("DemoUser#2026!")
                conn.execute(
                    """
                    INSERT INTO users (
                        id, role, full_name, email, phone, password_salt, password_hash,
                        location, headline, college, company, designation,
                        candidate_code, credential_ref, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        uid,
                        role,
                        name,
                        email,
                        "+919876543210",
                        salt,
                        pw_hash,
                        "Jaipur, RJ",
                        "Aspiring Full-Stack Engineer",
                        "Government Engineering College, Ajmer",
                        company,
                        designation,
                        "VS-2026-9042" if role == "student" else None,
                        "MOCK-CRED-AS-9042" if role == "student" else None,
                        now_iso(),
                    ),
                )
                if role == "recruiter":
                    conn.execute(
                        "INSERT OR IGNORE INTO recruiter_shortlists (recruiter_id, candidate_id, created_at) VALUES (?, ?, ?)",
                        (uid, "cand-a-ananya", now_iso()),
                    )
                conn.commit()
                row = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()

            profile = self._row_to_profile(row)
            token = self._issue_token(profile)
            return {"access_token": token, "token_type": "bearer", "user": profile}

    def get_profile(self, user_id: str) -> Optional[dict]:
        with self._conn() as conn:
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            return self._row_to_profile(row) if row else None

    def update_profile(self, user_id: str, updates: dict) -> dict:
        col_map = {
            "name": "full_name",
            "phone": "phone",
            "location": "location",
            "headline": "headline",
            "college": "college",
            "availability": "availability",
            "company": "company",
            "designation": "designation",
            "college_blind_mode": "college_blind_mode",
            "preferred_language": "preferred_language",
            "preferred_theme": "preferred_theme",
            "pass_threshold": "pass_threshold",
        }
        sets = []
        params = []
        for key, col in col_map.items():
            if key in updates and updates[key] is not None:
                val = int(updates[key]) if key == "college_blind_mode" else updates[key]
                sets.append(f"{col} = ?")
                params.append(val)
        if sets:
            params.append(user_id)
            with self._conn() as conn:
                conn.execute(f"UPDATE users SET {', '.join(sets)} WHERE id = ?", params)
                conn.commit()
        profile = self.get_profile(user_id)
        if not profile:
            raise HTTPException(status_code=404, detail="Profile not found.")
        return profile

    def list_attempts(self, student_id: str) -> list[dict]:
        with self._conn() as conn:
            rows = conn.execute(
                "SELECT * FROM assessment_attempts WHERE student_id = ? ORDER BY timestamp ASC",
                (student_id,),
            ).fetchall()
            out = []
            for r in rows:
                d = dict(r)
                out.append({
                    "id": d["id"],
                    "sessionId": d["session_id"],
                    "round": d["round_number"],
                    "domainId": d["domain_id"],
                    "date": d["date"],
                    "timestamp": d["timestamp"],
                    "correct": d["correct"],
                    "incorrect": d["incorrect"],
                    "total": d["total"],
                    "percentage": d["percentage"],
                    "passed": bool(d["passed"]),
                    "timeTakenSeconds": d["time_taken_seconds"],
                    "passThreshold": d["pass_threshold"],
                    "topicBreakdown": json.loads(d["topic_breakdown"]),
                    "answers": json.loads(d["answers"]),
                    "autoSubmitted": bool(d["auto_submitted"]),
                    "terminationReason": d["termination_reason"],
                    "terminationTimestamp": d["termination_timestamp"],
                    "proctoringSummary": json.loads(d["proctoring_summary"]) if d["proctoring_summary"] else None,
                    "disputeNote": d["dispute_note"],
                    "disputeStatus": d["dispute_status"],
                })
            return out

    def create_session(self, student_id: str, round_number: int, domain_id: Optional[str], pass_threshold: int) -> dict:
        questions = ROUND_1_QUESTIONS if round_number == 1 else ROUND_2_QUESTIONS.get(domain_id or "", [])
        if not questions:
            raise HTTPException(status_code=404, detail="Requested domain question bank not found.")
        session_id = f"sess-{uuid.uuid4().hex[:14]}"
        q_ids = [q["id"] for q in questions]
        duration = 15
        with self._conn() as conn:
            conn.execute(
                """
                INSERT INTO assessment_sessions (
                    id, student_id, round_number, domain_id, question_ids, duration_minutes, pass_threshold, status, started_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'in_progress', ?)
                """,
                (session_id, student_id, round_number, domain_id, json.dumps(q_ids), duration, pass_threshold, now_iso()),
            )
            conn.commit()
        sanitized_questions = [
            {
                "id": q["id"],
                "topic": q["topic"],
                "difficulty": q["difficulty"],
                "question": q["question"],
                "options": q["options"],
            }
            for q in questions
        ]
        return {
            "sessionId": session_id,
            "roundNumber": round_number,
            "domainId": domain_id,
            "durationMinutes": duration,
            "passThreshold": pass_threshold,
            "questions": sanitized_questions,
        }

    def get_session(self, session_id: str) -> Optional[dict]:
        with self._conn() as conn:
            row = conn.execute("SELECT * FROM assessment_sessions WHERE id = ?", (session_id,)).fetchone()
            if not row:
                return None
            d = dict(row)
            d["question_ids"] = json.loads(d["question_ids"])
            return d

    def log_proctor_event(self, session_id: str, student_id: str, payload: dict) -> dict:
        event_id = f"proc-{uuid.uuid4().hex[:12]}"
        occurred = payload.get("occurred_at") or now_iso()
        severity = payload["severity"]
        source = payload.get("source") or "camera"
        confidence = payload.get("confidence")
        with self._conn() as conn:
            row = conn.execute(
                "SELECT COUNT(*) AS cnt FROM proctoring_logs WHERE session_id = ? AND severity IN ('Warning', 'Critical')",
                (session_id,),
            ).fetchone()
            prev_warnings = int(row["cnt"]) if row else 0
            if severity in ("Warning", "Critical"):
                warning_count = min(3, prev_warnings + 1)
                if warning_count >= 3:
                    severity = "Critical"
            else:
                warning_count = min(3, prev_warnings)

            conn.execute(
                """
                INSERT INTO proctoring_logs (
                    id, session_id, student_id, source, event_type, severity, confidence, warning_count, message, metadata, occurred_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    event_id,
                    session_id,
                    student_id,
                    source,
                    payload["event_type"],
                    severity,
                    confidence,
                    warning_count,
                    payload["message"],
                    json.dumps(payload.get("metadata") or {}),
                    occurred,
                ),
            )
            conn.commit()
        return {
            "id": event_id,
            "logged": True,
            "occurredAt": occurred,
            "warningCount": warning_count,
            "maxWarnings": 3,
            "severity": severity,
            "shouldAutoSubmit": warning_count >= 3 or severity == "Critical",
        }

    def submit_session(self, session: dict, student_id: str, payload: dict) -> dict:
        if session["student_id"] != student_id:
            raise HTTPException(status_code=403, detail="Cannot submit another student's session.")
        if session["status"] != "in_progress":
            raise HTTPException(status_code=409, detail="This assessment session has already been finalized.")

        with self._conn() as conn:
            srv_logs = conn.execute(
                "SELECT severity, warning_count, message FROM proctoring_logs WHERE session_id = ? ORDER BY occurred_at ASC",
                (session["id"],),
            ).fetchall()
        srv_warnings = sum(1 for r in srv_logs if r["severity"] in ("Warning", "Critical"))
        srv_critical = any(r["severity"] == "Critical" for r in srv_logs) or srv_warnings >= 3

        round_num = session["round_number"]
        domain_id = session["domain_id"]
        questions = ROUND_1_QUESTIONS if round_num == 1 else ROUND_2_QUESTIONS[domain_id]
        answers = payload.get("answers") or {}
        auto_submitted = bool(payload.get("auto_submitted")) or srv_critical
        threshold = session["pass_threshold"]

        correct = 0
        for idx, q in enumerate(questions):
            chosen = answers.get(str(idx))
            if chosen is None and idx in answers:
                chosen = answers[idx]
            if chosen == q["correctIndex"]:
                correct += 1

        total = len(questions)
        percentage = round((correct / max(1, total)) * 100)
        passed = (not auto_submitted) and (percentage >= threshold)
        topic_breakdown = build_topic_breakdown(questions, answers)

        attempt_id = f"att-{uuid.uuid4().hex[:12]}"
        ts = now_iso()
        date_str = today_date()
        term_reason = payload.get("termination_reason") or ""
        term_ts = payload.get("termination_timestamp") or (ts if auto_submitted else "")
        proctor_sum = payload.get("proctoring_summary")

        with self._conn() as conn:
            conn.execute(
                "UPDATE assessment_sessions SET status = ?, ended_at = ? WHERE id = ?",
                ("terminated" if auto_submitted else "completed", ts, session["id"]),
            )
            conn.execute(
                """
                INSERT INTO assessment_attempts (
                    id, session_id, student_id, round_number, domain_id, date, timestamp,
                    correct, incorrect, total, percentage, passed, time_taken_seconds, pass_threshold,
                    topic_breakdown, answers, auto_submitted, termination_reason, termination_timestamp, proctoring_summary
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    attempt_id,
                    session["id"],
                    student_id,
                    round_num,
                    domain_id,
                    date_str,
                    ts,
                    correct,
                    total - correct,
                    total,
                    percentage,
                    int(passed),
                    int(payload.get("time_taken_seconds") or 60),
                    threshold,
                    json.dumps(topic_breakdown),
                    json.dumps(answers),
                    int(auto_submitted),
                    term_reason,
                    term_ts,
                    json.dumps(proctor_sum) if proctor_sum else None,
                ),
            )
            conn.commit()

        # Return graded result + explanations for post-submission review
        explanations = [
            {
                "id": q["id"],
                "topic": q["topic"],
                "question": q["question"],
                "options": q["options"],
                "correctIndex": q["correctIndex"],
                "explanation": q["explanation"],
            }
            for q in questions
        ]
        return {
            "id": attempt_id,
            "sessionId": session["id"],
            "round": round_num,
            "domainId": domain_id,
            "date": date_str,
            "timestamp": ts,
            "correct": correct,
            "incorrect": total - correct,
            "total": total,
            "percentage": percentage,
            "passed": passed,
            "timeTakenSeconds": int(payload.get("time_taken_seconds") or 60),
            "passThreshold": threshold,
            "topicBreakdown": topic_breakdown,
            "answers": answers,
            "autoSubmitted": auto_submitted,
            "terminationReason": term_reason,
            "terminationTimestamp": term_ts,
            "proctoringSummary": proctor_sum,
            "disputeNote": "",
            "disputeStatus": "",
            "reviewQuestions": explanations,
        }

    def dispute_attempt(self, student_id: str, attempt_id: str, note: str) -> dict:
        with self._conn() as conn:
            row = conn.execute(
                "SELECT * FROM assessment_attempts WHERE id = ? AND student_id = ?",
                (attempt_id, student_id),
            ).fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Attempt not found.")
            conn.execute(
                """
                UPDATE assessment_attempts
                SET dispute_note = ?, dispute_status = 'Pending Human Review', disputed_at = ?
                WHERE id = ?
                """,
                (note.strip(), now_iso(), attempt_id),
            )
            conn.commit()
        return {"attemptId": attempt_id, "disputeNote": note.strip(), "disputeStatus": "Pending Human Review"}

    def get_roadmap_progress(self, student_id: str) -> dict[str, bool]:
        with self._conn() as conn:
            rows = conn.execute(
                "SELECT module_key, completed FROM roadmap_progress WHERE student_id = ?",
                (student_id,),
            ).fetchall()
            return {r["module_key"]: bool(r["completed"]) for r in rows}

    def toggle_roadmap_module(self, student_id: str, module_key: str, completed: bool) -> dict[str, bool]:
        with self._conn() as conn:
            conn.execute(
                """
                INSERT INTO roadmap_progress (student_id, module_key, completed, updated_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(student_id, module_key) DO UPDATE SET completed = excluded.completed, updated_at = excluded.updated_at
                """,
                (student_id, module_key, int(completed), now_iso()),
            )
            conn.commit()
        return self.get_roadmap_progress(student_id)

    def verify_passport_public(self, credential_ref: str) -> Optional[dict]:
        # Check seeded candidates first
        for c in SEED_RECRUITER_CANDIDATES:
            if c["credentialRef"] == credential_ref:
                return c
        # Check registered students
        with self._conn() as conn:
            row = conn.execute(
                "SELECT * FROM users WHERE credential_ref = ? AND role = 'student'",
                (credential_ref,),
            ).fetchone()
            if not row:
                return None
            prof = self._row_to_profile(row)
            attempts = self.list_attempts(prof["id"])
            summary = compute_student_summary(prof, attempts)
            return {
                "candidateCode": prof["candidateCode"],
                "name": prof["name"],
                "initials": prof["initials"],
                "location": prof["location"],
                "collegeHidden": prof["collegeBlindMode"],
                "college": None if prof["collegeBlindMode"] else prof["college"],
                "qualificationLevel": summary["qualificationLevel"],
                "fundamentalsScore": summary["bestRound1"]["percentage"] if summary["bestRound1"] else None,
                "verifiedDomains": summary["verifiedDomains"],
                "credentialRef": prof["credentialRef"],
                "evidence": summary["evidence"],
            }

    def list_recruiter_candidates(self, recruiter_id: str) -> tuple[list[dict], list[str]]:
        candidates = []
        with self._conn() as conn:
            student_rows = conn.execute("SELECT * FROM users WHERE role = 'student'").fetchall()
            for sr in student_rows:
                prof = self._row_to_profile(sr)
                attempts = self.list_attempts(prof["id"])
                summary = compute_student_summary(prof, attempts)
                if not summary["round1Passed"]:
                    continue
                candidates.append({
                    "id": prof["id"],
                    "isCurrentStudent": prof["id"] == "demo-student-01",
                    "candidateCode": prof["candidateCode"],
                    "name": prof["name"],
                    "initials": prof["initials"],
                    "avatarColor": "linear-gradient(135deg, #2e43d8, #7c3aed)",
                    "headline": (
                        f"{get_domain_by_id(summary['verifiedDomains'][0])['name']} Verified Builder"
                        if summary["verifiedDomains"]
                        else "Fundamentals Verified Candidate"
                    ),
                    "location": prof["location"],
                    "backgroundNote": "College Hidden (Blind Mode)" if prof["collegeBlindMode"] else prof["college"],
                    "qualificationLevel": summary["qualificationLevel"],
                    "fundamentalsVerified": True,
                    "fundamentalsScore": summary["bestRound1"]["percentage"],
                    "verifiedDomains": summary["verifiedDomains"],
                    "primaryDomain": summary["verifiedDomains"][0] if summary["verifiedDomains"] else "web-development",
                    "overallScore": summary["overallScore"],
                    "issuedDate": today_date(),
                    "credentialRef": prof["credentialRef"],
                    "skills": summary["skills"],
                    "evidence": summary["evidence"],
                    "availability": prof["availability"],
                })

            shortlist_rows = conn.execute(
                "SELECT candidate_id FROM recruiter_shortlists WHERE recruiter_id = ?",
                (recruiter_id,),
            ).fetchall()
            shortlisted_ids = [r["candidate_id"] for r in shortlist_rows]

        return candidates + SEED_RECRUITER_CANDIDATES, shortlisted_ids

    def toggle_shortlist(self, recruiter_id: str, candidate_id: str) -> list[str]:
        with self._conn() as conn:
            exists = conn.execute(
                "SELECT 1 FROM recruiter_shortlists WHERE recruiter_id = ? AND candidate_id = ?",
                (recruiter_id, candidate_id),
            ).fetchone()
            if exists:
                conn.execute(
                    "DELETE FROM recruiter_shortlists WHERE recruiter_id = ? AND candidate_id = ?",
                    (recruiter_id, candidate_id),
                )
            else:
                conn.execute(
                    "INSERT INTO recruiter_shortlists (recruiter_id, candidate_id, created_at) VALUES (?, ?, ?)",
                    (recruiter_id, candidate_id, now_iso()),
                )
            conn.commit()
            rows = conn.execute(
                "SELECT candidate_id FROM recruiter_shortlists WHERE recruiter_id = ?",
                (recruiter_id,),
            ).fetchall()
            return [r["candidate_id"] for r in rows]

    def apply_demo_state(self, student_id: str, action: str) -> None:
        with self._conn() as conn:
            conn.execute("DELETE FROM assessment_attempts WHERE student_id = ?", (student_id,))
            conn.execute("DELETE FROM assessment_sessions WHERE student_id = ?", (student_id,))
            conn.execute("DELETE FROM roadmap_progress WHERE student_id = ?", (student_id,))
            conn.commit()

        if action == "reset":
            return

        r1_fail_answers = {
            str(idx): (q["correctIndex"] if idx in [0, 1, 2, 6, 7] else (q["correctIndex"] + 1) % len(q["options"]))
            for idx, q in enumerate(ROUND_1_QUESTIONS)
        }
        r1_pass_answers = {
            str(idx): (((q["correctIndex"] + 1) % len(q["options"])) if idx in [9, 10] else q["correctIndex"])
            for idx, q in enumerate(ROUND_1_QUESTIONS)
        }
        web_qs = ROUND_2_QUESTIONS["web-development"]
        web_pass_answers = {
            str(idx): (((q["correctIndex"] + 1) % len(q["options"])) if idx == 8 else q["correctIndex"])
            for idx, q in enumerate(web_qs)
        }

        def insert_attempt(round_num: int, domain_id: Optional[str], qs: list[dict], ans: dict[str, int], passed: bool, dt: str, secs: int):
            correct = sum(1 for i, q in enumerate(qs) if ans[str(i)] == q["correctIndex"])
            total = len(qs)
            pct = round((correct / total) * 100)
            with self._conn() as conn:
                conn.execute(
                    """
                    INSERT INTO assessment_attempts (
                        id, session_id, student_id, round_number, domain_id, date, timestamp,
                        correct, incorrect, total, percentage, passed, time_taken_seconds, pass_threshold,
                        topic_breakdown, answers, auto_submitted
                    ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 60, ?, ?, 0)
                    """,
                    (
                        f"att-demo-{uuid.uuid4().hex[:10]}",
                        student_id,
                        round_num,
                        domain_id,
                        dt,
                        f"{dt}T10:00:00+00:00",
                        correct,
                        total - correct,
                        total,
                        pct,
                        int(passed),
                        secs,
                        json.dumps(build_topic_breakdown(qs, ans)),
                        json.dumps(ans),
                    ),
                )
                conn.commit()

        insert_attempt(1, None, ROUND_1_QUESTIONS, r1_fail_answers, False, "2026-12-10", 412)
        if action in ("pass_r1", "pass_r2"):
            insert_attempt(1, None, ROUND_1_QUESTIONS, r1_pass_answers, True, today_date(), 352)
            for mod_key in ["r1-DSA", "r1-Problem Solving", "r1-Analytical Thinking", "r1-Quantitative Aptitude"]:
                self.toggle_roadmap_module(student_id, mod_key, True)
        if action == "pass_r2":
            insert_attempt(2, "web-development", web_qs, web_pass_answers, True, today_date(), 385)


# =============================================================================
# Supabase PostgreSQL + Supabase Auth DataStore (Active when configured in .env)
# =============================================================================
class SupabaseDataStore:
    backend_name = "supabase"
    auth_provider = "supabase_auth"

    def __init__(self):
        from supabase import create_client
        from supabase.lib.client_options import SyncClientOptions

        # Stateless clients avoid sharing/overwriting in-memory auth sessions across FastAPI requests.
        opts = SyncClientOptions(auto_refresh_token=False, persist_session=False)
        self.anon_client = create_client(settings.SUPABASE_URL, settings.SUPABASE_ANON_KEY, options=opts)
        self.admin = create_client(settings.SUPABASE_URL, settings.SUPABASE_SERVICE_ROLE_KEY, options=opts)

    def check_health(self) -> dict:
        try:
            self.admin.table("profiles").select("id").limit(1).execute()
            return {"database_connected": True, "error": ""}
        except Exception as exc:
            return {"database_connected": False, "error": str(exc)}

    def logout(self, token: str = "") -> None:
        if not token:
            return None
        try:
            self.admin.auth.admin.sign_out(token)
        except Exception:
            pass
        return None

    def _row_to_profile(self, d: dict) -> dict:
        return {
            "id": d["id"],
            "role": d["role"],
            "name": d["full_name"],
            "email": d["email"],
            "phone": d.get("phone", ""),
            "location": d.get("location", ""),
            "headline": d.get("headline", ""),
            "college": d.get("college", ""),
            "collegeBlindMode": bool(d.get("college_blind_mode", True)),
            "availability": d.get("availability", ""),
            "company": d.get("company", ""),
            "designation": d.get("designation", ""),
            "candidateCode": d.get("candidate_code"),
            "credentialRef": d.get("credential_ref"),
            "initials": compute_initials(d["full_name"]),
            "preferredLanguage": d.get("preferred_language", "en"),
            "preferredTheme": d.get("preferred_theme", "dark"),
            "passThreshold": d.get("pass_threshold", 60),
            "authMode": self.auth_provider,
        }

    def verify_token(self, token: str) -> dict:
        try:
            res = self.anon_client.auth.get_user(jwt=token)
            user_obj = getattr(res, "user", None)
            if not user_obj:
                raise HTTPException(status_code=401, detail="Invalid Supabase token.")
        except HTTPException:
            raise
        except Exception:
            raise HTTPException(status_code=401, detail="Invalid or expired Supabase session.")
        profile = self.get_profile(user_obj.id)
        if not profile:
            raise HTTPException(status_code=401, detail="Profile not provisioned.")
        return profile

    def register(self, req: dict) -> dict:
        email = req["email"].strip().lower()
        role = req["role"]
        try:
            auth_res = self.admin.auth.admin.create_user(
                {
                    "email": email,
                    "password": req["password"],
                    "email_confirm": True,
                    "user_metadata": {"role": role, "full_name": req["name"].strip()},
                }
            )
            uid = auth_res.user.id
        except Exception as exc:
            msg = str(exc)
            if "already" in msg.lower() or "exists" in msg.lower() or "registered" in msg.lower():
                raise HTTPException(status_code=409, detail="An account with this email already exists.")
            raise HTTPException(status_code=400, detail=f"Supabase registration failed: {msg}")

        code_num = secrets.randbelow(9000) + 1000
        initials = compute_initials(req["name"])
        profile_row = {
            "id": uid,
            "role": role,
            "full_name": req["name"].strip(),
            "email": email,
            "phone": (req.get("phone") or "").strip(),
            "location": "",
            "headline": "",
            "college": "",
            "availability": "",
            "company": (req.get("company") or "").strip(),
            "designation": (req.get("designation") or "").strip(),
            "candidate_code": f"VS-2026-{code_num}" if role == "student" else None,
            "credential_ref": f"MOCK-CRED-{initials}-{code_num}" if role == "student" else None,
        }
        try:
            res = self.admin.table("profiles").insert(profile_row).execute()
        except Exception as exc:
            try:
                self.admin.auth.admin.delete_user(uid)
            except Exception:
                pass
            raise HTTPException(status_code=500, detail=f"Failed to create user profile: {exc}")

        profile = self._row_to_profile(res.data[0])
        try:
            sess = self.anon_client.auth.sign_in_with_password({"email": email, "password": req["password"]})
            if sess and sess.session:
                return {"access_token": sess.session.access_token, "token_type": "bearer", "user": profile}
        except Exception:
            pass
        return {"user": profile}

    def login(self, req: dict) -> dict:
        email = req["email"].strip().lower()
        role = req["role"]
        try:
            res = self.anon_client.auth.sign_in_with_password({"email": email, "password": req["password"]})
        except Exception:
            raise HTTPException(status_code=401, detail="Invalid email or password.")
        if not res.user or not res.session:
            raise HTTPException(status_code=401, detail="Invalid email or password.")
        profile = self.get_profile(res.user.id)
        if not profile:
            raise HTTPException(status_code=404, detail="User profile not found.")
        if profile["role"] != role:
            raise HTTPException(status_code=403, detail=f"ROLE_MISMATCH: Registered as {profile['role']}.")
        return {"access_token": res.session.access_token, "token_type": "bearer", "user": profile}

    def demo_login(self, role: str) -> dict:
        raise HTTPException(
            status_code=400,
            detail="Quick demo bypass is disabled when live Supabase Auth is connected. Please register or sign in.",
        )

    def get_profile(self, user_id: str) -> Optional[dict]:
        res = self.admin.table("profiles").select("*").eq("id", user_id).limit(1).execute()
        rows = (res.data if res else None) or []
        return self._row_to_profile(rows[0]) if rows else None

    def update_profile(self, user_id: str, updates: dict) -> dict:
        payload = {}
        mapping = {
            "name": "full_name",
            "phone": "phone",
            "location": "location",
            "headline": "headline",
            "college": "college",
            "availability": "availability",
            "company": "company",
            "designation": "designation",
            "college_blind_mode": "college_blind_mode",
            "preferred_language": "preferred_language",
            "preferred_theme": "preferred_theme",
            "pass_threshold": "pass_threshold",
        }
        for k, col in mapping.items():
            if k in updates and updates[k] is not None:
                payload[col] = updates[k]
        if payload:
            payload["updated_at"] = now_iso()
            self.admin.table("profiles").update(payload).eq("id", user_id).execute()
        prof = self.get_profile(user_id)
        if not prof:
            raise HTTPException(status_code=404, detail="Profile not found.")
        return prof

    def list_attempts(self, student_id: str) -> list[dict]:
        res = (
            self.admin.table("assessment_attempts")
            .select("*")
            .eq("student_id", student_id)
            .order("created_at", desc=False)
            .execute()
        )
        out = []
        for d in res.data or []:
            out.append({
                "id": d["id"],
                "sessionId": d["session_id"],
                "round": d["round_number"],
                "domainId": d["domain_id"],
                "date": str(d["created_at"])[:10],
                "timestamp": d["created_at"],
                "correct": d["correct_count"],
                "incorrect": d["incorrect_count"],
                "total": d["total_count"],
                "percentage": d["percentage"],
                "passed": d["passed"],
                "timeTakenSeconds": d["time_taken_seconds"],
                "passThreshold": d["pass_threshold"],
                "topicBreakdown": d["topic_breakdown"],
                "answers": d["answers"],
                "autoSubmitted": d["auto_submitted"],
                "terminationReason": d["termination_reason"],
                "terminationTimestamp": d["termination_timestamp"] or "",
                "proctoringSummary": d["proctoring_summary"],
                "disputeNote": d["dispute_note"],
                "disputeStatus": d["dispute_status"],
            })
        return out

    def create_session(self, student_id: str, round_number: int, domain_id: Optional[str], pass_threshold: int) -> dict:
        questions = ROUND_1_QUESTIONS if round_number == 1 else ROUND_2_QUESTIONS.get(domain_id or "", [])
        if not questions:
            raise HTTPException(status_code=404, detail="Domain question bank not found.")
        res = self.admin.table("assessment_sessions").insert({
            "student_id": student_id,
            "round_number": round_number,
            "domain_id": domain_id,
            "question_ids": [q["id"] for q in questions],
            "duration_minutes": 15,
            "pass_threshold": pass_threshold,
            "status": "in_progress",
        }).execute()
        session_id = res.data[0]["id"]
        return {
            "sessionId": session_id,
            "roundNumber": round_number,
            "domainId": domain_id,
            "durationMinutes": 15,
            "passThreshold": pass_threshold,
            "questions": [
                {"id": q["id"], "topic": q["topic"], "difficulty": q["difficulty"], "question": q["question"], "options": q["options"]}
                for q in questions
            ],
        }

    def get_session(self, session_id: str) -> Optional[dict]:
        res = self.admin.table("assessment_sessions").select("*").eq("id", session_id).limit(1).execute()
        rows = (res.data if res else None) or []
        return rows[0] if rows else None

    def log_proctor_event(self, session_id: str, student_id: str, payload: dict) -> dict:
        existing = (
            self.admin.table("proctoring_logs")
            .select("id,severity")
            .eq("session_id", session_id)
            .in_("severity", ["Warning", "Critical"])
            .execute()
        )
        prev_warnings = len(existing.data or [])
        severity = payload["severity"]
        if severity in ("Warning", "Critical"):
            warning_count = min(3, prev_warnings + 1)
            if warning_count >= 3:
                severity = "Critical"
        else:
            warning_count = min(3, prev_warnings)

        res = self.admin.table("proctoring_logs").insert({
            "session_id": session_id,
            "student_id": student_id,
            "source": payload.get("source") or "camera",
            "event_type": payload["event_type"],
            "severity": severity,
            "confidence": payload.get("confidence"),
            "warning_count": warning_count,
            "message": payload["message"],
            "metadata": payload.get("metadata") or {},
            "occurred_at": payload.get("occurred_at") or now_iso(),
        }).execute()
        return {
            "id": res.data[0]["id"],
            "logged": True,
            "occurredAt": res.data[0]["occurred_at"],
            "warningCount": warning_count,
            "maxWarnings": 3,
            "severity": severity,
            "shouldAutoSubmit": warning_count >= 3 or severity == "Critical",
        }

    def submit_session(self, session: dict, student_id: str, payload: dict) -> dict:
        if session["student_id"] != student_id:
            raise HTTPException(status_code=403, detail="Forbidden")
        if session["status"] != "in_progress":
            raise HTTPException(status_code=409, detail="Session already finalized.")
        srv_logs = (
            self.admin.table("proctoring_logs")
            .select("severity")
            .eq("session_id", session["id"])
            .in_("severity", ["Warning", "Critical"])
            .execute()
        ).data or []
        srv_critical = len(srv_logs) >= 3 or any(r.get("severity") == "Critical" for r in srv_logs)

        round_num = session["round_number"]
        domain_id = session["domain_id"]
        questions = ROUND_1_QUESTIONS if round_num == 1 else ROUND_2_QUESTIONS[domain_id]
        answers = payload.get("answers") or {}
        auto_submitted = bool(payload.get("auto_submitted")) or srv_critical
        threshold = session["pass_threshold"]

        correct = sum(1 for i, q in enumerate(questions) if answers.get(str(i), answers.get(i)) == q["correctIndex"])
        total = len(questions)
        percentage = round((correct / max(1, total)) * 100)
        passed = (not auto_submitted) and (percentage >= threshold)
        topic_breakdown = build_topic_breakdown(questions, answers)
        ts = now_iso()

        self.admin.table("assessment_sessions").update({
            "status": "terminated" if auto_submitted else "completed",
            "ended_at": ts,
        }).eq("id", session["id"]).execute()

        ins = self.admin.table("assessment_attempts").insert({
            "session_id": session["id"],
            "student_id": student_id,
            "round_number": round_num,
            "domain_id": domain_id,
            "correct_count": correct,
            "incorrect_count": total - correct,
            "total_count": total,
            "percentage": percentage,
            "passed": passed,
            "time_taken_seconds": int(payload.get("time_taken_seconds") or 60),
            "pass_threshold": threshold,
            "topic_breakdown": topic_breakdown,
            "answers": answers,
            "auto_submitted": auto_submitted,
            "termination_reason": payload.get("termination_reason") or "",
            "termination_timestamp": payload.get("termination_timestamp") or (ts if auto_submitted else None),
            "proctoring_summary": payload.get("proctoring_summary"),
        }).execute()
        row = ins.data[0]

        # Sync skill_passports table
        prof = self.get_profile(student_id)
        if prof:
            attempts = self.list_attempts(student_id)
            summary = compute_student_summary(prof, attempts)
            self.admin.table("skill_passports").upsert({
                "student_id": student_id,
                "credential_ref": prof["credentialRef"],
                "qualification_level": summary["qualificationLevel"],
                "fundamentals_score": summary["bestRound1"]["percentage"] if summary["bestRound1"] else None,
                "verified_domains": summary["verifiedDomains"],
                "skills_snapshot": summary["skills"],
                "evidence_snapshot": summary["evidence"],
                "issued_at": ts if summary["round1Passed"] else None,
                "updated_at": ts,
            }, on_conflict="student_id").execute()

        return {
            "id": row["id"],
            "sessionId": session["id"],
            "round": round_num,
            "domainId": domain_id,
            "date": str(row["created_at"])[:10],
            "timestamp": row["created_at"],
            "correct": correct,
            "incorrect": total - correct,
            "total": total,
            "percentage": percentage,
            "passed": passed,
            "timeTakenSeconds": row["time_taken_seconds"],
            "passThreshold": threshold,
            "topicBreakdown": topic_breakdown,
            "answers": answers,
            "autoSubmitted": auto_submitted,
            "terminationReason": row["termination_reason"],
            "terminationTimestamp": row["termination_timestamp"] or "",
            "proctoringSummary": row["proctoring_summary"],
            "disputeNote": "",
            "disputeStatus": "",
            "reviewQuestions": [
                {"id": q["id"], "topic": q["topic"], "question": q["question"], "options": q["options"], "correctIndex": q["correctIndex"], "explanation": q["explanation"]}
                for q in questions
            ],
        }

    def dispute_attempt(self, student_id: str, attempt_id: str, note: str) -> dict:
        self.admin.table("assessment_attempts").update({
            "dispute_note": note.strip(),
            "dispute_status": "Pending Human Review",
            "disputed_at": now_iso(),
        }).eq("id", attempt_id).eq("student_id", student_id).execute()
        return {"attemptId": attempt_id, "disputeNote": note.strip(), "disputeStatus": "Pending Human Review"}

    def get_roadmap_progress(self, student_id: str) -> dict[str, bool]:
        res = self.admin.table("learning_roadmap_progress").select("module_key,completed").eq("student_id", student_id).execute()
        return {r["module_key"]: bool(r["completed"]) for r in (res.data or [])}

    def toggle_roadmap_module(self, student_id: str, module_key: str, completed: bool) -> dict[str, bool]:
        self.admin.table("learning_roadmap_progress").upsert({
            "student_id": student_id,
            "module_key": module_key,
            "completed": completed,
            "updated_at": now_iso(),
        }, on_conflict="student_id,module_key").execute()
        return self.get_roadmap_progress(student_id)

    def verify_passport_public(self, credential_ref: str) -> Optional[dict]:
        for c in SEED_RECRUITER_CANDIDATES:
            if c["credentialRef"] == credential_ref:
                return c
        res = (
            self.admin.table("skill_passports")
            .select("*, profiles(full_name, location, college, college_blind_mode, candidate_code)")
            .eq("credential_ref", credential_ref)
            .limit(1)
            .execute()
        )
        rows = (res.data if res else None) or []
        if not rows:
            return None
        row = rows[0]
        p = row.get("profiles") or {}
        blind = bool(p.get("college_blind_mode", True))
        return {
            "candidateCode": p.get("candidate_code"),
            "name": p.get("full_name"),
            "initials": compute_initials(p.get("full_name", "")),
            "location": p.get("location"),
            "collegeHidden": blind,
            "college": None if blind else p.get("college"),
            "qualificationLevel": row["qualification_level"],
            "fundamentalsScore": row["fundamentals_score"],
            "verifiedDomains": row["verified_domains"],
            "credentialRef": row["credential_ref"],
            "evidence": row["evidence_snapshot"],
        }

    def list_recruiter_candidates(self, recruiter_id: str) -> tuple[list[dict], list[str]]:
        passports = (
            self.admin.table("skill_passports")
            .select("*, profiles(id, full_name, location, college, college_blind_mode, availability, candidate_code)")
            .in_("qualification_level", ["Semi-Skilled", "Skilled"])
            .execute()
        )
        candidates = []
        for sp in passports.data or []:
            prof = sp.get("profiles") or {}
            blind = bool(prof.get("college_blind_mode", True))
            v_doms = sp.get("verified_domains") or []
            candidates.append({
                "id": sp["student_id"],
                "candidateCode": prof.get("candidate_code"),
                "name": prof.get("full_name"),
                "initials": compute_initials(prof.get("full_name", "")),
                "avatarColor": "linear-gradient(135deg, #2e43d8, #7c3aed)",
                "headline": f"{get_domain_by_id(v_doms[0])['name']} Verified Builder" if v_doms else "Fundamentals Verified Candidate",
                "location": prof.get("location", ""),
                "backgroundNote": "College Hidden (Blind Mode)" if blind else prof.get("college", ""),
                "qualificationLevel": sp["qualification_level"],
                "fundamentalsVerified": True,
                "fundamentalsScore": sp.get("fundamentals_score") or 0,
                "verifiedDomains": v_doms,
                "primaryDomain": v_doms[0] if v_doms else "web-development",
                "overallScore": sp.get("fundamentals_score") or 0,
                "issuedDate": str(sp.get("issued_at") or today_date())[:10],
                "credentialRef": sp["credential_ref"],
                "skills": sp.get("skills_snapshot") or [],
                "evidence": sp.get("evidence_snapshot") or [],
                "availability": prof.get("availability", ""),
            })

        sl = self.admin.table("recruiter_shortlists").select("student_id").eq("recruiter_id", recruiter_id).execute()
        shortlisted_ids = [r["student_id"] for r in (sl.data or [])]
        return candidates + SEED_RECRUITER_CANDIDATES, shortlisted_ids

    def toggle_shortlist(self, recruiter_id: str, candidate_id: str) -> list[str]:
        existing = (
            self.admin.table("recruiter_shortlists")
            .select("id")
            .eq("recruiter_id", recruiter_id)
            .eq("student_id", candidate_id)
            .limit(1)
            .execute()
        )
        rows = (existing.data if existing else None) or []
        if rows:
            self.admin.table("recruiter_shortlists").delete().eq("id", rows[0]["id"]).execute()
        else:
            self.admin.table("recruiter_shortlists").insert({"recruiter_id": recruiter_id, "student_id": candidate_id}).execute()
        sl = self.admin.table("recruiter_shortlists").select("student_id").eq("recruiter_id", recruiter_id).execute()
        return [r["student_id"] for r in (sl.data or [])]

    def apply_demo_state(self, student_id: str, action: str) -> None:
        raise HTTPException(status_code=400, detail="Demo simulation helper is only available in local dev mode.")


def create_datastore():
    if settings.is_supabase_configured:
        return SupabaseDataStore()
    return LocalSQLiteDataStore(settings.LOCAL_SQLITE_PATH)


store = create_datastore()
