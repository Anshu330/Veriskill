import React from 'react'

// Deterministic QR-code-style SVG matrix generated from credential reference string.
// Clearly labeled in UI as a demo visual verification element (not cryptographic).
export default function QRBadge({ value = 'MOCK-CRED-DEMO', size = 112 }) {
  const cells = 15
  let seed = 0
  for (let i = 0; i < value.length; i++) {
    seed = (seed * 31 + value.charCodeAt(i)) % 999983
  }

  const isFinder = (r, c) => {
    const inTL = r < 4 && c < 4
    const inTR = r < 4 && c >= cells - 4
    const inBL = r >= cells - 4 && c < 4
    return inTL || inTR || inBL
  }

  const finderFilled = (r, c) => {
    const lr = r >= cells - 4 ? r - (cells - 4) : r
    const lc = c >= cells - 4 ? c - (cells - 4) : c
    return lr === 0 || lr === 3 || lc === 0 || lc === 3 || (lr >= 1 && lr <= 2 && lc >= 1 && lc <= 2 && lr === lc)
  }

  const rects = []
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      let fill = false
      if (isFinder(r, c)) {
        fill = finderFilled(r, c)
      } else {
        const hash = Math.sin(seed + r * 19.3 + c * 37.7) * 43758.5453
        fill = hash - Math.floor(hash) > 0.48
      }
      if (fill) {
        rects.push(<rect key={`${r}-${c}`} x={c} y={r} width="0.88" height="0.88" rx="0.16" />)
      }
    }
  }

  return (
    <div
      style={{
        width: size,
        height: size,
        padding: 8,
        borderRadius: 12,
        background: '#f8fafc',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: '1px solid rgba(167, 139, 250, 0.35)',
        flexShrink: 0,
      }}
      aria-label={`Demo QR verification visual for ${value}`}
    >
      <svg viewBox={`0 0 ${cells} ${cells}`} width="100%" height="100%" fill="#0f172a">
        {rects}
      </svg>
    </div>
  )
}
