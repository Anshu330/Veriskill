import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react'
import { TRANSLATIONS } from '../data/translations'
import { LEARNING_RESOURCES } from '../data/questions'
import { getDomainById } from '../data/domains'
import { RECRUITER_CANDIDATES } from '../data/candidates'
import { apiRequest, getStoredToken } from '../services/apiClient'
import {
  loadStoredSession,
  saveStoredSession,
  registerAccount,
  loginAccount,
  logoutAccount,
  demoLoginAccount,
  fetchCurrentUser,
} from '../services/authService'

const STORAGE_KEY = 'veriskill_platform_state_v1'
const THEME_KEY = 'veriskill_theme_v1'

const DEFAULT_PROFILE = {
  name: '',
  email: '',
  phone: '',
  location: '',
  headline: '',
  college: '',
  backgroundNote: '',
  candidateCode: '',
  initials: 'VS',
  availability: '',
  company: '',
  designation: '',
  collegeBlindMode: true,
}

const DEFAULT_STATE = {
  profile: DEFAULT_PROFILE,
  language: 'en',
  theme: 'dark',
  lowBandwidth: false,
  viewMode: 'student',
  passThreshold: 60,
  selectedDomain: 'web-development',
  round1Attempts: [],
  round2Attempts: {},
  completedModules: {},
  shortlistedIds: [],
  recruiterPool: RECRUITER_CANDIDATES,
  credentialRef: '',
  skillProgressHistory: [{ label: 'Start', score: 0, target: 60 }],
}

function computeInitials(name = '') {
  return (
    name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join('') || 'VS'
  )
}

function loadInitialState() {
  try {
    const savedTheme = localStorage.getItem(THEME_KEY)
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return {
        ...DEFAULT_STATE,
        theme: savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : 'dark',
      }
    }
    const parsed = JSON.parse(raw)
    const resolvedTheme =
      savedTheme === 'light' || savedTheme === 'dark'
        ? savedTheme
        : parsed.theme === 'light' || parsed.theme === 'dark'
        ? parsed.theme
        : 'dark'

    return {
      ...DEFAULT_STATE,
      ...parsed,
      theme: resolvedTheme,
      language: ['en', 'hi', 'kn'].includes(parsed.language) ? parsed.language : 'en',
      profile: { ...DEFAULT_PROFILE, ...(parsed.profile || {}) },
      round2Attempts: parsed.round2Attempts || {},
      completedModules: parsed.completedModules || {},
      shortlistedIds: Array.isArray(parsed.shortlistedIds) ? parsed.shortlistedIds : [],
      recruiterPool: Array.isArray(parsed.recruiterPool) && parsed.recruiterPool.length > 0 ? parsed.recruiterPool : RECRUITER_CANDIDATES,
    }
  } catch {
    return DEFAULT_STATE
  }
}

const AppContext = createContext(null)

export function AppProvider({ children }) {
  const [state, setState] = useState(loadInitialState)
  const [authUser, setAuthUser] = useState(() => loadStoredSession())
  const [backendStatus, setBackendStatus] = useState({
    checked: false,
    online: false,
    storageBackend: '',
    authProvider: '',
    supabaseConfigured: false,
    supabaseConnected: false,
    databaseConnected: false,
    databaseError: '',
  })
  const [toasts, setToasts] = useState([])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
      localStorage.setItem(THEME_KEY, state.theme)
    } catch {
      // Ignore storage quota errors
    }
  }, [state])

  useEffect(() => {
    document.documentElement.dataset.theme = state.theme === 'light' ? 'light' : 'dark'
  }, [state.theme])

  useEffect(() => {
    document.documentElement.lang = state.language || 'en'
  }, [state.language])

  useEffect(() => {
    if (state.lowBandwidth) {
      document.body.classList.add('low-bandwidth')
    } else {
      document.body.classList.remove('low-bandwidth')
    }
  }, [state.lowBandwidth])

  const notify = useCallback((message, type = 'info') => {
    const id = Date.now() + Math.random()
    setToasts((prev) => [...prev.slice(-3), { id, message, type }])
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 3600)
  }, [])

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const t = TRANSLATIONS[state.language] || TRANSLATIONS.en

  const applyDashboardPayload = useCallback((dash) => {
    if (!dash) return
    const p = dash.profile || {}
    setState((prev) => ({
      ...prev,
      viewMode: 'student',
      passThreshold: p.passThreshold ?? prev.passThreshold,
      credentialRef: p.credentialRef || '',
      profile: {
        ...DEFAULT_PROFILE,
        name: p.name ?? '',
        email: p.email ?? '',
        phone: p.phone ?? '',
        location: p.location ?? '',
        headline: p.headline ?? '',
        college: p.college ?? '',
        collegeBlindMode: p.collegeBlindMode ?? true,
        availability: p.availability ?? '',
        company: p.company ?? '',
        designation: p.designation ?? '',
        candidateCode: p.candidateCode ?? '',
        initials: p.initials || computeInitials(p.name || ''),
      },
      round1Attempts: dash.round1Attempts || [],
      round2Attempts: dash.round2Attempts || {},
      completedModules: dash.completedModules || {},
      skillProgressHistory: dash.skillProgressHistory || [{ label: 'Start', score: 0, target: prev.passThreshold }],
    }))
  }, [])

  const syncStudentDashboard = useCallback(async () => {
    try {
      const dash = await apiRequest('/api/student/dashboard')
      applyDashboardPayload(dash)
      return dash
    } catch {
      return null
    }
  }, [applyDashboardPayload])

  const syncRecruiterCandidates = useCallback(async () => {
    try {
      const res = await apiRequest('/api/recruiter/candidates')
      setState((prev) => ({
        ...prev,
        viewMode: 'recruiter',
        recruiterPool: res.candidates || [],
        shortlistedIds: res.shortlistedIds || [],
      }))
      return res
    } catch {
      return null
    }
  }, [])

  // Check backend health & hydrate authenticated session on mount
  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const health = await apiRequest('/api/health')
        if (active) {
          setBackendStatus({
            checked: true,
            online: true,
            storageBackend: health.storage_backend,
            authProvider: health.auth_provider,
            supabaseConfigured: Boolean(health.supabase_configured),
            supabaseConnected: Boolean(health.supabase_connected),
            databaseConnected: Boolean(health.database_connected),
            databaseError: health.database_error || '',
          })
        }
      } catch {
        if (active) {
          setBackendStatus({
            checked: true,
            online: false,
            storageBackend: '',
            authProvider: '',
            supabaseConfigured: false,
            supabaseConnected: false,
            databaseConnected: false,
            databaseError: '',
          })
        }
        return
      }

      if (getStoredToken()) {
        try {
          const user = await fetchCurrentUser()
          if (!active) return
          if (user) {
            setAuthUser(user)
            if (user.role === 'student') {
              await syncStudentDashboard()
            } else {
              await syncRecruiterCandidates()
            }
          }
        } catch {
          if (active) {
            saveStoredSession(null, '')
            setAuthUser(null)
          }
        }
      }
    })()

    return () => {
      active = false
    }
  }, [syncStudentDashboard, syncRecruiterCandidates])

  const registerUser = useCallback(
    async (role, form) => {
      const res = await registerAccount(role, form)
      if (res.ok && res.authenticated && res.user) {
        setAuthUser(res.user)
        if (res.user.role === 'student') {
          await syncStudentDashboard()
        } else {
          setState((prev) => ({
            ...prev,
            profile: {
              ...DEFAULT_PROFILE,
              name: res.user.name || '',
              email: res.user.email || '',
              phone: res.user.phone || '',
              location: res.user.location || '',
              company: res.user.company || '',
              designation: res.user.designation || '',
              initials: res.user.initials || computeInitials(res.user.name || ''),
            },
          }))
          await syncRecruiterCandidates()
        }
      }
      return res
    },
    [syncStudentDashboard, syncRecruiterCandidates]
  )

  const loginUser = useCallback(
    async (role, form) => {
      const res = await loginAccount(role, form)
      if (res.ok && res.user) {
        setAuthUser(res.user)
        if (res.user.role === 'student') {
          await syncStudentDashboard()
        } else {
          setState((prev) => ({
            ...prev,
            profile: {
              ...DEFAULT_PROFILE,
              name: res.user.name || '',
              email: res.user.email || '',
              phone: res.user.phone || '',
              location: res.user.location || '',
              company: res.user.company || '',
              designation: res.user.designation || '',
              initials: res.user.initials || computeInitials(res.user.name || ''),
            },
          }))
          await syncRecruiterCandidates()
        }
        notify(`Welcome, ${res.user.name}!`, 'success')
      }
      return res
    },
    [notify, syncStudentDashboard, syncRecruiterCandidates]
  )

  const quickDemoLogin = useCallback(
    async (role) => {
      const user = await demoLoginAccount(role)
      setAuthUser(user)
      if (role === 'student') {
        await syncStudentDashboard()
      } else {
        await syncRecruiterCandidates()
      }
      return user
    },
    [syncStudentDashboard, syncRecruiterCandidates]
  )

  const logoutUser = useCallback(async () => {
    await logoutAccount()
    setAuthUser(null)
    setState((prev) => ({
      ...DEFAULT_STATE,
      language: prev.language,
      theme: prev.theme,
      lowBandwidth: prev.lowBandwidth,
    }))
    notify('Signed out cleanly.', 'info')
  }, [notify])

  const round1Passed = useMemo(
    () => state.round1Attempts.some((a) => a.passed),
    [state.round1Attempts]
  )

  const latestRound1 = useMemo(
    () => state.round1Attempts[state.round1Attempts.length - 1] || null,
    [state.round1Attempts]
  )

  const bestRound1 = useMemo(() => {
    if (state.round1Attempts.length === 0) return null
    return state.round1Attempts.reduce((best, cur) =>
      cur.percentage > best.percentage ? cur : best
    )
  }, [state.round1Attempts])

  const verifiedDomains = useMemo(() => {
    return Object.entries(state.round2Attempts)
      .filter(([, attempts]) => Array.isArray(attempts) && attempts.some((a) => a.passed))
      .map(([domainId]) => domainId)
  }, [state.round2Attempts])

  const qualificationLevel = useMemo(() => {
    if (verifiedDomains.length > 0) return 'Skilled'
    if (round1Passed) return 'Semi-Skilled'
    if (state.round1Attempts.length > 0) return 'In Progress'
    return 'Not Started'
  }, [verifiedDomains.length, round1Passed, state.round1Attempts.length])

  const overallProgress = useMemo(() => {
    if (verifiedDomains.length > 0) return 100
    if (round1Passed) {
      const hasR2Attempt = Object.values(state.round2Attempts).some((arr) => arr.length > 0)
      return hasR2Attempt ? 80 : 55
    }
    if (state.round1Attempts.length > 0) {
      const completedCount = Object.values(state.completedModules).filter(Boolean).length
      return Math.min(45, 25 + completedCount * 5)
    }
    return 10
  }, [verifiedDomains.length, round1Passed, state.round1Attempts.length, state.round2Attempts, state.completedModules])

  const latestRoadmapTopics = useMemo(() => {
    const activeTopics = new Map()
    const r2List = state.round2Attempts[state.selectedDomain] || []
    const latestR2 = r2List[r2List.length - 1]

    if (round1Passed && latestR2 && !latestR2.passed) {
      latestR2.topicBreakdown
        .filter((tb) => tb.percentage < 75)
        .sort((a, b) => a.percentage - b.percentage)
        .forEach((tb) => activeTopics.set(tb.topic, tb.percentage))
    } else if (latestRound1) {
      latestRound1.topicBreakdown
        .filter((tb) => tb.percentage < 80)
        .sort((a, b) => a.percentage - b.percentage)
        .forEach((tb) => activeTopics.set(tb.topic, tb.percentage))
    }

    if (activeTopics.size === 0) {
      return [
        { topic: 'Programming Fundamentals', score: null, isWeak: false },
        { topic: 'DSA', score: null, isWeak: false },
        { topic: 'Analytical Thinking', score: null, isWeak: false },
        { topic: 'Problem Solving', score: null, isWeak: false },
      ].map((item) => ({
        ...item,
        ...(LEARNING_RESOURCES[item.topic] || LEARNING_RESOURCES['DSA']),
        moduleKey: `default-${item.topic}`,
      }))
    }

    return Array.from(activeTopics.entries()).map(([topic, score]) => ({
      topic,
      score,
      isWeak: score < 60,
      ...(LEARNING_RESOURCES[topic] || {
        week: 2,
        title: `${topic} Practice Sprint`,
        difficulty: 'Intermediate',
        duration: '3 hrs',
        description: `Targeted practice module to strengthen ${topic} concepts before your next attempt.`,
        resources: [
          { label: `MDN / Official Guide — ${topic}`, type: 'Docs', url: 'https://developer.mozilla.org/' },
          { label: `freeCodeCamp — ${topic} Walkthrough`, type: 'Video', url: 'https://www.freecodecamp.org/' },
        ],
        exercises: [`Core ${topic} Concept Quiz`, `2 Practical ${topic} Scenarios`],
      }),
      moduleKey: `${round1Passed ? state.selectedDomain : 'r1'}-${topic}`,
    }))
  }, [latestRound1, round1Passed, state.round2Attempts, state.selectedDomain])

  // Start an exam session on the server (server hides correctIndex until submission)
  const startAssessmentSession = useCallback(
    async ({ round, domainId }) => {
      const payload = await apiRequest('/api/assessments/start', {
        method: 'POST',
        body: JSON.stringify({
          round_number: round,
          domain_id: round === 2 ? domainId : null,
          pass_threshold: state.passThreshold,
        }),
      })
      return payload
    },
    [state.passThreshold]
  )

  const logProctorEvent = useCallback(async (sessionId, event) => {
    if (!sessionId) return null
    try {
      return await apiRequest(`/api/assessments/${sessionId}/proctor-event`, {
        method: 'POST',
        body: JSON.stringify({
          event_type: event.type || 'proctor_alert',
          severity: event.severity || 'Warning',
          source: event.source || 'camera',
          confidence: typeof event.confidence === 'number' ? event.confidence : null,
          message: event.message || 'Proctoring notice',
          occurred_at: event.timestamp,
          metadata: event.metadata || {},
        }),
      })
    } catch {
      return null
    }
  }, [])

  // Submit assessment to FastAPI for server-side scoring, DB storage & passport issuance
  const submitAssessment = useCallback(
    async ({
      sessionId,
      round,
      domainId,
      answers,
      timeTakenSeconds,
      autoSubmitted = false,
      terminationReason = '',
      terminationTimestamp = '',
      proctoringSummary = null,
    }) => {
      const stringAnswers = {}
      Object.entries(answers || {}).forEach(([k, v]) => {
        if (v !== undefined && v !== null) stringAnswers[String(k)] = Number(v)
      })

      const result = await apiRequest(`/api/assessments/${sessionId}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          answers: stringAnswers,
          time_taken_seconds: timeTakenSeconds,
          auto_submitted: autoSubmitted,
          termination_reason: terminationReason,
          termination_timestamp: terminationTimestamp || null,
          proctoring_summary: proctoringSummary,
        }),
      })

      await syncStudentDashboard()

      if (result.autoSubmitted) {
        notify(`Assessment auto-submitted: ${result.terminationReason}`, 'warning')
      } else if (result.passed && round === 1) {
        notify('Round 1 passed! Status upgraded to Fundamentals Verified (Semi-Skilled).', 'success')
      } else if (result.passed && round === 2) {
        notify(`Domain verified! You earned Skilled status in ${getDomainById(domainId).name}.`, 'success')
      } else {
        notify('Assessment completed. Review your gap analysis and learning roadmap.', 'warning')
      }

      return result
    },
    [notify, syncStudentDashboard]
  )

  const fetchAttemptReview = useCallback(async (attemptId) => {
    return apiRequest(`/api/assessments/attempts/${attemptId}/review`)
  }, [])

  const submitFlagDispute = useCallback(
    async ({ attemptId, note }) => {
      const cleanNote = (note || '').trim()
      if (!cleanNote) return false
      await apiRequest(`/api/assessments/attempts/${attemptId}/dispute`, {
        method: 'POST',
        body: JSON.stringify({ note: cleanNote }),
      })
      await syncStudentDashboard()
      notify(t.proctoring.disputeSaved, 'info')
      return true
    },
    [notify, syncStudentDashboard, t.proctoring.disputeSaved]
  )

  const toggleModuleComplete = useCallback(
    async (moduleKey) => {
      const nextVal = !state.completedModules[moduleKey]
      setState((prev) => ({
        ...prev,
        completedModules: {
          ...prev.completedModules,
          [moduleKey]: nextVal,
        },
      }))
      if (authUser?.role === 'student') {
        try {
          const res = await apiRequest(`/api/roadmap/modules/${encodeURIComponent(moduleKey)}`, {
            method: 'PUT',
            body: JSON.stringify({ completed: nextVal }),
          })
          setState((prev) => ({ ...prev, completedModules: res.completedModules || prev.completedModules }))
        } catch {
          // ignore network hiccup
        }
      }
    },
    [state.completedModules, authUser]
  )

  const toggleShortlist = useCallback(
    async (candidateId, candidateName) => {
      const wasShortlisted = state.shortlistedIds.includes(candidateId)
      if (authUser?.role === 'recruiter') {
        try {
          const res = await apiRequest(`/api/recruiter/shortlist/${encodeURIComponent(candidateId)}`, {
            method: 'POST',
          })
          setState((prev) => ({ ...prev, shortlistedIds: res.shortlistedIds || [] }))
          notify(
            wasShortlisted
              ? `Removed ${candidateName || 'candidate'} from shortlist.`
              : `Shortlisted ${candidateName || 'candidate'} for interview review.`,
            wasShortlisted ? 'info' : 'success'
          )
          return
        } catch (err) {
          notify(err.message || 'Unable to update shortlist.', 'warning')
          return
        }
      }
      setState((prev) => {
        const next = wasShortlisted
          ? prev.shortlistedIds.filter((id) => id !== candidateId)
          : [...prev.shortlistedIds, candidateId]
        return { ...prev, shortlistedIds: next }
      })
    },
    [state.shortlistedIds, authUser, notify]
  )

  const updateProfile = useCallback(
    async (updates) => {
      setState((prev) => {
        const merged = { ...prev.profile, ...updates }
        return {
          ...prev,
          profile: { ...merged, initials: computeInitials(merged.name || '') },
        }
      })

      if (authUser) {
        try {
          const res = await apiRequest('/api/profile', {
            method: 'PUT',
            body: JSON.stringify({
              name: updates.name,
              phone: updates.phone,
              location: updates.location,
              headline: updates.headline,
              college: updates.college,
              availability: updates.availability,
              company: updates.company,
              designation: updates.designation,
              college_blind_mode: updates.collegeBlindMode,
            }),
          })
          if (res?.user) {
            saveStoredSession(res.user)
            setAuthUser(res.user)
          }
        } catch (err) {
          notify(err.message || 'Failed to sync profile to server.', 'warning')
          return
        }
      }
      notify('Profile settings saved.', 'success')
    },
    [authUser, notify]
  )

  const setSetting = useCallback(
    (key, value) => {
      setState((prev) => ({ ...prev, [key]: value }))
      if (authUser && ['language', 'theme', 'passThreshold'].includes(key)) {
        const fieldMap = {
          language: { preferred_language: value },
          theme: { preferred_theme: value },
          passThreshold: { pass_threshold: value },
        }
        apiRequest('/api/profile', {
          method: 'PUT',
          body: JSON.stringify(fieldMap[key]),
        }).catch(() => {})
      }
    },
    [authUser]
  )

  const toggleTheme = useCallback(() => {
    setState((prev) => {
      const nextTheme = prev.theme === 'dark' ? 'light' : 'dark'
      if (authUser) {
        apiRequest('/api/profile', {
          method: 'PUT',
          body: JSON.stringify({ preferred_theme: nextTheme }),
        }).catch(() => {})
      }
      return { ...prev, theme: nextTheme }
    })
  }, [authUser])

  // Demo Helpers wired to FastAPI backend DB
  const runServerDemoState = useCallback(
    async (action, message, type) => {
      const user = await demoLoginAccount('student')
      setAuthUser(user)
      const dash = await apiRequest('/api/student/demo-state', {
        method: 'POST',
        body: JSON.stringify({ action }),
      })
      applyDashboardPayload(dash)
      notify(message, type)
    },
    [applyDashboardPayload, notify]
  )

  const resetJourney = useCallback(async () => {
    if (authUser?.role === 'student') {
      try {
        const dash = await apiRequest('/api/student/demo-state', {
          method: 'POST',
          body: JSON.stringify({ action: 'reset' }),
        })
        applyDashboardPayload(dash)
        notify('Journey reset to Not Started.', 'info')
        return
      } catch {
        // fallback below
      }
    }
    setState((prev) => ({
      ...DEFAULT_STATE,
      language: prev.language,
      theme: prev.theme,
      lowBandwidth: prev.lowBandwidth,
      profile: prev.profile,
    }))
    notify('Journey reset to Not Started.', 'info')
  }, [authUser, applyDashboardPayload, notify])

  const simulateFailRound1 = useCallback(() => {
    runServerDemoState('fail_r1', 'Demo state: Round 1 failed (42%). Gap roadmap generated!', 'warning').catch((e) =>
      notify(e.message, 'warning')
    )
  }, [runServerDemoState, notify])

  const simulatePassRound1 = useCallback(() => {
    runServerDemoState('pass_r1', 'Demo state: Fundamentals Verified (Semi-Skilled). Round 2 unlocked!', 'success').catch((e) =>
      notify(e.message, 'warning')
    )
  }, [runServerDemoState, notify])

  const simulatePassRound2 = useCallback(() => {
    runServerDemoState('pass_r2', 'Demo state: Full journey complete! Web Development Skill Passport issued.', 'success').catch((e) =>
      notify(e.message, 'warning')
    )
  }, [runServerDemoState, notify])

  const recruiterCandidates = state.recruiterPool

  const value = {
    state,
    t,
    authUser,
    backendStatus,
    toasts,
    notify,
    dismissToast,
    round1Passed,
    latestRound1,
    bestRound1,
    verifiedDomains,
    qualificationLevel,
    overallProgress,
    latestRoadmapTopics,
    recruiterCandidates,
    registerUser,
    loginUser,
    quickDemoLogin,
    logoutUser,
    startAssessmentSession,
    logProctorEvent,
    submitAssessment,
    fetchAttemptReview,
    submitFlagDispute,
    syncRecruiterCandidates,
    toggleModuleComplete,
    toggleShortlist,
    updateProfile,
    setSetting,
    toggleTheme,
    resetJourney,
    simulateFailRound1,
    simulatePassRound1,
    simulatePassRound2,
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside AppProvider')
  return ctx
}
