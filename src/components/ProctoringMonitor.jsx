import React, { useState, useEffect, useRef } from 'react'
import {
  Camera,
  Mic,
  MicOff,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  ShieldAlert,
  Eye,
  XCircle,
  Loader2,
  Play,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import {
  createProctoringEngine,
  ProctoringSessionTracker,
  DEFAULT_PROCTORING_CONFIG,
  stopMediaStream,
} from '../services/proctoringService'
import {
  createAudioProctoringEngine,
  AudioProctoringTracker,
  DEFAULT_AUDIO_PROCTORING_CONFIG,
} from '../services/audioProctoringService'

/**
 * Pre-Exam Camera + Microphone Permission, Live Mic Test & Face Visibility Gate
 */
export function ProctoringPrecheck({ assessmentTitle, onReadyToStart, onCancel }) {
  const { t } = useApp()
  const videoRef = useRef(null)
  const camStreamRef = useRef(null)
  const micStreamRef = useRef(null)
  const engineRef = useRef(null)
  const audioEngineRef = useRef(null)
  const intervalRef = useRef(null)
  const audioIntervalRef = useRef(null)

  const [permState, setPermState] = useState('idle') // 'idle' | 'requesting' | 'granted' | 'error'
  const [errorMsg, setErrorMsg] = useState('')
  const [engineStatus, setEngineStatus] = useState('pending') // 'pending' | 'loading' | 'ready'
  const [engineDetail, setEngineDetail] = useState('')
  const [audioDetail, setAudioDetail] = useState('')
  const [facePassCount, setFacePassCount] = useState(0)
  const [micReadyCount, setMicReadyCount] = useState(0)
  const [micLevel, setMicLevel] = useState(0)
  const [liveStatusText, setLiveStatusText] = useState('')

  const allChecksPassed =
    permState === 'granted' &&
    engineStatus === 'ready' &&
    facePassCount >= 3 &&
    micReadyCount >= 2

  const cleanupPrecheck = () => {
    if (intervalRef.current) clearInterval(intervalRef.current)
    if (audioIntervalRef.current) clearInterval(audioIntervalRef.current)
    intervalRef.current = null
    audioIntervalRef.current = null
    engineRef.current?.dispose?.()
    engineRef.current = null
    audioEngineRef.current?.dispose?.()
    audioEngineRef.current = null
    stopMediaStream(camStreamRef.current)
    stopMediaStream(micStreamRef.current)
    camStreamRef.current = null
    micStreamRef.current = null
  }

  useEffect(() => {
    return () => cleanupPrecheck()
  }, [])

  const startMediaCheck = async () => {
    cleanupPrecheck()
    setPermState('requesting')
    setErrorMsg('')
    setFacePassCount(0)
    setMicReadyCount(0)
    setMicLevel(0)

    if (!navigator.mediaDevices?.getUserMedia) {
      setPermState('error')
      setErrorMsg('Camera and Microphone APIs are unavailable in this browser context (requires HTTPS or localhost).')
      return
    }

    let camStream = null
    let micStream = null
    try {
      // Request camera & microphone explicitly so denial/unavailability of either is clearly reported
      camStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      })
    } catch (err) {
      setPermState('error')
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setErrorMsg('Camera permission was denied. Allow camera access in browser settings and retry.')
      } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
        setErrorMsg('No webcam device detected. Connect a camera to proceed with proctored assessment.')
      } else {
        setErrorMsg(err?.message || 'Unable to access webcam.')
      }
      return
    }

    try {
      micStream = await navigator.mediaDevices.getUserMedia({
        video: false,
        audio: {
          echoCancellation: true,
          noiseSuppression: false,
          autoGainControl: true,
        },
      })
    } catch (err) {
      stopMediaStream(camStream)
      setPermState('error')
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setErrorMsg('Microphone permission was denied. Allow microphone access in browser settings to continue.')
      } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
        setErrorMsg('No microphone detected. Connect a working microphone to start this proctored assessment.')
      } else {
        setErrorMsg(err?.message || 'Unable to access microphone.')
      }
      return
    }

    camStreamRef.current = camStream
    micStreamRef.current = micStream
    setPermState('granted')

    if (videoRef.current) {
      videoRef.current.srcObject = camStream
      await videoRef.current.play().catch(() => {})
    }

    setEngineStatus('loading')
    try {
      const [visionEngine, audioEngine] = await Promise.all([
        createProctoringEngine(),
        createAudioProctoringEngine(micStream),
      ])
      engineRef.current = visionEngine
      audioEngineRef.current = audioEngine
      setEngineDetail(visionEngine.initDetail)
      setAudioDetail(audioEngine.initDetail)
      setEngineStatus('ready')

      intervalRef.current = setInterval(() => {
        if (!videoRef.current || !engineRef.current) return
        const sample = engineRef.current.analyzeFrame(videoRef.current, performance.now())
        if (!sample.ready) return

        if (sample.multipleFaces || sample.additionalPerson) {
          setFacePassCount(0)
          setLiveStatusText('Multiple people detected — ensure only you are in frame.')
        } else if (sample.faceVisible && !sample.lookingAway) {
          setFacePassCount((c) => Math.min(4, c + 1))
          setLiveStatusText('Face visible and microphone ready.')
        } else if (sample.faceVisible && sample.lookingAway) {
          setFacePassCount(0)
          setLiveStatusText('Please look directly at the screen.')
        } else {
          setFacePassCount(0)
          setLiveStatusText('No face detected yet — adjust lighting or position.')
        }
      }, 360)

      audioIntervalRef.current = setInterval(() => {
        if (!audioEngineRef.current) return
        const m = audioEngineRef.current.analyzeAudio()
        if (m.ready) {
          setMicLevel(m.levelPercent)
          setMicReadyCount((c) => Math.min(3, c + 1))
        }
      }, DEFAULT_AUDIO_PROCTORING_CONFIG.samplingIntervalMs)
    } catch (err) {
      cleanupPrecheck()
      setPermState('error')
      setErrorMsg(err?.message || 'Unable to initialize local audio/vision proctoring.')
    }
  }

  const handleProceed = () => {
    if (!allChecksPassed || !camStreamRef.current || !micStreamRef.current) return
    if (intervalRef.current) clearInterval(intervalRef.current)
    if (audioIntervalRef.current) clearInterval(audioIntervalRef.current)
    intervalRef.current = null
    audioIntervalRef.current = null
    engineRef.current?.calibrateBaseline?.()

    const payload = {
      stream: camStreamRef.current,
      engine: engineRef.current,
      micStream: micStreamRef.current,
      audioEngine: audioEngineRef.current,
    }
    camStreamRef.current = null
    micStreamRef.current = null
    engineRef.current = null
    audioEngineRef.current = null
    onReadyToStart(payload)
  }

  const handleCancel = () => {
    cleanupPrecheck()
    onCancel()
  }

  return (
    <div className="page-container narrow">
      <div className="studio-panel stack-lg page-transition">
        <div>
          <span className="badge badge-violet-light" style={{ marginBottom: 12 }}>
            <ShieldCheck size={13} /> {assessmentTitle}
          </span>
          <h1 style={{ fontSize: 28, lineHeight: 1.15 }}>{t.proctoring.precheckTitle}</h1>
          <p className="studio-muted" style={{ marginTop: 8, fontSize: 14.5 }}>
            {t.proctoring.precheckSubtitle}
          </p>
        </div>

        {/* Clear Explanations */}
        <div className="grid-2" style={{ gap: 16 }}>
          <div className="proctor-info-box">
            <div style={{ fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', gap: 7 }}>
              <Camera size={15} color="#2e43d8" />
              <Mic size={15} color="#2e43d8" />
              <span>{t.proctoring.whyCameraTitle}</span>
            </div>
            <p style={{ fontSize: 13, marginTop: 6, opacity: 0.8, lineHeight: 1.55 }}>
              {t.proctoring.whyCameraDesc}
            </p>
          </div>

          <div className="proctor-info-box warning">
            <div style={{ fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', gap: 7 }}>
              <ShieldAlert size={15} color="#d97706" />
              <span>{t.proctoring.tabPolicyTitle}</span>
            </div>
            <p style={{ fontSize: 13, marginTop: 6, opacity: 0.85, lineHeight: 1.55 }}>
              {t.proctoring.tabPolicyDesc}
            </p>
          </div>
        </div>

        {/* Camera Preview + Mic Live Meter + Checklist */}
        <div className="grid-2" style={{ gap: 24, alignItems: 'center' }}>
          <div className="camera-preview-frame">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                transform: 'scaleX(-1)',
                display: permState === 'granted' ? 'block' : 'none',
              }}
            />
            {permState !== 'granted' && (
              <div className="camera-placeholder">
                <div style={{ display: 'flex', gap: 10, opacity: 0.55 }}>
                  <Camera size={28} />
                  <Mic size={28} />
                </div>
                <span style={{ fontSize: 13, opacity: 0.7 }}>
                  {permState === 'requesting'
                    ? 'Requesting camera & microphone...'
                    : 'Camera & microphone readiness check appears here'}
                </span>
              </div>
            )}
            {permState === 'granted' && (
              <div className="camera-live-pill">
                <span className="live-dot" />
                <span>{t.proctoring.cameraActive} · {t.proctoring.micActive}</span>
              </div>
            )}
          </div>

          <div className="stack-md">
            <div className="stack-sm">
              <div className={`check-row ${permState === 'granted' ? 'ok' : ''}`}>
                {permState === 'granted' ? <CheckCircle2 size={16} color="#10b981" /> : <Camera size={16} />}
                <span>{t.proctoring.checkPerm}</span>
              </div>
              <div className={`check-row ${engineStatus === 'ready' ? 'ok' : ''}`}>
                {engineStatus === 'ready' ? (
                  <CheckCircle2 size={16} color="#10b981" />
                ) : engineStatus === 'loading' ? (
                  <Loader2 size={16} className="spin" />
                ) : (
                  <ShieldCheck size={16} />
                )}
                <span>{t.proctoring.checkVision}</span>
              </div>
              <div className={`check-row ${facePassCount >= 3 && micReadyCount >= 2 ? 'ok' : ''}`}>
                {facePassCount >= 3 && micReadyCount >= 2 ? (
                  <CheckCircle2 size={16} color="#10b981" />
                ) : (
                  <Eye size={16} />
                )}
                <span>{t.proctoring.checkFace}</span>
              </div>
            </div>

            {permState === 'granted' && (
              <div>
                <div className="row-between" style={{ fontSize: 12, marginBottom: 5 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
                    <Mic size={13} color="#10b981" /> {t.proctoring.micTestLabel}
                  </span>
                  <span className="mono" style={{ opacity: 0.72 }}>{micLevel}%</span>
                </div>
                <div className="mic-meter-track">
                  <div className="mic-meter-fill" style={{ width: `${Math.max(4, micLevel)}%` }} />
                </div>
              </div>
            )}

            {(engineDetail || audioDetail) && (
              <div style={{ fontSize: 11.5, opacity: 0.65 }}>
                {[engineDetail, audioDetail].filter(Boolean).join(' · ')}
              </div>
            )}

            {liveStatusText && (
              <div style={{ fontSize: 12.5, fontWeight: 500, color: allChecksPassed ? '#059669' : '#d97706' }}>
                {liveStatusText}
              </div>
            )}

            {errorMsg && (
              <div className="field-error" role="alert">
                <XCircle size={15} style={{ flexShrink: 0 }} />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>
        </div>

        <p style={{ fontSize: 12, opacity: 0.65, lineHeight: 1.5 }}>
          {t.proctoring.accuracyNotice}
        </p>

        <div className="row-between" style={{ paddingTop: 12, borderTop: '1px solid rgba(148,163,184,0.18)' }}>
          <button type="button" className="btn btn-outline-adaptive" onClick={handleCancel}>
            {t.proctoring.cancelBtn}
          </button>
          <div className="row-wrap">
            {permState !== 'granted' && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={permState === 'requesting'}
                onClick={startMediaCheck}
              >
                <Camera size={16} />
                <span>{t.proctoring.enableCameraBtn}</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary"
              disabled={!allChecksPassed}
              onClick={handleProceed}
            >
              <Play size={16} />
              <span>{t.proctoring.startExamBtn}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * Combined Live Camera + Microphone Proctoring Indicator Bar & Simultaneous Monitoring Loops
 * Max Warnings strictly capped at 3; 3rd warning triggers idempotent auto-submission.
 */
export function ActiveProctorBar({
  stream,
  engine,
  micStream,
  audioEngine,
  active,
  onStatusUpdate,
  onCriticalViolation,
}) {
  const { t, notify } = useApp()
  const videoRef = useRef(null)
  const visionTrackerRef = useRef(new ProctoringSessionTracker(DEFAULT_PROCTORING_CONFIG))
  const audioTrackerRef = useRef(new AudioProctoringTracker(DEFAULT_AUDIO_PROCTORING_CONFIG))
  const combinedWarningsRef = useRef(0)
  const combinedEventsRef = useRef([])
  const criticalFiredRef = useRef(false)

  const [level, setLevel] = useState('Normal')
  const [warningCount, setWarningCount] = useState(0)
  const [micLevel, setMicLevel] = useState(0)
  const [lastAlert, setLastAlert] = useState('')

  const camLive = Boolean(active && stream?.getVideoTracks?.().some((tr) => tr.readyState === 'live'))
  const micLive = Boolean(active && micStream?.getAudioTracks?.().some((tr) => tr.readyState === 'live'))

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream
      videoRef.current.play().catch(() => {})
    }
  }, [stream])

  const emitCombinedEvent = (newEvent, source) => {
    if (!newEvent || criticalFiredRef.current) return
    const nextCount = Math.min(3, combinedWarningsRef.current + 1)
    combinedWarningsRef.current = nextCount
    const nextSeverity = nextCount >= 3 ? 'Critical' : 'Warning'
    const enrichedEvent = {
      ...newEvent,
      source: source || newEvent.source || 'camera',
      severity: nextSeverity,
      warningCount: nextCount,
    }
    combinedEventsRef.current = [...combinedEventsRef.current, enrichedEvent]

    setLevel(nextSeverity)
    setWarningCount(nextCount)
    setLastAlert(enrichedEvent.message)

    const payload = {
      level: nextSeverity,
      warningPoints: nextCount,
      warningCount: nextCount,
      events: combinedEventsRef.current,
      newEvent: enrichedEvent,
    }
    onStatusUpdate?.(payload)

    if (nextCount === 1) {
      notify(`Warning (1/3): ${enrichedEvent.message}`, 'warning')
    } else if (nextCount === 2) {
      notify(`Final Warning (2/3): ${enrichedEvent.message} Next alert auto-submits.`, 'warning')
    } else if (nextCount >= 3 && !criticalFiredRef.current) {
      criticalFiredRef.current = true
      onCriticalViolation?.(payload)
    }
  }

  // Camera loop
  useEffect(() => {
    if (!active || !engine) return undefined

    const timer = setInterval(() => {
      if (!videoRef.current || criticalFiredRef.current) return
      const sample = engine.analyzeFrame(videoRef.current, performance.now())
      const status = visionTrackerRef.current.recordSample(sample, Date.now())
      if (status.newEvent) {
        emitCombinedEvent(status.newEvent, 'camera')
      }
    }, DEFAULT_PROCTORING_CONFIG.samplingIntervalMs)

    return () => clearInterval(timer)
  }, [active, engine])

  // Microphone Audio VAD loop
  useEffect(() => {
    if (!active || !audioEngine) return undefined

    const audioTimer = setInterval(() => {
      if (criticalFiredRef.current) return
      const metrics = audioEngine.analyzeAudio()
      if (metrics.ready) {
        setMicLevel(metrics.levelPercent)
      }
      const status = audioTrackerRef.current.recordFrame(metrics, Date.now())
      if (status.newEvent) {
        emitCombinedEvent(status.newEvent, 'microphone')
      }
    }, DEFAULT_AUDIO_PROCTORING_CONFIG.samplingIntervalMs)

    return () => clearInterval(audioTimer)
  }, [active, audioEngine])

  const badgeCls =
    level === 'Critical'
      ? 'proctor-pill critical'
      : level === 'Warning'
      ? 'proctor-pill warning'
      : 'proctor-pill normal'

  const levelLabel =
    level === 'Critical'
      ? t.proctoring.statusCritical
      : level === 'Warning'
      ? t.proctoring.statusWarning
      : t.proctoring.statusNormal

  return (
    <div className="stack-sm">
      <div className="proctor-bar">
        <div className="proctor-thumb">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }}
          />
          <span className="live-dot-mini" title={camLive ? t.proctoring.cameraActive : t.proctoring.cameraInactive} />
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="row-wrap" style={{ gap: 8, alignItems: 'center' }}>
            <span className={badgeCls}>
              {level === 'Normal' ? <ShieldCheck size={12} /> : <AlertTriangle size={12} />}
              <span>{levelLabel}</span>
            </span>
            <span style={{ fontSize: 12, opacity: 0.78 }}>
              {camLive ? t.proctoring.cameraActive : t.proctoring.cameraInactive}
            </span>
            <span style={{ fontSize: 12, opacity: 0.78, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {micLive ? <Mic size={12} color="#10b981" /> : <MicOff size={12} color="#e11d48" />}
              <span>{micLive ? t.proctoring.micActive : t.proctoring.micInactive}</span>
            </span>
            <span className="mono" style={{ fontSize: 11.5, fontWeight: 700, opacity: 0.8 }}>
              {t.proctoring.warningsCount}: {warningCount}/3
            </span>
          </div>

          <div className="row-between" style={{ gap: 10, marginTop: 4 }}>
            <div style={{ fontSize: 12, opacity: 0.74, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {lastAlert || t.proctoring.normalMsg}
            </div>
            {micLive && (
              <div className="mic-meter-track mini" title="Local microphone level">
                <div className="mic-meter-fill" style={{ width: `${Math.max(4, micLevel)}%` }} />
              </div>
            )}
          </div>
        </div>
      </div>

      {warningCount > 0 && warningCount < 3 && (
        <div
          className={`proctor-info-box ${warningCount === 2 ? 'warning' : ''}`}
          role="alert"
          style={{
            padding: '10px 14px',
            fontSize: 12.5,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            borderColor: warningCount === 2 ? 'rgba(244, 63, 94, 0.42)' : undefined,
          }}
        >
          <AlertTriangle size={15} color={warningCount === 2 ? '#e11d48' : '#d97706'} style={{ flexShrink: 0 }} />
          <span>{warningCount === 2 ? t.proctoring.strongWarningBanner : t.proctoring.warningBanner}</span>
        </div>
      )}
    </div>
  )
}
