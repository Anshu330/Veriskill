import React, { useEffect, useState } from 'react'

export default function ProgressRing({
  value = 0,
  size = 92,
  strokeWidth = 7,
  color = 'url(#ringGradViolet)',
  trackColor = 'rgba(148, 163, 184, 0.14)',
  label,
  sublabel,
  showPercent = true,
}) {
  const clamped = Math.max(0, Math.min(100, value))
  const [animatedVal, setAnimatedVal] = useState(0)

  useEffect(() => {
    const id = requestAnimationFrame(() => setAnimatedVal(clamped))
    return () => cancelAnimationFrame(id)
  }, [clamped])

  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (animatedVal / 100) * circumference

  return (
    <div className="progress-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="progress-ring-svg">
        <defs>
          <linearGradient id="ringGradViolet" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#7c3aed" />
            <stop offset="100%" stopColor="#c084fc" />
          </linearGradient>
          <linearGradient id="ringGradSuccess" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#059669" />
            <stop offset="100%" stopColor="#34d399" />
          </linearGradient>
          <linearGradient id="ringGradDanger" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#e11d48" />
            <stop offset="100%" stopColor="#fb7185" />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="progress-ring-fill"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="progress-ring-center">
        <span className="progress-ring-value" style={{ fontSize: size >= 110 ? 26 : size >= 84 ? 20 : 14 }}>
          {label !== undefined ? label : showPercent ? `${Math.round(clamped)}%` : clamped}
        </span>
        {sublabel && <span className="progress-ring-sub">{sublabel}</span>}
      </div>
    </div>
  )
}
