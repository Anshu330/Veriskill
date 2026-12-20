// Local Browser Microphone AI Proctoring Engine
// Uses Web Audio API (AudioWorkletNode when supported + AnalyserNode fallback) for 100% local VAD & speech-band analysis.
// Never records, stores, or uploads raw microphone audio to any server.

export const DEFAULT_AUDIO_PROCTORING_CONFIG = {
  samplingIntervalMs: 200, // 5 Hz evaluation cadence
  sampleRateFallback: 48000,
  speechLowHz: 300, // Human speech fundamental/formant band lower bound (filters AC/fan hum)
  speechHighHz: 3400, // Human speech upper bound (filters high-freq hiss/clicks)
  minRmsFloor: 0.012, // Minimum absolute RMS to ignore silent mic self-noise
  snrThreshold: 2.3, // Speech RMS must exceed adaptive noise floor * 2.3
  minSpeechBandRatio: 0.50, // At least 50% of spectral energy must lie in 300-3400 Hz
  maxSpectralFlatness: 0.68, // Reject broadband white/pink transients (keyboard taps, mouse clicks, cough bursts)
  minSpeechDurationMs: 1600, // ~8 consecutive 200ms frames -> ignores single cough, sneeze, click, key tap
  multiVoiceDurationMs: 2200, // Sustained multi-pattern vocal activity
  whisperWindowSize: 18, // 3.6s rolling window for repeated whispering bursts
  whisperBurstThreshold: 7, // >= 7 speech-band frames inside window
  minConfidence: 0.62, // Minimum confidence (0..1) required to raise a warning
  eventCooldownMs: 8000, // Cooldown between warnings for the same episode
  maxWarnings: 3, // Maximum 3 warnings -> 3rd triggers automatic submission
}

const WORKLET_PROCESSOR_CODE = `
class VeriSkillVadProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._sumSq = 0;
    this._zc = 0;
    this._prev = 0;
    this._count = 0;
    this._reportSamples = 2048;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const ch = input[0];
    for (let i = 0; i < ch.length; i++) {
      const s = ch[i];
      this._sumSq += s * s;
      if ((s >= 0 && this._prev < 0) || (s < 0 && this._prev >= 0)) {
        this._zc += 1;
      }
      this._prev = s;
      this._count += 1;
    }
    if (this._count >= this._reportSamples) {
      const rms = Math.sqrt(this._sumSq / this._count);
      const zcr = this._zc / this._count;
      this.port.postMessage({ rms, zcr });
      this._sumSq = 0;
      this._zc = 0;
      this._count = 0;
    }
    return true;
  }
}
registerProcessor('veriskill-vad-processor', VeriSkillVadProcessor);
`

/**
 * Pure spectral & time-domain frame feature extractor (testable in Node & Browser).
 */
export function computeAudioFrameMetrics({
  timeDomainFloat,
  frequencyBins,
  sampleRate = 48000,
  fftSize = 2048,
  config = DEFAULT_AUDIO_PROCTORING_CONFIG,
}) {
  const n = timeDomainFloat?.length || 0
  if (n === 0) {
    return { ready: false, rms: 0, zcr: 0, speechBandRatio: 0, spectralFlatness: 1, levelPercent: 0 }
  }

  let sumSq = 0
  let zeroCrossings = 0
  for (let i = 0; i < n; i++) {
    const s = timeDomainFloat[i]
    sumSq += s * s
    if (i > 0 && ((s >= 0 && timeDomainFloat[i - 1] < 0) || (s < 0 && timeDomainFloat[i - 1] >= 0))) {
      zeroCrossings += 1
    }
  }
  const rms = Math.sqrt(sumSq / n)
  const zcr = zeroCrossings / n

  // Frequency-domain speech-band energy ratio (300-3400 Hz) & spectral flatness
  let speechEnergy = 0
  let totalEnergy = 0
  let logSum = 0
  let binCount = 0

  if (frequencyBins && frequencyBins.length > 0) {
    const hzPerBin = sampleRate / fftSize
    const lowBin = Math.max(1, Math.floor(config.speechLowHz / hzPerBin))
    const highBin = Math.min(frequencyBins.length - 1, Math.ceil(config.speechHighHz / hzPerBin))

    for (let b = 1; b < frequencyBins.length; b++) {
      // ByteFrequencyData is 0..255; convert to linear power approximation
      const mag = frequencyBins[b] / 255
      const power = mag * mag + 1e-9
      totalEnergy += power
      if (b >= lowBin && b <= highBin) {
        speechEnergy += power
        logSum += Math.log(power)
        binCount += 1
      }
    }
  }

  const speechBandRatio = totalEnergy > 0 ? speechEnergy / totalEnergy : 0
  let spectralFlatness = 1
  if (binCount > 0 && speechEnergy > 0) {
    const geomMean = Math.exp(logSum / binCount)
    const arithMean = speechEnergy / binCount
    spectralFlatness = Math.min(1, geomMean / Math.max(1e-9, arithMean))
  }

  const levelPercent = Math.min(100, Math.round(rms * 420))

  return {
    ready: true,
    rms,
    zcr,
    speechBandRatio,
    spectralFlatness,
    levelPercent,
  }
}

/**
 * Stateful anti-false-positive Voice Activity & Suspicious Speech Tracker.
 * Caps warnings strictly at config.maxWarnings (3).
 */
export class AudioProctoringTracker {
  constructor(config = DEFAULT_AUDIO_PROCTORING_CONFIG) {
    this.config = config
    this.noiseFloorRms = config.minRmsFloor
    this.sustainedSpeechMs = 0
    this.lastTimestamp = null
    this.speechWindow = []
    this.lastEventTime = 0
    this.warningCount = 0
    this.events = []
    this.terminated = false
  }

  reset() {
    this.noiseFloorRms = this.config.minRmsFloor
    this.sustainedSpeechMs = 0
    this.lastTimestamp = null
    this.speechWindow = []
    this.lastEventTime = 0
    this.warningCount = 0
    this.events = []
    this.terminated = false
  }

  recordFrame(metrics, now = Date.now()) {
    if (!metrics || !metrics.ready || this.terminated) {
      return {
        warningCount: this.warningCount,
        maxWarnings: this.config.maxWarnings,
        level: this.warningCount >= this.config.maxWarnings ? 'Critical' : this.warningCount > 0 ? 'Warning' : 'Normal',
        isSpeechLike: false,
        noiseFloorRms: this.noiseFloorRms,
        newEvent: null,
        events: this.events,
      }
    }

    const dt = this.lastTimestamp !== null ? Math.max(50, Math.min(1000, now - this.lastTimestamp)) : this.config.samplingIntervalMs
    this.lastTimestamp = now

    // Adaptive stationary noise floor (absorbs fan, AC, steady traffic hum)
    if (metrics.rms < this.noiseFloorRms * 1.6 || metrics.speechBandRatio < 0.35) {
      this.noiseFloorRms = this.noiseFloorRms * 0.92 + Math.max(this.config.minRmsFloor, metrics.rms) * 0.08
    }

    const effectiveFloor = Math.max(this.config.minRmsFloor, this.noiseFloorRms)
    const snr = metrics.rms / effectiveFloor

    // Speech-like frame criteria:
    // 1. Loud enough above adaptive background floor
    // 2. Majority energy in 300-3400 Hz speech band (rejects low AC hum & high clicks)
    // 3. Harmonic/tonal structure (rejects broadband keyboard taps, mouse clicks, bursts)
    // 4. Plausible speech zero-crossing rate
    const isSpeechLike =
      snr >= this.config.snrThreshold &&
      metrics.speechBandRatio >= this.config.minSpeechBandRatio &&
      metrics.spectralFlatness <= this.config.maxSpectralFlatness &&
      metrics.zcr >= 0.015 &&
      metrics.zcr <= 0.32

    if (isSpeechLike) {
      this.sustainedSpeechMs += dt
    } else {
      // Decay rather than instant drop so brief natural pauses in speech still accumulate,
      // while isolated single clicks/coughs decay rapidly to zero.
      this.sustainedSpeechMs = Math.max(0, this.sustainedSpeechMs - dt * 1.5)
    }

    this.speechWindow.push(isSpeechLike ? 1 : 0)
    if (this.speechWindow.length > this.config.whisperWindowSize) {
      this.speechWindow.shift()
    }
    const recentSpeechFrames = this.speechWindow.reduce((a, b) => a + b, 0)

    let candidate = null
    if (this.sustainedSpeechMs >= this.config.multiVoiceDurationMs) {
      candidate = {
        type: 'background_conversation',
        reason: 'Sustained background speech or conversation detected near the microphone.',
      }
    } else if (this.sustainedSpeechMs >= this.config.minSpeechDurationMs) {
      candidate = {
        type: 'background_speech',
        reason: 'Potentially suspicious spoken audio detected during the assessment.',
      }
    } else if (recentSpeechFrames >= this.config.whisperBurstThreshold && snr >= this.config.snrThreshold) {
      candidate = {
        type: 'repeated_whispering',
        reason: 'Repeated speech-like or whispering bursts detected in background audio.',
      }
    }

    let newEvent = null
    if (candidate && now - this.lastEventTime >= this.config.eventCooldownMs) {
      const durationFactor = Math.min(1, this.sustainedSpeechMs / this.config.multiVoiceDurationMs)
      const snrFactor = Math.min(1, (snr - 1) / 3.5)
      const bandFactor = Math.min(1, metrics.speechBandRatio / 0.8)
      const confidence = Number((0.45 * bandFactor + 0.35 * snrFactor + 0.2 * durationFactor).toFixed(2))

      if (confidence >= this.config.minConfidence && this.warningCount < this.config.maxWarnings) {
        this.lastEventTime = now
        this.sustainedSpeechMs = 0
        this.speechWindow = []
        this.warningCount = Math.min(this.config.maxWarnings, this.warningCount + 1)

        const severity = this.warningCount >= this.config.maxWarnings ? 'Critical' : 'Warning'
        if (this.warningCount >= this.config.maxWarnings) {
          this.terminated = true
        }

        newEvent = {
          id: `aud-${now}-${Math.random().toString(36).slice(2, 6)}`,
          source: 'microphone',
          type: candidate.type,
          severity,
          warningCount: this.warningCount,
          confidence,
          message: candidate.reason,
          timestamp: new Date(now).toISOString(),
          metadata: {
            confidence,
            snr: Number(snr.toFixed(2)),
            speechBandRatio: Number(metrics.speechBandRatio.toFixed(2)),
          },
        }
        this.events = [...this.events, newEvent]
      }
    }

    const level =
      this.warningCount >= this.config.maxWarnings
        ? 'Critical'
        : this.warningCount > 0
        ? 'Warning'
        : 'Normal'

    return {
      warningCount: this.warningCount,
      maxWarnings: this.config.maxWarnings,
      level,
      isSpeechLike,
      noiseFloorRms: this.noiseFloorRms,
      newEvent,
      events: this.events,
    }
  }
}

/**
 * Create a live Web Audio API microphone analyzer (AudioWorklet + AnalyserNode).
 */
export async function createAudioProctoringEngine(stream, config = DEFAULT_AUDIO_PROCTORING_CONFIG) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext
  if (!AudioCtx) {
    throw new Error('Web Audio API is not supported in this browser.')
  }

  const audioCtx = new AudioCtx()
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume().catch(() => {})
  }

  const sourceNode = audioCtx.createMediaStreamSource(stream)
  const analyser = audioCtx.createAnalyser()
  analyser.fftSize = 2048
  analyser.smoothingTimeConstant = 0.25
  sourceNode.connect(analyser)

  const timeBuffer = new Float32Array(analyser.fftSize)
  const freqBuffer = new Uint8Array(analyser.frequencyBinCount)

  let workletNode = null
  let latestWorklet = null
  let engineMode = 'analyser-vad'
  let initDetail = 'Web Audio Analyser VAD (Local)'

  // Try AudioWorkletNode for dedicated off-main-thread RMS/ZCR metering
  if (audioCtx.audioWorklet && typeof Blob !== 'undefined') {
    try {
      const blob = new Blob([WORKLET_PROCESSOR_CODE], { type: 'application/javascript' })
      const workletUrl = URL.createObjectURL(blob)
      await audioCtx.audioWorklet.addModule(workletUrl)
      URL.revokeObjectURL(workletUrl)
      workletNode = new AudioWorkletNode(audioCtx, 'veriskill-vad-processor')
      workletNode.port.onmessage = (e) => {
        latestWorklet = e.data
      }
      sourceNode.connect(workletNode)
      engineMode = 'audioworklet-vad'
      initDetail = 'Web Audio AudioWorklet + Spectral VAD (Local)'
    } catch {
      workletNode = null
    }
  }

  const analyzeAudio = () => {
    const track = stream?.getAudioTracks?.()[0]
    if (!track || track.readyState !== 'live' || !track.enabled) {
      return { ready: false, levelPercent: 0, engineMode }
    }

    analyser.getFloatTimeDomainData(timeBuffer)
    analyser.getByteFrequencyData(freqBuffer)

    const metrics = computeAudioFrameMetrics({
      timeDomainFloat: timeBuffer,
      frequencyBins: freqBuffer,
      sampleRate: audioCtx.sampleRate || config.sampleRateFallback,
      fftSize: analyser.fftSize,
      config,
    })

    if (latestWorklet && typeof latestWorklet.rms === 'number') {
      metrics.rms = Math.max(metrics.rms, latestWorklet.rms)
      metrics.zcr = latestWorklet.zcr
      metrics.levelPercent = Math.min(100, Math.round(metrics.rms * 420))
    }

    return {
      ...metrics,
      engineMode,
    }
  }

  const dispose = () => {
    try {
      workletNode?.disconnect?.()
      sourceNode?.disconnect?.()
      analyser?.disconnect?.()
      if (audioCtx.state !== 'closed') {
        audioCtx.close().catch(() => {})
      }
    } catch {
      // ignore cleanup errors
    }
  }

  return {
    engineMode,
    initDetail,
    analyzeAudio,
    dispose,
  }
}
