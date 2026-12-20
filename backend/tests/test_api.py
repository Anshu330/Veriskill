import os
import sqlite3
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Configure isolated temporary SQLite DB for tests BEFORE importing app
_tmp_dir = tempfile.mkdtemp(prefix="veriskill_test_")
os.environ["LOCAL_SQLITE_PATH"] = str(Path(_tmp_dir) / "test_veriskill.db")
os.environ["SUPABASE_URL"] = ""
os.environ["SUPABASE_ANON_KEY"] = ""
os.environ["SUPABASE_SERVICE_ROLE_KEY"] = ""

import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.main import app  # noqa: E402
from app.question_bank import ROUND_1_QUESTIONS, ROUND_2_QUESTIONS  # noqa: E402

client = TestClient(app)


def test_health_and_domains():
    res = client.get("/api/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["fastapi_running"] is True
    assert data["database_connected"] is True
    assert data["storage_backend"] == "local_sqlite_dev"

    doms = client.get("/api/domains")
    assert doms.status_code == 200
    assert len(doms.json()["domains"]) == 7


def test_auth_validation_role_separation_and_full_student_to_recruiter_journey():
    # 1. Invalid student registration rejected (password < 6 chars & bad email)
    bad_reg = client.post(
        "/api/auth/register",
        json={
            "role": "student",
            "name": "A",
            "email": "not-an-email",
            "password": "12345",
        },
    )
    assert bad_reg.status_code == 422

    # 2. Frictionless 3-field Recruiter registration (Name + Email + Password, NO company/phone required)
    rec_3field_res = client.post(
        "/api/auth/register",
        json={
            "role": "recruiter",
            "name": "Riya Sen",
            "email": "riya@gmail.com",
            "password": "simple6",
        },
    )
    assert rec_3field_res.status_code == 201
    assert rec_3field_res.json()["user"]["company"] == ""

    # 3. Frictionless Student & Recruiter registration (6+ char password, no phone/designation required)
    st_pw = "pass12"
    reg_st = client.post(
        "/api/auth/register",
        json={
            "role": "student",
            "name": "Kavya Menon",
            "email": "kavya@example.edu",
            "password": st_pw,
        },
    )
    assert reg_st.status_code == 201
    st_reg_data = reg_st.json()
    st_user = st_reg_data["user"]
    assert st_user["role"] == "student"
    assert st_reg_data.get("access_token")
    # Ensure NO personal info is invented or auto-filled for a new account
    assert st_user["location"] == ""
    assert st_user["headline"] == ""
    assert st_user["college"] == ""
    assert st_user["availability"] == ""
    assert st_user["phone"] == ""

    rec_pw = "recruit6"
    reg_rec = client.post(
        "/api/auth/register",
        json={
            "role": "recruiter",
            "name": "Vikram HR",
            "email": "vikram@meritcorp.com",
            "password": rec_pw,
        },
    )
    assert reg_rec.status_code == 201
    rec_user = reg_rec.json()["user"]
    assert rec_user["role"] == "recruiter"
    assert rec_user["company"] == ""
    assert rec_user["designation"] == ""
    assert rec_user["phone"] == ""

    # Verify NO plaintext passwords stored in SQLite DB
    with sqlite3.connect(os.environ["LOCAL_SQLITE_PATH"]) as conn:
        raw_dump = str(conn.execute("SELECT * FROM users").fetchall())
        assert st_pw not in raw_dump
        assert rec_pw not in raw_dump

    # 4. Simple Login (email + password only) & Role separation + /api/auth/me persistence
    wrong_role = client.post(
        "/api/auth/login",
        json={"role": "recruiter", "email": "kavya@example.edu", "password": st_pw},
    )
    assert wrong_role.status_code == 403

    login_st = client.post(
        "/api/auth/login",
        json={"role": "student", "email": "kavya@example.edu", "password": st_pw},
    )
    assert login_st.status_code == 200
    st_token = login_st.json()["access_token"]
    st_headers = {"Authorization": f"Bearer {st_token}"}

    me_res = client.get("/api/auth/me", headers=st_headers)
    assert me_res.status_code == 200
    assert me_res.json()["user"]["email"] == "kavya@example.edu"

    # Optional profile completion controlled by user
    prof_upd = client.put(
        "/api/profile",
        headers=st_headers,
        json={"location": "Kochi, KL", "headline": "Frontend Learner"},
    )
    assert prof_upd.status_code == 200
    assert prof_upd.json()["user"]["location"] == "Kochi, KL"
    assert prof_upd.json()["user"]["headline"] == "Frontend Learner"

    login_rec = client.post(
        "/api/auth/login",
        json={"role": "recruiter", "email": "vikram@meritcorp.com", "password": rec_pw},
    )
    assert login_rec.status_code == 200
    rec_token = login_rec.json()["access_token"]
    rec_headers = {"Authorization": f"Bearer {rec_token}"}

    # Cross-role API endpoint guards
    assert client.get("/api/recruiter/candidates", headers=st_headers).status_code == 403
    assert client.get("/api/student/dashboard", headers=rec_headers).status_code == 403
    assert client.get("/api/student/dashboard").status_code == 401

    # 5. Round 2 must be LOCKED before Round 1 passes
    r2_blocked = client.post(
        "/api/assessments/start",
        headers=st_headers,
        json={"round_number": 2, "domain_id": "web-development"},
    )
    assert r2_blocked.status_code == 403

    # 6. Start Round 1 -> verify answer keys are NOT leaked to client!
    r1_start = client.post("/api/assessments/start", headers=st_headers, json={"round_number": 1})
    assert r1_start.status_code == 200
    s1 = r1_start.json()
    assert len(s1["questions"]) == len(ROUND_1_QUESTIONS)
    assert "correctIndex" not in s1["questions"][0]
    assert "explanation" not in s1["questions"][0]

    # Submit failing Round 1 (4/12 = 33%)
    fail_answers = {
        str(i): (q["correctIndex"] if i < 4 else (q["correctIndex"] + 1) % len(q["options"]))
        for i, q in enumerate(ROUND_1_QUESTIONS)
    }
    fail_sub = client.post(
        f"/api/assessments/{s1['sessionId']}/submit",
        headers=st_headers,
        json={"answers": fail_answers, "time_taken_seconds": 300},
    )
    assert fail_sub.status_code == 200
    fail_res = fail_sub.json()
    assert fail_res["passed"] is False
    assert fail_res["percentage"] == 33
    assert len(fail_res["reviewQuestions"]) == len(ROUND_1_QUESTIONS)

    # Toggle roadmap module
    rm_res = client.put(
        "/api/roadmap/modules/r1-DSA",
        headers=st_headers,
        json={"completed": True},
    )
    assert rm_res.status_code == 200
    assert rm_res.json()["completedModules"]["r1-DSA"] is True

    # 7. Retake Round 1 and pass -> Semi-Skilled
    r1_retake = client.post("/api/assessments/start", headers=st_headers, json={"round_number": 1})
    s1_pass = r1_retake.json()
    pass_answers = {str(i): q["correctIndex"] for i, q in enumerate(ROUND_1_QUESTIONS)}
    pass_sub = client.post(
        f"/api/assessments/{s1_pass['sessionId']}/submit",
        headers=st_headers,
        json={"answers": pass_answers, "time_taken_seconds": 250},
    )
    assert pass_sub.status_code == 200
    assert pass_sub.json()["passed"] is True
    assert pass_sub.json()["percentage"] == 100

    # 8. Start Round 2 Web Development -> Log Proctoring Event & Tab-Switch Auto-Submission Test
    r2_tab_test = client.post(
        "/api/assessments/start",
        headers=st_headers,
        json={"round_number": 2, "domain_id": "web-development"},
    )
    assert r2_tab_test.status_code == 200
    s2_term = r2_tab_test.json()

    proc_log = client.post(
        f"/api/assessments/{s2_term['sessionId']}/proctor-event",
        headers=st_headers,
        json={
            "event_type": "tab_switch",
            "severity": "Critical",
            "message": "First confirmed tab switch (document.hidden)",
        },
    )
    assert proc_log.status_code == 200

    # Even if answers are 100% correct, auto_submitted=True forces passed=False
    web_qs = ROUND_2_QUESTIONS["web-development"]
    web_answers = {str(i): q["correctIndex"] for i, q in enumerate(web_qs)}
    term_sub = client.post(
        f"/api/assessments/{s2_term['sessionId']}/submit",
        headers=st_headers,
        json={
            "answers": web_answers,
            "time_taken_seconds": 45,
            "auto_submitted": True,
            "termination_reason": "First confirmed tab switch",
            "proctoring_summary": {"level": "Critical", "warningPoints": 3},
        },
    )
    assert term_sub.status_code == 200
    term_data = term_sub.json()
    assert term_data["autoSubmitted"] is True
    assert term_data["passed"] is False

    # Student submits human review dispute
    disp = client.post(
        f"/api/assessments/attempts/{term_data['id']}/dispute",
        headers=st_headers,
        json={"note": "OS notification stole focus unintentionally."},
    )
    assert disp.status_code == 200
    assert disp.json()["disputeStatus"] == "Pending Human Review"

    # 9. Retake Round 2 cleanly & pass -> Skilled in Web Development
    r2_clean = client.post(
        "/api/assessments/start",
        headers=st_headers,
        json={"round_number": 2, "domain_id": "web-development"},
    ).json()
    r2_pass = client.post(
        f"/api/assessments/{r2_clean['sessionId']}/submit",
        headers=st_headers,
        json={"answers": web_answers, "time_taken_seconds": 310},
    )
    assert r2_pass.status_code == 200
    assert r2_pass.json()["passed"] is True

    # 10. Skill Passport & Public Blind-Mode Verification
    passport = client.get("/api/passport", headers=st_headers).json()
    assert passport["qualificationLevel"] == "Skilled"
    assert "web-development" in passport["verifiedDomains"]

    verify = client.get(f"/api/passport/verify/{passport['credentialRef']}")
    assert verify.status_code == 200
    v_data = verify.json()["credential"]
    assert v_data["college"] is None  # Blind mode protects college

    # 11. Recruiter Discovers Kavya, Filters & Shortlists (no private email/phone exposed)
    rec_list = client.get(
        "/api/recruiter/candidates?domain=web-development&q=Kavya",
        headers=rec_headers,
    )
    assert rec_list.status_code == 200
    cands = rec_list.json()["candidates"]
    assert len(cands) == 1
    kavya_card = cands[0]
    assert kavya_card["name"] == "Kavya Menon"
    assert kavya_card["qualificationLevel"] == "Skilled"
    assert "email" not in kavya_card
    assert "phone" not in kavya_card

    sl = client.post(f"/api/recruiter/shortlist/{kavya_card['id']}", headers=rec_headers)
    assert sl.status_code == 200
    assert kavya_card["id"] in sl.json()["shortlistedIds"]


def test_gmail_registration_duplicate_wrong_password_and_logout():
    # Student account with Gmail & website-specific password (no OTP/email verification required)
    gmail_reg = client.post(
        "/api/auth/register",
        json={
            "role": "student",
            "name": "Student One",
            "email": "student123@gmail.com",
            "password": "student12345",
        },
    )
    assert gmail_reg.status_code == 201
    assert gmail_reg.json()["user"]["email"] == "student123@gmail.com"
    assert gmail_reg.json().get("access_token")

    # Duplicate email registration rejected (even across different role)
    dup_same = client.post(
        "/api/auth/register",
        json={
            "role": "student",
            "name": "Student One Again",
            "email": "student123@gmail.com",
            "password": "student12345",
        },
    )
    assert dup_same.status_code == 409

    dup_cross_role = client.post(
        "/api/auth/register",
        json={
            "role": "recruiter",
            "name": "Recruiter Same Email",
            "email": "student123@gmail.com",
            "password": "student12345",
        },
    )
    assert dup_cross_role.status_code == 409

    # Wrong password returns 401
    wrong_pw = client.post(
        "/api/auth/login",
        json={
            "role": "student",
            "email": "student123@gmail.com",
            "password": "wrongpassword",
        },
    )
    assert wrong_pw.status_code == 401

    # Correct login + logout endpoint
    ok_login = client.post(
        "/api/auth/login",
        json={
            "role": "student",
            "email": "student123@gmail.com",
            "password": "student12345",
        },
    )
    assert ok_login.status_code == 200
    tok = ok_login.json()["access_token"]
    logout_res = client.post("/api/auth/logout", headers={"Authorization": f"Bearer {tok}"})
    assert logout_res.status_code == 200
    assert logout_res.json()["ok"] is True


def test_supabase_datastore_contract(monkeypatch):
    """Verify SupabaseDataStore uses stateless clients, explicit JWT checks, and rollback on DB errors."""
    from types import SimpleNamespace
    from unittest.mock import MagicMock
    import app.datastore as ds_mod

    fake_anon = MagicMock()
    fake_admin = MagicMock()

    created_clients = []

    def fake_create_client(url, key, options=None):
        created_clients.append((url, key, options))
        return fake_anon if key == "anon-key" else fake_admin

    monkeypatch.setattr("supabase.create_client", fake_create_client)
    monkeypatch.setattr(ds_mod.settings, "SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setattr(ds_mod.settings, "SUPABASE_ANON_KEY", "anon-key")
    monkeypatch.setattr(ds_mod.settings, "SUPABASE_SERVICE_ROLE_KEY", "service-key")

    sb = ds_mod.SupabaseDataStore()
    assert len(created_clients) == 2
    assert created_clients[0][2].persist_session is False
    assert created_clients[0][2].auto_refresh_token is False

    # check_health queries profiles table cleanly
    fake_admin.table.return_value.select.return_value.limit.return_value.execute.return_value = SimpleNamespace(data=[])
    assert sb.check_health() == {"database_connected": True, "error": ""}

    # verify_token passes jwt=token and resolves profile safely via limit(1).execute()
    fake_anon.auth.get_user.return_value = SimpleNamespace(user=SimpleNamespace(id="uuid-1"))
    fake_admin.table.return_value.select.return_value.eq.return_value.limit.return_value.execute.return_value = SimpleNamespace(
        data=[{
            "id": "uuid-1",
            "role": "student",
            "full_name": "Test Student",
            "email": "student123@gmail.com",
        }]
    )
    prof = sb.verify_token("jwt-abc")
    fake_anon.auth.get_user.assert_called_with(jwt="jwt-abc")
    assert prof["role"] == "student"

    # Rollback auth user if profiles table insert fails
    fake_admin.auth.admin.create_user.return_value = SimpleNamespace(user=SimpleNamespace(id="uuid-rollback"))
    fake_admin.table.return_value.insert.return_value.execute.side_effect = RuntimeError("table missing")
    with pytest.raises(Exception) as exc_info:
        sb.register({"role": "student", "name": "Test Student", "email": "fail@gmail.com", "password": "student12345"})
    assert getattr(exc_info.value, "status_code", None) == 500
    fake_admin.auth.admin.delete_user.assert_called_with("uuid-rollback")


def test_microphone_proctoring_3_warnings_and_duplicate_prevention():
    """Verify server-authoritative 3-warning cap across camera+mic events, auto-submit enforcement, and duplicate prevention."""
    reg = client.post(
        "/api/auth/register",
        json={
            "role": "student",
            "name": "Mic Proctor Student",
            "email": "micproctor@gmail.com",
            "password": "student12345",
        },
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    sess = client.post("/api/assessments/start", headers=headers, json={"round_number": 1}).json()
    sid = sess["sessionId"]

    # Normal heartbeat -> 0 warnings
    n_res = client.post(
        f"/api/assessments/{sid}/proctor-event",
        headers=headers,
        json={"source": "microphone", "event_type": "audio_normal", "severity": "Normal", "message": "Normal room noise"},
    )
    assert n_res.status_code == 200
    assert n_res.json()["warningCount"] == 0

    # 1st warning (microphone speech)
    w1 = client.post(
        f"/api/assessments/{sid}/proctor-event",
        headers=headers,
        json={
            "source": "microphone",
            "event_type": "background_speech",
            "severity": "Warning",
            "confidence": 0.78,
            "message": "Potentially suspicious spoken audio detected.",
        },
    )
    assert w1.status_code == 200
    assert w1.json()["warningCount"] == 1
    assert w1.json()["shouldAutoSubmit"] is False

    # 2nd warning (simultaneous camera alert)
    w2 = client.post(
        f"/api/assessments/{sid}/proctor-event",
        headers=headers,
        json={
            "source": "camera",
            "event_type": "looking_away",
            "severity": "Warning",
            "message": "Prolonged looking away detected.",
        },
    )
    assert w2.status_code == 200
    assert w2.json()["warningCount"] == 2
    assert w2.json()["shouldAutoSubmit"] is False

    # 3rd warning (microphone) -> server promotes to Critical & flags shouldAutoSubmit=True
    w3 = client.post(
        f"/api/assessments/{sid}/proctor-event",
        headers=headers,
        json={
            "source": "microphone",
            "event_type": "background_conversation",
            "severity": "Warning",
            "confidence": 0.86,
            "message": "Sustained background conversation detected.",
        },
    )
    assert w3.status_code == 200
    assert w3.json()["warningCount"] == 3
    assert w3.json()["severity"] == "Critical"
    assert w3.json()["shouldAutoSubmit"] is True

    # Even if client tries to submit with auto_submitted=False and all right answers, server enforces auto_submitted=True & passed=False
    all_right = {str(i): q["correctIndex"] for i, q in enumerate(ROUND_1_QUESTIONS)}
    sub = client.post(
        f"/api/assessments/{sid}/submit",
        headers=headers,
        json={"answers": all_right, "time_taken_seconds": 90, "auto_submitted": False},
    )
    assert sub.status_code == 200
    assert sub.json()["percentage"] == 100
    assert sub.json()["autoSubmitted"] is True
    assert sub.json()["passed"] is False

    # Duplicate submission (e.g. simultaneous camera & mic auto-submit race) must be rejected with 409
    dup_sub = client.post(
        f"/api/assessments/{sid}/submit",
        headers=headers,
        json={"answers": all_right, "time_taken_seconds": 90, "auto_submitted": True},
    )
    assert dup_sub.status_code == 409

    # Logging proctor events to finalized session rejected with 409
    late_log = client.post(
        f"/api/assessments/{sid}/proctor-event",
        headers=headers,
        json={"source": "microphone", "event_type": "background_speech", "severity": "Warning", "message": "Late event"},
    )
    assert late_log.status_code == 409
