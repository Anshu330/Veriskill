import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Clock,
  Lock,
  Play,
  Flag,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  CheckCircle2,
  XCircle,
  Award,
  BookOpen,
  RotateCcw,
  Grid,
  ShieldAlert,
  MessageSquareWarning,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import { DOMAINS, ROUND_1_META, getDomainById } from '../data/domains'
import { ROUND_1_QUESTIONS } from '../data/questions'
import { stopMediaStream } from '../services/proctoringService'
import DomainIcon from '../components/DomainIcon'
import ProgressRing from '../components/ProgressRing'
import { ProctoringPrecheck, ActiveProctorBar } from '../components/ProctoringMonitor'

function formatTime(secs) {
  const s = Math.max(0, secs)
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
}

export default function Assessments() {
  const {
    t,
    state,
    round1Passed,
    latestRound1,
    verifiedDomains,
    startAssessmentSession,
    logProctorEvent,
    submitAssessment,
    fetchAttemptReview,
    submitFlagDispute,
    setSetting,
    notify,
  } = useApp()
  const navigate = useNavigate()
  const isLight = state.theme === 'light'

  const [mode, setMode] = useState('hub') // 'hub' | 'precheck' | 'running' | 'result'
  const [activeRound, setActiveRound] = useState(1)
  const [activeDomainId, setActiveDomainId] = useState(state.selectedDomain || 'web-development')
  const [activeSessionId, setActiveSessionId] = useState(null)
  const [liveQuestions, setLiveQuestions] = useState([])
  const [currentIdx, setCurrentIdx] = useState(0)
  const [answers, setAnswers] = useState({})
  const [marked, setMarked] = useState({})
  const [secondsLeft, setSecondsLeft] = useState(15 * 60)
  const [startedAt, setStartedAt] = useState(null)
  const [showConfirm, setShowConfirm] = useState(false)
  const [lastResult, setLastResult] = useState(null)
  const [reviewQuestions, setReviewQuestions] = useState([])
  const [showReview, setShowReview] = useState(false)
  const [showJump, setShowJump] = useState(false)
  const [examLocked, setExamLocked] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [disputeText, setDisputeText] = useState('')

  const activeMeta = useMemo(() => {
    if (activeRound === 1) {
      return { title: ROUND_1_META.title, label: 'Round 1' }
    }
    const dom = getDomainById(activeDomainId)
    return { title: dom.name, label: 'Round 2' }
  }, [activeRound, activeDomainId])

  const submitRef = useRef(null)
  const answersRef = useRef(answers)
  const startedAtRef = useRef(startedAt)
  const sessionIdRef = useRef(activeSessionId)
  const proctorStreamRef = useRef(null)
  const proctorEngineRef = useRef(null)
  const micStreamRef = useRef(null)
  const audioEngineRef = useRef(null)
  const proctorSummaryRef = useRef({ level: 'Normal', warningPoints: 0, warningCount: 0, events: [] })
  const autoSubmittedRef = useRef(false)

  useEffect(() => {
    answersRef.current = answers
  }, [answers])

  useEffect(() => {
    startedAtRef.current = startedAt
  }, [startedAt])

  useEffect(() => {
    sessionIdRef.current = activeSessionId
  }, [activeSessionId])

  const releaseCamera = useCallback(() => {
    stopMediaStream(proctorStreamRef.current)
    proctorStreamRef.current = null
    proctorEngineRef.current?.dispose?.()
    proctorEngineRef.current = null
    stopMediaStream(micStreamRef.current)
    micStreamRef.current = null
    audioEngineRef.current?.dispose?.()
    audioEngineRef.current = null
  }, [])

  useEffect(() => {
    return () => releaseCamera()
  }, [releaseCamera])

  const finalizeExam = useCallback(
    async ({ autoSubmitted = false, terminationReason = '', terminationTimestamp = '' } = {}) => {
      if (autoSubmittedRef.current) return
      autoSubmittedRef.current = true
      setExamLocked(true)
      setSubmitting(true)
      setShowConfirm(false)
      releaseCamera()

      const startTs = startedAtRef.current
      const elapsed = startTs ? Math.max(5, Math.round((Date.now() - startTs) / 1000)) : 60
      const sid = sessionIdRef.current

      try {
        const result = await submitAssessment({
          sessionId: sid,
          round: activeRound,
          domainId: activeDomainId,
          answers: answersRef.current,
          timeTakenSeconds: elapsed,
          autoSubmitted,
          terminationReason,
          terminationTimestamp,
          proctoringSummary: proctorSummaryRef.current,
        })
        setLastResult(result)
        setReviewQuestions(result.reviewQuestions || [])
        setDisputeText('')
        setMode('result')
      } catch (err) {
        autoSubmittedRef.current = false
        setExamLocked(false)
        notify(err.message || 'Failed to submit assessment to server.', 'warning')
      } finally {
        setSubmitting(false)
      }
    },
    [activeRound, activeDomainId, releaseCamera, submitAssessment, notify]
  )

  submitRef.current = () => finalizeExam({ autoSubmitted: false })

  useEffect(() => {
    if (mode !== 'running') return undefined
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer)
          if (submitRef.current) submitRef.current()
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [mode])

  // Strict Tab Switching & Window Focus Monitoring (auto-submit + server violation log on first confirmed event)
  useEffect(() => {
    if (mode !== 'running') return undefined

    const triggerTabViolation = (source) => {
      if (autoSubmittedRef.current) return
      const eventTime = new Date().toISOString()
      const reason = `${t.proctoring.tabViolationReason} (${source})`
      logProctorEvent(sessionIdRef.current, {
        type: 'tab_switch',
        source: 'tab',
        severity: 'Critical',
        message: reason,
        timestamp: eventTime,
        metadata: { source },
      })
      finalizeExam({
        autoSubmitted: true,
        terminationReason: reason,
        terminationTimestamp: eventTime,
      })
    }

    const onVisibilityChange = () => {
      if (document.hidden) triggerTabViolation('document.hidden')
    }
    const onWindowBlur = () => triggerTabViolation('window.blur')
    const onPageHide = () => triggerTabViolation('pagehide')

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('blur', onWindowBlur)
    window.addEventListener('pagehide', onPageHide)

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('blur', onWindowBlur)
      window.removeEventListener('pagehide', onPageHide)
    }
  }, [mode, finalizeExam, logProctorEvent, t.proctoring.tabViolationReason])

  const openPrecheck = (round, domainId = activeDomainId) => {
    if (round === 2 && !round1Passed) {
      notify('Pass Round 1 Universal Fundamentals Assessment before starting Round 2.', 'warning')
      return
    }
    releaseCamera()
    setActiveRound(round)
    setActiveDomainId(domainId)
    if (round === 2) setSetting('selectedDomain', domainId)
    setMode('precheck')
  }

  const handleProctoringReady = async ({ stream, engine, micStream, audioEngine }) => {
    try {
      const sessionData = await startAssessmentSession({
        round: activeRound,
        domainId: activeDomainId,
      })
      proctorStreamRef.current = stream
      proctorEngineRef.current = engine
      micStreamRef.current = micStream
      audioEngineRef.current = audioEngine
      proctorSummaryRef.current = { level: 'Normal', warningPoints: 0, warningCount: 0, events: [] }
      autoSubmittedRef.current = false
      setActiveSessionId(sessionData.sessionId)
      setLiveQuestions(sessionData.questions || [])
      setExamLocked(false)
      setCurrentIdx(0)
      setAnswers({})
      setMarked({})
      setShowReview(false)
      setShowJump(false)
      setSecondsLeft((sessionData.durationMinutes || 15) * 60)
      setStartedAt(Date.now())
      setMode('running')
    } catch (err) {
      stopMediaStream(stream)
      stopMediaStream(micStream)
      engine?.dispose?.()
      audioEngine?.dispose?.()
      notify(err.message || 'Could not start assessment session on server.', 'warning')
      setMode('hub')
    }
  }

  const handleSelectOption = (optionIdx) => {
    if (examLocked || autoSubmittedRef.current) return
    setAnswers((prev) => ({ ...prev, [currentIdx]: optionIdx }))
  }

  const toggleMark = () => {
    if (examLocked) return
    setMarked((prev) => ({ ...prev, [currentIdx]: !prev[currentIdx] }))
  }

  const handleExitRunning = () => {
    releaseCamera()
    setMode('hub')
  }

  const handleProctorStatusUpdate = useCallback(
    (status) => {
      proctorSummaryRef.current = {
        level: status.level,
        warningPoints: status.warningPoints,
        warningCount: status.warningCount ?? status.warningPoints,
        events: status.events,
      }
      if (status.newEvent) {
        logProctorEvent(sessionIdRef.current, status.newEvent)
      }
    },
    [logProctorEvent]
  )

  const handleCriticalProctor = useCallback(
    (status) => {
      if (autoSubmittedRef.current) return
      proctorSummaryRef.current = {
        level: status.level,
        warningPoints: status.warningPoints,
        warningCount: status.warningCount ?? status.warningPoints,
        events: status.events,
      }
      if (status.newEvent) {
        logProctorEvent(sessionIdRef.current, status.newEvent)
      }
      const detailMsg = status?.newEvent?.message
        ? `${t.proctoring.proctorViolationReason}: ${status.newEvent.message}`
        : t.proctoring.proctorViolationReason
      finalizeExam({
        autoSubmitted: true,
        terminationReason: detailMsg,
        terminationTimestamp: new Date().toISOString(),
      })
    },
    [finalizeExam, logProctorEvent, t.proctoring.proctorViolationReason]
  )

  const viewLatestAttempt = async (attempt) => {
    setActiveRound(attempt.round)
    if (attempt.domainId) setActiveDomainId(attempt.domainId)
    setLastResult(attempt)
    setShowReview(false)
    setDisputeText(attempt.disputeNote || '')
    try {
      const rev = await fetchAttemptReview(attempt.id)
      setReviewQuestions(rev.reviewQuestions || [])
    } catch {
      setReviewQuestions([])
    }
    setMode('result')
  }

  const handleDisputeSubmit = async (e) => {
    e.preventDefault()
    if (!lastResult || !disputeText.trim()) return
    try {
      const ok = await submitFlagDispute({
        attemptId: lastResult.id,
        note: disputeText,
      })
      if (ok) {
        setLastResult((prev) => ({
          ...prev,
          disputeNote: disputeText.trim(),
          disputeStatus: 'Pending Human Review',
        }))
      }
    } catch (err) {
      notify(err.message || 'Failed to record dispute.', 'warning')
    }
  }

  const trackCls = isLight ? 'progress-track light' : 'progress-track'

  /* =========================================================
     HUB: ROUND 1 & ROUND 2 ASSESSMENT SELECTION
     ========================================================= */
  if (mode === 'hub') {
    return (
      <div className="page-container">
        <div className="stack-xl">
          <section className="studio-panel">
            <div className="row-between" style={{ gap: 28 }}>
              <div style={{ flex: 1, minWidth: 250 }}>
                <span className={`badge ${round1Passed ? 'badge-mint-adaptive' : 'badge-violet-adaptive'}`} style={{ marginBottom: 14 }}>
                  {round1Passed ? t.assessments.r1VerifiedBadge : t.assessments.r1Badge}
                </span>
                <h1 style={{ fontSize: 32, lineHeight: 1.12 }}>
                  {ROUND_1_META.title}
                </h1>
                <p className="studio-muted" style={{ marginTop: 10, fontSize: 15, maxWidth: '54ch' }}>
                  {t.assessments.r1Desc} ({ROUND_1_QUESTIONS.length} questions · {ROUND_1_META.durationMinutes} min)
                </p>

                <div className="row-wrap" style={{ marginTop: 26 }}>
                  <button type="button" className="btn btn-primary btn-lg" onClick={() => openPrecheck(1)}>
                    <Play size={16} />
                    <span>{state.round1Attempts.length > 0 ? t.assessments.retakeR1 : t.assessments.startR1}</span>
                  </button>
                  {latestRound1 && (
                    <button type="button" className="btn btn-outline-adaptive" onClick={() => viewLatestAttempt(latestRound1)}>
                      {t.assessments.lastResult} ({latestRound1.percentage}%)
                    </button>
                  )}
                </div>
              </div>

              {latestRound1 && (
                <ProgressRing
                  value={latestRound1.percentage}
                  size={104}
                  strokeWidth={7}
                  color={latestRound1.passed ? 'url(#ringGradSuccess)' : 'url(#ringGradDanger)'}
                  trackColor={isLight ? 'rgba(16, 19, 34, 0.09)' : 'rgba(255, 255, 255, 0.12)'}
                  sublabel={latestRound1.passed ? t.status.passed : 'Last'}
                />
              )}
            </div>
          </section>

          <div className="studio-guideline-strip">
            <ShieldAlert size={17} style={{ flexShrink: 0, color: '#a78bfa' }} />
            <span>
              <strong>{t.assessments.instructionsTitle}:</strong> {t.assessments.instructionsBody}
            </span>
          </div>

          <section className="stack-md">
            <div>
              <h2 style={{ fontSize: 22, display: 'flex', alignItems: 'center', gap: 9 }}>
                {!round1Passed && <Lock size={18} style={{ opacity: 0.55 }} />}
                {t.assessments.r2Heading}
              </h2>
              <p className="studio-muted" style={{ fontSize: 14, marginTop: 4 }}>
                {round1Passed ? t.assessments.r2SubOpen : t.assessments.r2SubLocked}
              </p>
            </div>

            <div className="grid-3">
              {DOMAINS.map((dom) => {
                const isVerified = verifiedDomains.includes(dom.id)
                const attempts = state.round2Attempts[dom.id] || []
                const lastAttempt = attempts[attempts.length - 1]

                return (
                  <button
                    key={dom.id}
                    type="button"
                    className="domain-tile"
                    disabled={!round1Passed}
                    onClick={() => openPrecheck(2, dom.id)}
                  >
                    <div className="row-between" style={{ width: '100%' }}>
                      <div
                        style={{
                          width: 42,
                          height: 42,
                          borderRadius: 12,
                          background: `${dom.color}1e`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <DomainIcon name={dom.icon} size={21} color={dom.color} />
                      </div>
                      <span className={`badge ${isVerified ? 'badge-mint-adaptive' : 'badge-subtle-adaptive'}`}>
                        {isVerified ? t.status.skilled : !round1Passed ? t.status.locked : lastAttempt ? `${lastAttempt.percentage}%` : `${dom.durationMinutes}m`}
                      </span>
                    </div>

                    <div>
                      <h3 style={{ fontSize: 17 }}>{dom.name}</h3>
                      <p className="studio-muted" style={{ fontSize: 13, marginTop: 4 }}>
                        {dom.skills.slice(0, 3).join(' · ')}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>
          </section>
        </div>
      </div>
    )
  }

  /* =========================================================
     PRE-EXAM PROCTORING CHECK GATE
     ========================================================= */
  if (mode === 'precheck') {
    return (
      <ProctoringPrecheck
        assessmentTitle={`${activeMeta.label} · ${activeMeta.title}`}
        onReadyToStart={handleProctoringReady}
        onCancel={() => setMode('hub')}
      />
    )
  }

  /* =========================================================
     RUNNER: PROCTORED, SERVER-BACKED QUESTION STAGE
     ========================================================= */
  if (mode === 'running' && liveQuestions.length > 0) {
    const q = liveQuestions[currentIdx]
    const answeredCount = Object.keys(answers).length

    return (
      <div className="page-container narrow">
        <div className="stack-lg">
          <ActiveProctorBar
            stream={proctorStreamRef.current}
            engine={proctorEngineRef.current}
            micStream={micStreamRef.current}
            audioEngine={audioEngineRef.current}
            active={!examLocked}
            onStatusUpdate={handleProctorStatusUpdate}
            onCriticalViolation={handleCriticalProctor}
          />

          <div className="row-between">
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: isLight ? 'var(--cobalt-bright)' : 'var(--lavender-soft)' }}>
                {activeMeta.label} · {q.topic}
              </div>
              <h2 style={{ fontSize: 20, marginTop: 2 }}>{activeMeta.title}</h2>
            </div>

            <div className="row-wrap" style={{ gap: 8 }}>
              <div className={`timer-studio ${secondsLeft < 120 ? 'urgent' : ''}`}>
                <Clock size={14} />
                <span>{formatTime(secondsLeft)}</span>
              </div>

              <div className="popover-anchor">
                <button
                  type="button"
                  className="btn btn-outline-adaptive btn-sm"
                  onClick={() => setShowJump((v) => !v)}
                >
                  <Grid size={14} />
                  <span>{currentIdx + 1}/{liveQuestions.length}</span>
                </button>
                {showJump && (
                  <div className="demo-popover" style={{ width: 224 }}>
                    <div className="demo-popover-header">
                      {answeredCount}/{liveQuestions.length} answered
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, padding: 4 }}>
                      {liveQuestions.map((_, idx) => {
                        const isCur = idx === currentIdx
                        const isAns = answers[idx] !== undefined
                        const isFlag = !!marked[idx]
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => { setCurrentIdx(idx); setShowJump(false) }}
                            style={{
                              height: 36,
                              borderRadius: 9,
                              fontFamily: 'var(--font-mono)',
                              fontSize: 12,
                              fontWeight: 700,
                              background: isCur ? '#2e43d8' : isFlag ? 'rgba(245,158,11,0.22)' : isAns ? 'rgba(16,185,129,0.22)' : 'rgba(255,255,255,0.08)',
                              color: isCur ? '#fff' : isFlag ? '#fbbf24' : isAns ? '#34d399' : '#e2e8f0',
                            }}
                          >
                            {idx + 1}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>

              <button type="button" className="btn btn-ghost btn-sm" onClick={handleExitRunning}>
                {t.assessments.exit}
              </button>
            </div>
          </div>

          <div className={trackCls}>
            <div className="progress-fill" style={{ width: `${((currentIdx + 1) / liveQuestions.length) * 100}%` }} />
          </div>

          <div key={q.id} className="studio-panel page-transition">
            <div className="row-between" style={{ marginBottom: 20 }}>
              <span className="mono studio-subtle" style={{ fontSize: 12.5 }}>
                {t.assessments.questionLabel} {currentIdx + 1} {t.assessments.ofLabel} {liveQuestions.length}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                style={{
                  background: marked[currentIdx] ? 'rgba(245, 158, 11, 0.16)' : 'rgba(148, 163, 184, 0.12)',
                  color: marked[currentIdx] ? '#f59e0b' : 'inherit',
                }}
                onClick={toggleMark}
              >
                <Flag size={13} />
                <span>{marked[currentIdx] ? t.assessments.markedReview : t.assessments.markReview}</span>
              </button>
            </div>

            <h3 style={{ fontSize: 21, lineHeight: 1.45 }}>
              {q.question}
            </h3>

            <div className="option-list" role="radiogroup" aria-label="Answer choices">
              {q.options.map((opt, idx) => {
                const isSelected = answers[currentIdx] === idx
                const keyChar = String.fromCharCode(65 + idx)
                return (
                  <button
                    key={idx}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    disabled={examLocked}
                    className={`studio-option ${isSelected ? 'selected' : ''}`}
                    onClick={() => handleSelectOption(idx)}
                  >
                    <span className="studio-option-key">{keyChar}</span>
                    <span>{opt}</span>
                  </button>
                )
              })}
            </div>

            <div className="row-between" style={{ marginTop: 32, paddingTop: 22, borderTop: '1px solid rgba(148,163,184,0.16)' }}>
              <button
                type="button"
                className="btn btn-outline-adaptive"
                disabled={currentIdx === 0 || examLocked}
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
              >
                <ChevronLeft size={16} />
                <span>{t.assessments.previous}</span>
              </button>

              <div className="row-wrap" style={{ gap: 10 }}>
                {currentIdx < liveQuestions.length - 1 ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={examLocked}
                    onClick={() => setCurrentIdx((i) => Math.min(liveQuestions.length - 1, i + 1))}
                  >
                    <span>{t.assessments.next}</span>
                    <ChevronRight size={16} />
                  </button>
                ) : null}

                <button
                  type="button"
                  className={`btn ${currentIdx === liveQuestions.length - 1 ? 'btn-primary' : 'btn-outline-adaptive'}`}
                  disabled={examLocked || submitting}
                  onClick={() => setShowConfirm(true)}
                >
                  <span>{t.assessments.submit}</span>
                  <CheckCircle2 size={15} />
                </button>
              </div>
            </div>
          </div>
        </div>

        {showConfirm && (
          <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="submit-modal-title">
            <div className={`modal-panel ${isLight ? 'light' : ''}`} style={{ maxWidth: 420 }}>
              <h3 id="submit-modal-title" style={{ fontSize: 22 }}>{t.assessments.readySubmitTitle}</h3>
              <p className="studio-muted" style={{ fontSize: 14, marginTop: 8, marginBottom: 24 }}>
                {answeredCount} {t.assessments.ofLabel} {liveQuestions.length} answered. Threshold: {state.passThreshold}%.
              </p>
              <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-outline-adaptive" onClick={() => setShowConfirm(false)}>
                  {t.assessments.keepReviewing}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={submitting}
                  onClick={() => finalizeExam({ autoSubmitted: false })}
                >
                  {t.assessments.confirmSubmit}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    )
  }

  /* =========================================================
     RESULT: SERVER-GRADED SCORE + INTEGRITY + DISPUTE REVIEW
     ========================================================= */
  if (mode === 'result' && lastResult) {
    const hasWarningsOrTermination =
      lastResult.autoSubmitted || (lastResult.proctoringSummary?.warningPoints || 0) > 0

    return (
      <div className="page-container narrow">
        <div className="stack-lg">
          {lastResult.autoSubmitted && (
            <div className="termination-banner" role="alert">
              <div className="row-wrap" style={{ gap: 10, marginBottom: 6 }}>
                <ShieldAlert size={20} color="#fb7185" />
                <strong style={{ fontSize: 16 }}>{t.proctoring.terminatedTitle}</strong>
              </div>
              <p style={{ fontSize: 13.5, opacity: 0.9, lineHeight: 1.55 }}>
                <strong>Reason:</strong> {lastResult.terminationReason}
                {lastResult.terminationTimestamp && (
                  <> · <span className="mono">{new Date(lastResult.terminationTimestamp).toLocaleTimeString()}</span></>
                )}
              </p>
              <p style={{ fontSize: 12.5, opacity: 0.78, marginTop: 6 }}>
                Your answered responses were saved immediately upon termination. Camera tracks were automatically stopped. {t.proctoring.accuracyNotice}
              </p>
            </div>
          )}

          <section className="studio-panel">
            <div className="row-between" style={{ gap: 28 }}>
              <div style={{ flex: 1, minWidth: 240 }}>
                <span
                  className={`badge ${
                    lastResult.autoSubmitted
                      ? 'badge-rose-adaptive'
                      : lastResult.passed
                      ? 'badge-mint-adaptive'
                      : 'badge-rose-adaptive'
                  }`}
                  style={{ marginBottom: 14 }}
                >
                  {lastResult.passed ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                  {lastResult.autoSubmitted
                    ? t.assessments.terminatedBadge
                    : lastResult.passed
                    ? t.assessments.passedBadge
                    : t.assessments.belowThresholdBadge}
                </span>

                <h1 style={{ fontSize: 30, lineHeight: 1.15 }}>
                  {lastResult.passed
                    ? lastResult.round === 1
                      ? t.status.fundamentalsVerified
                      : `${getDomainById(lastResult.domainId).name} ${t.status.verified}`
                    : lastResult.autoSubmitted
                    ? 'Attempt Saved · Review Required'
                    : 'Keep learning — you’re getting closer'}
                </h1>

                <p className="studio-muted" style={{ marginTop: 10, fontSize: 14.5 }}>
                  {lastResult.passed
                    ? lastResult.round === 1
                      ? 'Semi-Skilled achieved. Round 2 domains are now unlocked.'
                      : 'Skilled qualification added to your Digital Skill Passport.'
                    : `Scored ${lastResult.percentage}% (need ${lastResult.passThreshold}%). Review your topics or retake cleanly.`}
                </p>

                <div className="row-wrap" style={{ marginTop: 24 }}>
                  {lastResult.passed && lastResult.round === 1 && (
                    <button type="button" className="btn btn-primary" onClick={() => setMode('hub')}>
                      Choose Round 2 Domain <ChevronRight size={16} />
                    </button>
                  )}
                  {lastResult.passed && lastResult.round === 2 && (
                    <button type="button" className="btn btn-primary" onClick={() => navigate('/skill-passport')}>
                      <Award size={16} /> {t.hero.viewPassportBtn}
                    </button>
                  )}
                  {!lastResult.passed && (
                    <button type="button" className="btn btn-primary" onClick={() => navigate('/learning-roadmap')}>
                      <BookOpen size={16} /> {t.overview.openRoadmap}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-outline-adaptive"
                    onClick={() => openPrecheck(lastResult.round, lastResult.domainId || activeDomainId)}
                  >
                    <RotateCcw size={15} /> {t.assessments.retake}
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={() => setMode('hub')}>
                    {t.assessments.allAssessments}
                  </button>
                </div>
              </div>

              <ProgressRing
                value={lastResult.percentage}
                size={128}
                strokeWidth={9}
                color={lastResult.passed ? 'url(#ringGradSuccess)' : 'url(#ringGradDanger)'}
                trackColor={isLight ? 'rgba(16, 19, 34, 0.08)' : 'rgba(255, 255, 255, 0.12)'}
                sublabel={`${lastResult.correct}/${lastResult.total} · ${formatTime(lastResult.timeTakenSeconds)}`}
              />
            </div>

            <div style={{ marginTop: 32, paddingTop: 26, borderTop: '1px solid rgba(148,163,184,0.16)' }}>
              <div className="studio-subtle" style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 16 }}>
                {t.assessments.topicBreakdown}
              </div>
              <div className="grid-2" style={{ gap: '16px 28px' }}>
                {lastResult.topicBreakdown.map((tb) => {
                  const colorClass = tb.percentage >= 75 ? 'success' : tb.percentage >= 60 ? 'warning' : 'danger'
                  return (
                    <div key={tb.topic}>
                      <div className="row-between" style={{ marginBottom: 6, fontSize: 13.5 }}>
                        <span style={{ fontWeight: 500 }}>{tb.topic}</span>
                        <span className="mono studio-muted" style={{ fontSize: 12.5 }}>{tb.percentage}%</span>
                      </div>
                      <div className={trackCls}>
                        <div className={`progress-fill ${colorClass}`} style={{ width: `${tb.percentage}%` }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </section>

          {hasWarningsOrTermination && (
            <section className="studio-panel" style={{ padding: 26 }}>
              <div className="row-wrap" style={{ gap: 8, marginBottom: 8 }}>
                <MessageSquareWarning size={17} color="#f59e0b" />
                <h3 style={{ fontSize: 17 }}>{t.proctoring.disputeTitle}</h3>
              </div>
              <p className="studio-muted" style={{ fontSize: 13, marginBottom: 14 }}>
                {t.proctoring.accuracyNotice}
              </p>

              {lastResult.disputeStatus ? (
                <div className="badge badge-mint-adaptive" style={{ padding: '7px 14px' }}>
                  <CheckCircle2 size={13} />
                  <span>{lastResult.disputeStatus}: “{lastResult.disputeNote}”</span>
                </div>
              ) : (
                <form onSubmit={handleDisputeSubmit} className="row-wrap" style={{ gap: 10 }}>
                  <input
                    className="input-clean"
                    style={{ flex: 1, minWidth: 220 }}
                    value={disputeText}
                    onChange={(e) => setDisputeText(e.target.value)}
                    placeholder={t.proctoring.disputePlaceholder}
                    required
                  />
                  <button type="submit" className="btn btn-outline-adaptive btn-sm">
                    {t.proctoring.disputeSubmit}
                  </button>
                </form>
              )}
            </section>
          )}

          {reviewQuestions.length > 0 && (
            <>
              <button
                type="button"
                className="btn btn-outline-adaptive"
                style={{ justifyContent: 'space-between', borderRadius: 16, padding: '14px 20px' }}
                onClick={() => setShowReview((v) => !v)}
              >
                <span>{t.assessments.inspectExplanations} ({reviewQuestions.length})</span>
                <ChevronDown size={17} className={`chevron-rot ${showReview ? 'open' : ''}`} />
              </button>

              <div className={`accordion-body ${showReview ? 'open' : ''}`}>
                <div className="accordion-inner">
                  <div className="stack-sm">
                    {reviewQuestions.map((q, idx) => {
                      const chosen = lastResult.answers?.[String(idx)] ?? lastResult.answers?.[idx]
                      const isCorrect = chosen === q.correctIndex
                      return (
                        <div key={q.id} className="studio-review-item">
                          <div className="row-between" style={{ marginBottom: 6 }}>
                            <span className="studio-subtle" style={{ fontSize: 12 }}>Q{idx + 1} · {q.topic}</span>
                            <span className={`badge ${isCorrect ? 'badge-mint-adaptive' : 'badge-rose-adaptive'}`}>
                              {isCorrect ? 'Correct' : 'Review'}
                            </span>
                          </div>
                          <div style={{ fontSize: 14.5, fontWeight: 600, marginBottom: 4 }}>{q.question}</div>
                          <div className="studio-muted" style={{ fontSize: 13 }}>
                            <strong>Correct:</strong> {q.options[q.correctIndex]} — {q.explanation}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    )
  }

  return null
}
