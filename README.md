 HEAD
# VeriSkill — "The Unproven Talent: Where Ability Waits to Be Seen"

AI-powered Skill Assessment, Proctoring, Digital Skill Passport, and Talent Discovery platform built with **React + Vite**, **Python FastAPI**, **Supabase Auth & PostgreSQL**, and **MediaPipe Tasks Vision**.

## Project Structure

- `src/` — React + Vite frontend (Beats-inspired visual identity, EN/HI/KN multilingual, Dark/Light themes, MediaPipe local webcam proctoring, tab-switch monitoring)
- `backend/` — Python FastAPI REST API (`uvicorn`), server-side scoring, session/proctoring logging, passport verification, and role-protected recruiter endpoints
- `supabase/migrations/` — PostgreSQL tables, views, Row Level Security (RLS) policies, and seed data for 7 domains & 60 questions
- `public/mediapipe/wasm/` — Local MediaPipe WASM runtime files

## Running Locally (FastAPI + Vite)

### 1. Start the FastAPI Backend
```powershell
cd backend
pip install -r requirements.txt
copy .env.example .env
# Optional: fill in SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY in backend/.env
# If left empty, FastAPI runs in local_sqlite_dev mode with PBKDF2 password hashing & JWT sessions.
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Start the React + Vite Frontend
```powershell
npm install
npm run dev
```
Open `http://localhost:5173`. Vite proxies `/api/*` requests directly to `http://127.0.0.1:8000`.

## Connecting Live Supabase (Auth + PostgreSQL + RLS)
1. Create a Supabase project and open the **SQL Editor**.
2. Run [001_initial_schema.sql](supabase/migrations/001_initial_schema.sql) to create all tables and RLS policies.
3. Run [002_seed_questions_and_domains.sql](supabase/migrations/002_seed_questions_and_domains.sql) to seed all 7 domains and 60 questions.
4. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in `backend/.env` (never expose the service-role key to the frontend).
5. Restart FastAPI; `/api/health` will report `"storage_backend": "supabase"` and `"auth_provider": "supabase_auth"`.

## Running Automated Tests
```powershell
# Backend API, security, scoring, proctoring & recruiter tests
python -m pytest backend/tests/test_api.py -v

# Frontend production build
npm run build
```

# Veriskill
An AI-powered platform to verify, assess, and showcase individuals' skills through practical ability-based evaluations.
 97635554546f265b8dd54ef7bcce7f6d3230af6c
