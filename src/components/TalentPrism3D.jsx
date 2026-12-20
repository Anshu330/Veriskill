import React, { useState, useRef } from 'react'

/**
 * Interactive 3D-inspired crystalline sculpture representing verified talent & intelligence.
 * Uses pure GPU-composited CSS 3D transforms + layered light gradients for 60fps performance
 * without heavy WebGL bundles, and reacts smoothly to pointer parallax.
 */
export default function TalentPrism3D({ compact = false }) {
  const containerRef = useRef(null)
  const [tilt, setTilt] = useState({ x: -8, y: 12 })

  const handlePointerMove = (e) => {
    if (!containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    const nx = (e.clientX - rect.left) / rect.width - 0.5
    const ny = (e.clientY - rect.top) / rect.height - 0.5
    setTilt({
      x: -ny * 22,
      y: nx * 26,
    })
  }

  const handlePointerLeave = () => {
    setTilt({ x: -8, y: 12 })
  }

  return (
    <div
      ref={containerRef}
      className={`prism-stage ${compact ? 'compact' : ''}`}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      aria-hidden="true"
    >
      {/* Ambient multi-stop studio glow behind sculpture */}
      <div className="prism-aura-cobalt" />
      <div className="prism-aura-violet" />
      <div className="prism-aura-rose" />

      {/* 3D Floating Assembly */}
      <div
        className="prism-rig"
        style={{
          transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
        }}
      >
        {/* Outer Gyroscopic Verification Ring */}
        <div className="prism-ring ring-outer" />
        {/* Tilted Orbital Ring */}
        <div className="prism-ring ring-mid" />
        {/* Inner Precision Ring */}
        <div className="prism-ring ring-inner" />

        {/* Central Sculpted 3D Core Sphere */}
        <div className="prism-core">
          <div className="prism-core-sheen" />
          <div className="prism-core-grid" />
        </div>

        {/* Floating Geometric Facet Plates */}
        <div className="prism-facet facet-1">
          <span className="facet-dot" />
        </div>
        <div className="prism-facet facet-2">
          <span className="facet-dot rose" />
        </div>
        <div className="prism-facet facet-3">
          <span className="facet-dot mint" />
        </div>
      </div>
    </div>
  )
}
