import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, ChevronDown, ExternalLink, RotateCcw } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { ROADMAP_LOCALE } from '../data/translations'
import ProgressRing from '../components/ProgressRing'

export default function LearningRoadmap() {
  const { t, state, latestRoadmapTopics, toggleModuleComplete, round1Passed } = useApp()
  const navigate = useNavigate()
  const isLight = state.theme === 'light'

  const sortedModules = [...latestRoadmapTopics].sort((a, b) => a.week - b.week)
  const [expandedKey, setExpandedKey] = useState(sortedModules[0]?.moduleKey || null)

  const totalModules = sortedModules.length
  const completedCount = sortedModules.filter((m) => !!state.completedModules[m.moduleKey]).length
  const progressPct = totalModules > 0 ? Math.round((completedCount / totalModules) * 100) : 0
  const weakCount = sortedModules.filter((m) => m.isWeak).length

  const locMap = ROADMAP_LOCALE[state.language] || {}

  return (
    <div className="page-container narrow">
      <div className="stack-xl">
        {/* Clean Editorial Header */}
        <section className="row-between roadmap-header-band" style={{ gap: 28 }}>
          <div style={{ flex: 1, minWidth: 250 }}>
            <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: isLight ? '#2e43d8' : '#93c5fd', marginBottom: 10 }}>
              {t.roadmap.eyebrow}
            </div>
            <h1 style={{ fontSize: 'clamp(30px, 4vw, 42px)', lineHeight: 1.08 }}>
              {t.roadmap.title}
            </h1>
            <p className="roadmap-muted" style={{ marginTop: 10, fontSize: 15 }}>
              {weakCount > 0
                ? `${weakCount} ${t.roadmap.priorityNote}`
                : `${completedCount} / ${totalModules} ${t.roadmap.doneLabel}`}
            </p>
            <div className="row-wrap" style={{ marginTop: 22 }}>
              <button
                type="button"
                className={`btn ${isLight ? 'btn-primary' : 'btn-hero'}`}
                style={{ padding: '12px 24px' }}
                onClick={() => navigate('/assessments')}
              >
                <RotateCcw size={15} />
                <span>{round1Passed ? t.roadmap.attemptR2Btn : t.roadmap.retakeBtn}</span>
              </button>
            </div>
          </div>

          <ProgressRing
            value={progressPct}
            size={110}
            strokeWidth={7}
            color={progressPct === 100 ? 'url(#ringGradSuccess)' : 'url(#ringGradViolet)'}
            trackColor={isLight ? 'rgba(16,19,34,0.1)' : 'rgba(255,255,255,0.12)'}
            sublabel={t.roadmap.doneLabel}
          />
        </section>

        {/* Simple Vertical Learning Journey */}
        <section className="timeline-spine">
          {sortedModules.map((mod, idx) => {
            const isDone = !!state.completedModules[mod.moduleKey]
            const isOpen = expandedKey === mod.moduleKey
            const loc = locMap[mod.topic]
            const titleText = loc?.title || mod.title
            const descText = loc?.description || mod.description

            return (
              <article key={mod.moduleKey} className="timeline-item">
                <button
                  type="button"
                  className={`timeline-node-btn ${isDone ? 'done' : mod.isWeak ? 'weak' : ''}`}
                  onClick={() => toggleModuleComplete(mod.moduleKey)}
                  aria-label={`Mark ${titleText} as ${isDone ? 'incomplete' : 'complete'}`}
                >
                  {isDone ? (
                    <Check size={16} strokeWidth={2.6} />
                  ) : (
                    <span className="mono" style={{ fontSize: 12, fontWeight: 700 }}>{idx + 1}</span>
                  )}
                </button>

                <div className="timeline-content">
                  <div
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, cursor: 'pointer' }}
                    onClick={() => setExpandedKey(isOpen ? null : mod.moduleKey)}
                  >
                    <div>
                      <div style={{ fontSize: 12, color: mod.isWeak && !isDone ? '#e11d48' : isLight ? '#2e43d8' : 'var(--lavender-soft)', fontWeight: 600 }}>
                        {t.roadmap.weekLabel} {mod.week} · {mod.topic} · {mod.duration}
                        {mod.score !== null && mod.score !== undefined ? ` · ${mod.score}%` : ''}
                      </div>
                      <h2
                        style={{
                          fontSize: 20,
                          marginTop: 4,
                          textDecoration: isDone ? 'line-through' : 'none',
                          opacity: isDone ? 0.55 : 1,
                        }}
                      >
                        {titleText}
                      </h2>
                    </div>

                    <ChevronDown size={18} className={`chevron-rot ${isOpen ? 'open' : ''}`} style={{ opacity: 0.65, flexShrink: 0 }} />
                  </div>

                  <div className={`accordion-body ${isOpen ? 'open' : ''}`}>
                    <div className="accordion-inner">
                      <div style={{ paddingTop: 14 }}>
                        <p className="roadmap-muted" style={{ fontSize: 14, marginBottom: 16, lineHeight: 1.6 }}>
                          {descText}
                        </p>

                        <div className="grid-2" style={{ gap: 20 }}>
                          <div>
                            <div className="roadmap-subtle" style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 8 }}>
                              {t.roadmap.resourcesLabel}
                            </div>
                            <div className="stack-sm">
                              {mod.resources.map((res) => (
                                <a
                                  key={res.label}
                                  href={res.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5, color: isLight ? '#2e43d8' : '#93c5fd' }}
                                >
                                  <span>{res.label}</span>
                                  <ExternalLink size={12} />
                                </a>
                              ))}
                            </div>
                          </div>

                          <div>
                            <div className="roadmap-subtle" style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 8 }}>
                              {t.roadmap.drillsLabel}
                            </div>
                            <ul className="roadmap-muted" style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, display: 'flex', flexDirection: 'column', gap: 5 }}>
                              {mod.exercises.map((ex) => (
                                <li key={ex}>{ex}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            )
          })}
        </section>
      </div>
    </div>
  )
}
