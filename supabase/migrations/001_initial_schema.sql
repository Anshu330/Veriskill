-- ============================================================================
-- VeriSkill ("The Unproven Talent") — Supabase PostgreSQL Schema & RLS
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. User Profiles (1:1 with Supabase auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('student', 'recruiter')),
  full_name text not null,
  email text not null,
  phone text not null default '',
  location text not null default '',
  headline text not null default '',
  college text not null default '',
  college_blind_mode boolean not null default true,
  availability text not null default '',
  company text not null default '',
  designation text not null default '',
  candidate_code text unique,
  credential_ref text unique,
  preferred_language text not null default 'en' check (preferred_language in ('en', 'hi', 'kn')),
  preferred_theme text not null default 'dark' check (preferred_theme in ('dark', 'light')),
  pass_threshold integer not null default 60 check (pass_threshold between 50 and 90),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Technical Domains
create table if not exists public.domains (
  id text primary key,
  name text not null,
  short_name text not null,
  category text not null,
  icon text not null,
  duration_minutes integer not null default 15,
  pass_threshold integer not null default 60,
  color text not null default '#8b5cf6',
  skills jsonb not null default '[]'::jsonb,
  description text not null,
  demand_level text not null default 'High Demand'
);

-- 3. Assessment Question Bank (correct_index protected by RLS)
create table if not exists public.questions (
  id text primary key,
  round_number integer not null check (round_number in (1, 2)),
  domain_id text references public.domains(id) on delete cascade,
  topic text not null,
  difficulty text not null check (difficulty in ('Easy', 'Medium', 'Hard')),
  question_text text not null,
  options jsonb not null,
  correct_index integer not null check (correct_index >= 0),
  explanation text not null,
  created_at timestamptz not null default now()
);

-- Safe public view omitting correct_index & explanation during live exams
create or replace view public.student_questions_public as
  select id, round_number, domain_id, topic, difficulty, question_text, options
  from public.questions;

-- 4. Assessment Sessions (tracks active proctored exam instances)
create table if not exists public.assessment_sessions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  round_number integer not null check (round_number in (1, 2)),
  domain_id text references public.domains(id),
  question_ids jsonb not null,
  duration_minutes integer not null default 15,
  pass_threshold integer not null default 60,
  status text not null default 'in_progress' check (status in ('in_progress', 'completed', 'terminated')),
  started_at timestamptz not null default now(),
  ended_at timestamptz
);

-- 5. Graded Assessment Attempts
create table if not exists public.assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  session_id uuid references public.assessment_sessions(id) on delete set null,
  student_id uuid not null references public.profiles(id) on delete cascade,
  round_number integer not null check (round_number in (1, 2)),
  domain_id text references public.domains(id),
  correct_count integer not null,
  incorrect_count integer not null,
  total_count integer not null,
  percentage integer not null,
  passed boolean not null,
  time_taken_seconds integer not null,
  pass_threshold integer not null default 60,
  topic_breakdown jsonb not null default '[]'::jsonb,
  answers jsonb not null default '{}'::jsonb,
  auto_submitted boolean not null default false,
  termination_reason text not null default '',
  termination_timestamp timestamptz,
  proctoring_summary jsonb,
  dispute_note text not null default '',
  dispute_status text not null default '',
  disputed_at timestamptz,
  created_at timestamptz not null default now()
);

-- 6. AI Proctoring & Focus Violation Logs (Camera, Microphone, Tab Focus)
create table if not exists public.proctoring_logs (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.assessment_sessions(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  source text not null default 'camera' check (source in ('camera', 'microphone', 'tab', 'system')),
  event_type text not null,
  severity text not null check (severity in ('Normal', 'Warning', 'Critical')),
  confidence real,
  warning_count integer not null default 0 check (warning_count between 0 and 3),
  message text not null,
  metadata jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);

alter table public.proctoring_logs add column if not exists source text not null default 'camera';
alter table public.proctoring_logs add column if not exists confidence real;
alter table public.proctoring_logs add column if not exists warning_count integer not null default 0;

-- 7. Personalised Learning Roadmap Module Completion
create table if not exists public.learning_roadmap_progress (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  module_key text not null,
  completed boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (student_id, module_key)
);

-- 8. Digital Skill Passports
create table if not exists public.skill_passports (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null unique references public.profiles(id) on delete cascade,
  credential_ref text not null unique,
  qualification_level text not null default 'Not Started' check (qualification_level in ('Not Started', 'In Progress', 'Semi-Skilled', 'Skilled')),
  fundamentals_score integer,
  verified_domains jsonb not null default '[]'::jsonb,
  skills_snapshot jsonb not null default '[]'::jsonb,
  evidence_snapshot jsonb not null default '[]'::jsonb,
  issued_at timestamptz,
  updated_at timestamptz not null default now()
);

-- 9. Recruiter Shortlists
create table if not exists public.recruiter_shortlists (
  id uuid primary key default gen_random_uuid(),
  recruiter_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (recruiter_id, student_id)
);

-- ============================================================================
-- Row Level Security (RLS)
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.domains enable row level security;
alter table public.questions enable row level security;
alter table public.assessment_sessions enable row level security;
alter table public.assessment_attempts enable row level security;
alter table public.proctoring_logs enable row level security;
alter table public.learning_roadmap_progress enable row level security;
alter table public.skill_passports enable row level security;
alter table public.recruiter_shortlists enable row level security;

-- Profiles: users only read/insert/update their own profile (protected role & IDs enforced via trigger; recruiter candidate views served sanitized via backend API)
drop policy if exists "Users select own profile" on public.profiles;
create policy "Users select own profile" on public.profiles
  for select using (auth.uid() = id);
drop policy if exists "Users insert own profile" on public.profiles;
create policy "Users insert own profile" on public.profiles
  for insert with check (auth.uid() = id);
drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id);

create or replace function public.protect_profile_immutable_fields()
returns trigger
language plpgsql
security definer
as $$
begin
  if auth.role() <> 'service_role' then
    new.id := old.id;
    new.role := old.role;
    new.email := old.email;
    new.candidate_code := old.candidate_code;
    new.credential_ref := old.credential_ref;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_immutable_fields on public.profiles;
create trigger trg_protect_profile_immutable_fields
  before update on public.profiles
  for each row execute function public.protect_profile_immutable_fields();

-- Domains: readable by any authenticated user
create policy "Authenticated read domains" on public.domains
  for select to authenticated using (true);

-- Questions: NO direct select for anon/authenticated so correct_index is never leaked; backend uses service_role key
-- (Intentionally no select policy on public.questions)

-- Assessment Sessions: student owns their sessions
create policy "Students manage own sessions" on public.assessment_sessions
  for all using (auth.uid() = student_id) with check (auth.uid() = student_id);

-- Assessment Attempts: student reads their own attempts; grading and disputes stay backend-controlled (service_role) so scores cannot be altered client-side
drop policy if exists "Students read own attempts" on public.assessment_attempts;
create policy "Students read own attempts" on public.assessment_attempts
  for select using (auth.uid() = student_id);
drop policy if exists "Students update dispute on own attempts" on public.assessment_attempts;

-- Proctoring Logs: student can read own logs; authoritative writes happen through FastAPI (service_role) so warning counts cannot be tampered client-side
drop policy if exists "Students manage own proctor logs" on public.proctoring_logs;
create policy "Students read own proctor logs" on public.proctoring_logs
  for select using (auth.uid() = student_id);

-- Learning Roadmap Progress: student owns their progress
create policy "Students manage own roadmap" on public.learning_roadmap_progress
  for all using (auth.uid() = student_id) with check (auth.uid() = student_id);

-- Skill Passports: owner reads own; recruiters read verified passports
create policy "Students read own passport" on public.skill_passports
  for select using (auth.uid() = student_id);
create policy "Recruiters read verified passports" on public.skill_passports
  for select using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'recruiter'
    )
    and qualification_level in ('Semi-Skilled', 'Skilled')
  );

-- Recruiter Shortlists: recruiter manages only their own shortlist
create policy "Recruiters manage own shortlist" on public.recruiter_shortlists
  for all using (
    auth.uid() = recruiter_id
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'recruiter'
    )
  )
  with check (
    auth.uid() = recruiter_id
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'recruiter'
    )
  );
