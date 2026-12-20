// Local Browser AI Proctoring Engine
// Uses @mediapipe/tasks-vision (FaceLandmarker + PoseLandmarker) locally via WASM/WebGL.
// Never uploads webcam frames to any server. Falls back transparently to local Canvas frame analysis if offline.

export const DEFAULT_PROCTORING_CONFIG = {
  samplingIntervalMs: 360,
  faceMissingConsecutive: 6, // ~2.2s continuous absence
  multiFaceConsecutive: 3, // ~1.1s consecutive frames with >1 person
  lookAwayYawLimit: 0.28, // horizontal ratio threshold from center
  lookAwayPitchLimit: 0.24, // vertical ratio threshold
  lookAwayConsecutive: 7, // ~2.5s sustained gaze away
  headMoveDeltaThreshold: 0.085,
  headMoveWindowSize: 10,
  headMoveRepeatThreshold: 5,
  postureShiftThreshold: 0.14,
  postureConsecutive: 5, // ~1.8s sustained major torso displacement
  eventCooldownMs: 6500, // avoid duplicate rapid penalties for the same episode
  criticalWarningLimit: 3, // 1-2 => Warning, >=3 => Critical (auto-submit)
}

const env = import.meta.env || {}
const WASM_PATH = env.VITE_PROCTORING_WASM_PATH || '/mediapipe/wasm'
const FACE_MODEL_URL =
  env.VITE_FACE_LANDMARKER_MODEL ||
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'
const POSE_MODEL_URL =
  env.VITE_POSE_LANDMARKER_MODEL ||
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'

export function stopMediaStream(stream) {
  if (!stream) return
  try {
    stream.getTracks().forEach((track) => track.stop())
  } catch {
    // ignore cleanup errors
  }
}

export async function createProctoringEngine() {
  let faceLandmarker = null
  let poseLandmarker = null
  let engineMode = 'canvas-fallback'
  let initDetail = 'Local canvas presence analyzer active'

  try {
    const visionModule = await import('@mediapipe/tasks-vision')
    const { FilesetResolver, FaceLandmarker, PoseLandmarker } = visionModule

    const vision = await FilesetResolver.forVisionTasks(WASM_PATH)

    faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: FACE_MODEL_URL,
      },
      runningMode: 'VIDEO',
      numFaces: 3,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: false,
    })

    // PoseLandmarker is optional enhancement; if it fails while FaceLandmarker succeeded, keep FaceLandmarker
    try {
      poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: POSE_MODEL_URL,
        },
        runningMode: 'VIDEO',
        numPoses: 2,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      })
    } catch {
      poseLandmarker = null
    }

    engineMode = 'mediapipe'
    initDetail = poseLandmarker
      ? 'MediaPipe Face + Pose Landmarker (Local WASM)'
      : 'MediaPipe Face Landmarker (Local WASM)'
  } catch {
    engineMode = 'canvas-fallback'
    initDetail = 'Local Canvas Presence Fallback (MediaPipe models offline/unreachable)'
  }

  // Offscreen canvas for fallback frame luminance & motion analysis
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 48
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  let prevFrameData = null
  let baselineShoulder = null
  let prevNosePos = null

  const analyzeFrame = (videoEl, timestampMs) => {
    if (!videoEl || videoEl.readyState < 2 || !videoEl.videoWidth) {
      return { ready: false, engineMode }
    }

    if (engineMode === 'mediapipe' && faceLandmarker) {
      try {
        const faceRes = faceLandmarker.detectForVideo(videoEl, timestampMs)
        const faces = faceRes?.faceLandmarks || []
        const faceCount = faces.length
        const faceVisible = faceCount >= 1

        let lookingAway = false
        let headDelta = 0
        let nosePos = null

        if (faceCount >= 1) {
          const lm = faces[0]
          // Key facial landmarks: nose tip (1), left eye outer (33), right eye outer (263), forehead (10), chin (152)
          const nose = lm[1]
          const leftEye = lm[33]
          const rightEye = lm[263]
          const forehead = lm[10]
          const chin = lm[152]

          if (nose && leftEye && rightEye && forehead && chin) {
            nosePos = { x: nose.x, y: nose.y }
            const eyeMidX = (leftEye.x + rightEye.x) / 2
            const eyeSpan = Math.max(0.02, Math.abs(rightEye.x - leftEye.x))
            const yawRatio = Math.abs(nose.x - eyeMidX) / eyeSpan

            const faceMidY = (forehead.y + chin.y) / 2
            const faceHeight = Math.max(0.04, Math.abs(chin.y - forehead.y))
            const pitchRatio = Math.abs(nose.y - faceMidY) / faceHeight

            if (
              yawRatio > DEFAULT_PROCTORING_CONFIG.lookAwayYawLimit ||
              pitchRatio > DEFAULT_PROCTORING_CONFIG.lookAwayPitchLimit
            ) {
              lookingAway = true
            }

            if (prevNosePos) {
              headDelta = Math.hypot(nose.x - prevNosePos.x, nose.y - prevNosePos.y)
            }
            prevNosePos = nosePos
          }
        } else {
          prevNosePos = null
        }

        let majorBodyMovement = false
        let additionalPerson = faceCount > 1

        if (poseLandmarker) {
          const poseRes = poseLandmarker.detectForVideo(videoEl, timestampMs)
          const poses = poseRes?.landmarks || []
          if (poses.length > 1) {
            additionalPerson = true
          }
          if (poses.length >= 1) {
            const p = poses[0]
            const leftSh = p[11]
            const rightSh = p[12]
            if (leftSh && rightSh) {
              const mid = { x: (leftSh.x + rightSh.x) / 2, y: (leftSh.y + rightSh.y) / 2 }
              if (!baselineShoulder) {
                baselineShoulder = mid
              } else {
                const shift = Math.hypot(mid.x - baselineShoulder.x, mid.y - baselineShoulder.y)
                if (shift > DEFAULT_PROCTORING_CONFIG.postureShiftThreshold) {
                  majorBodyMovement = true
                }
              }
            }
          }
        }

        return {
          ready: true,
          engineMode,
          faceCount,
          faceVisible,
          multipleFaces: faceCount > 1,
          lookingAway,
          headDelta,
          majorBodyMovement,
          additionalPerson,
        }
      } catch {
        // If transient MediaPipe timestamp glitch occurs, return neutral frame without false alert
        return { ready: true, engineMode, faceCount: 1, faceVisible: true, multipleFaces: false, lookingAway: false, headDelta: 0, majorBodyMovement: false, additionalPerson: false }
      }
    }

    // Local Canvas Fallback Vision (checks brightness, contrast/face presence, and sudden extreme scene motion)
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height)
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    let sumLuma = 0
    let sumSq = 0
    let diffSum = 0
    const pxCount = canvas.width * canvas.height

    for (let i = 0; i < img.length; i += 4) {
      const luma = 0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2]
      sumLuma += luma
      sumSq += luma * luma
      if (prevFrameData) {
        diffSum += Math.abs(luma - prevFrameData[i / 4])
      }
    }

    const currentLumaArr = new Float32Array(pxCount)
    for (let i = 0; i < img.length; i += 4) {
      currentLumaArr[i / 4] = 0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2]
    }
    const avgMotion = prevFrameData ? diffSum / pxCount : 0
    prevFrameData = currentLumaArr

    const mean = sumLuma / pxCount
    const variance = Math.max(0, sumSq / pxCount - mean * mean)
    const sceneVisible = mean > 16 && variance > 30
    const bigShift = avgMotion > 24

    return {
      ready: true,
      engineMode,
      faceCount: sceneVisible ? 1 : 0,
      faceVisible: sceneVisible,
      multipleFaces: false,
      lookingAway: false,
      headDelta: bigShift ? 0.1 : 0,
      majorBodyMovement: bigShift,
      additionalPerson: false,
    }
  }

  const calibrateBaseline = () => {
    baselineShoulder = null
  }

  const dispose = () => {
    try {
      faceLandmarker?.close?.()
      poseLandmarker?.close?.()
    } catch {
      // ignore
    }
  }

  return {
    engineMode,
    initDetail,
    analyzeFrame,
    calibrateBaseline,
    dispose,
  }
}

export class ProctoringSessionTracker {
  constructor(config = DEFAULT_PROCTORING_CONFIG) {
    this.config = config
    this.missingFrames = 0
    this.multiFaceFrames = 0
    this.lookAwayFrames = 0
    this.postureFrames = 0
    this.headMoveHistory = []
    this.lastEventTimeByType = {}
    this.warningPoints = 0
    this.events = []
    this.level = 'Normal' // 'Normal' | 'Warning' | 'Critical'
  }

  recordSample(sample, now = Date.now()) {
    if (!sample || !sample.ready) {
      return { level: this.level, warningPoints: this.warningPoints, events: this.events, newEvent: null }
    }

    // 1. Face visibility
    if (!sample.faceVisible) {
      this.missingFrames += 1
    } else {
      this.missingFrames = 0
    }

    // 2. Multiple faces / extra person
    if (sample.multipleFaces || sample.additionalPerson) {
      this.multiFaceFrames += 1
    } else {
      this.multiFaceFrames = 0
    }

    // 3. Prolonged looking away (brief glances reset cleanly)
    if (sample.lookingAway && sample.faceVisible) {
      this.lookAwayFrames += 1
    } else {
      this.lookAwayFrames = 0
    }

    // 4. Repeated suspicious head movements (rolling window prevents single-nod false alarms)
    const isSharpHeadMove = sample.headDelta > this.config.headMoveDeltaThreshold
    this.headMoveHistory.push(isSharpHeadMove ? 1 : 0)
    if (this.headMoveHistory.length > this.config.headMoveWindowSize) {
      this.headMoveHistory.shift()
    }
    const sharpMoveCount = this.headMoveHistory.reduce((a, b) => a + b, 0)

    // 5. Major sustained body / posture shift
    if (sample.majorBodyMovement) {
      this.postureFrames += 1
    } else {
      this.postureFrames = 0
    }

    let triggered = null

    if (this.multiFaceFrames >= this.config.multiFaceConsecutive) {
      triggered = {
        type: 'multiple_faces',
        weight: 2,
        message: 'Multiple faces or another person detected in camera frame.',
      }
      this.multiFaceFrames = 0
    } else if (this.missingFrames >= this.config.faceMissingConsecutive) {
      triggered = {
        type: 'face_missing',
        weight: 1,
        message: 'Face not visible in camera frame for an extended duration.',
      }
      this.missingFrames = 0
    } else if (this.lookAwayFrames >= this.config.lookAwayConsecutive) {
      triggered = {
        type: 'looking_away',
        weight: 1,
        message: 'Prolonged looking away from screen detected.',
      }
      this.lookAwayFrames = 0
    } else if (sharpMoveCount >= this.config.headMoveRepeatThreshold) {
      triggered = {
        type: 'head_movement',
        weight: 1,
        message: 'Repeated rapid head movements detected.',
      }
      this.headMoveHistory = []
    } else if (this.postureFrames >= this.config.postureConsecutive) {
      triggered = {
        type: 'body_movement',
        weight: 1,
        message: 'Major sustained body or posture displacement detected.',
      }
      this.postureFrames = 0
    }

    let newEvent = null
    if (triggered) {
      const lastAt = this.lastEventTimeByType[triggered.type] || 0
      if (now - lastAt >= this.config.eventCooldownMs) {
        this.lastEventTimeByType[triggered.type] = now
        this.warningPoints += triggered.weight
        if (this.warningPoints >= this.config.criticalWarningLimit) {
          this.level = 'Critical'
        } else if (this.warningPoints >= 1) {
          this.level = 'Warning'
        }
        newEvent = {
          id: `proc-${now}-${Math.random().toString(36).slice(2, 6)}`,
          type: triggered.type,
          severity: this.level,
          message: triggered.message,
          timestamp: new Date(now).toISOString(),
        }
        this.events = [...this.events, newEvent]
      }
    }

    return {
      level: this.level,
      warningPoints: this.warningPoints,
      events: this.events,
      newEvent,
    }
  }
}
