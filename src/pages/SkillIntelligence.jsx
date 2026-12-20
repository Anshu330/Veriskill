import React, { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  AreaChart,
  Area,
  ReferenceLine,
} from 'recharts'
import { Sparkles, ArrowRight, BookOpen, ShieldCheck, CheckCircle2 } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { DOMAINS, ROUND_1_META, getDomainById } from '../data/domains'

export default function SkillIntelligence() {
  const { t, state, bestRound1, latestRound1, round1Passed, verifiedDomains } = useApp()
  const navigate = useNavigate()
  const [rightView, setRightView] = useState('breakdown')
  const isLight = state.theme === 'light'

  const tooltipStyle = {
    backgroundColor: isLight ? '#ffffff' : '#161133',
    border: isLight ? '1px solid rgba(16, 19, 34, 0.14)' : '1px solid rgba(196, 181, 253, 0.28)',
    borderRadius: 12,
    color: isLight ? '#101322' : '#f8fafc',
    fontSize: 12,
  }

  const activeR1 = bestRound1 || latestRound1

  const radarData = useMemo(() => {
    if (activeR1) {
      return activeR1.topicBreakdown.map((tb) => ({
        subject: tb.topic.replace(' Fundamentals', '').replace(' Thinking', '').replace(' Aptitude', ''),
        score: tb.percentage,
        benchmark: state.passThreshold,
      }))
    }
    return ROUND_1_META.categories.map((cat) => ({
      subject: cat.replace(' Fundamentals', '').replace(' Thinking', '').replace(' Aptitude', ''),
      score: 0,
      benchmark: state.passThreshold,
    }))
  }, [activeR1, state.passThreshold])

  const aiInsight = useMemo(() => {
    if (!activeR1) {
      return {
        headline: 'Your skill signature awaits.',
        message: t.overview.noteNotStarted,
        cta: { label: t.assessments.startR1, path: '/assessments', icon: ArrowRight },
      }
    }
    const sorted = [...activeR1.topicBreakdown].sort((a, b) => b.percentage - a.percentage)
    const strengths = sorted.filter((s) => s.percentage >= 70)
    const weaknesses = sorted.filter((s) => s.percentage < 60)

    if (weaknesses.length === 0 && verifiedDomains.length > 0) {
      const domName = getDomainById(verifiedDomains[0]).name
      return {
        headline: `Verified strength in ${domName}.`,
        message: `Strong ${strengths.slice(0, 2).map((s) => s.topic).join(' & ')} fundamentals paired with your verified ${domName} assessment give recruiters clear proof.`,
        cta: { label: t.hero.viewPassportBtn, path: '/skill-passport', icon: ShieldCheck },
      }
    }
    if (weaknesses.length === 0) {
      return {
        headline: 'Solid foundation. Ready to specialize.',
        message: `Your ${strengths.slice(0, 2).map((s) => s.topic).join(' & ')} scores show strong readiness. Step into Round 2 to verify a technical domain.`,
        cta: { label: t.assessments.r2Heading, path: '/assessments', icon: ArrowRight },
      }
    }
    return {
      headline: `Focus next on ${weaknesses.slice(0, 2).map((w) => w.topic).join(' & ')}.`,
      message: `${strengths.length > 0 ? `Your ${strengths[0].topic} is strong, ` : ''}but ${weaknesses.map((w) => `${w.topic} (${w.percentage}%)`).join(', ')} should be strengthened before your next attempt.`,
      cta: { label: t.overview.openRoadmap, path: '/learning-roadmap', icon: BookOpen },
    }
  }, [activeR1, verifiedDomains, t])

  const CtaIcon = aiInsight.cta.icon

  return (
    <div className="page-container">
      <div className="stack-xl">
        {/* Editorial AI Insight Lead */}
        <section className="intel-header-band">
          <div className="row-between" style={{ gap: 28 }}>
            <div style={{ maxWidth: 660 }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: isLight ? '#6d28d9' : '#f9a8d4', marginBottom: 12 }}>
                <Sparkles size={13} /> {t.intelligence.eyebrow}
              </div>
              <h1 style={{ fontSize: 'clamp(30px, 4vw, 44px)', lineHeight: 1.08 }}>
                {aiInsight.headline}
              </h1>
              <p className="intel-muted" style={{ fontSize: 16, marginTop: 12, lineHeight: 1.6 }}>
                {aiInsight.message}
              </p>
            </div>
            <button
              type="button"
              className={`btn ${isLight ? 'btn-primary' : 'btn-hero'}`}
              onClick={() => navigate(aiInsight.cta.path)}
            >
              <span>{aiInsight.cta.label}</span>
              <CtaIcon size={17} />
            </button>
          </div>
        </section>

        {/* Two Purposeful Visualizations */}
        <section className="grid-2" style={{ gap: 40, alignItems: 'center' }}>
          <div className="intel-panel">
            <div className="row-between" style={{ marginBottom: 12 }}>
              <div>
                <h2 style={{ fontSize: 18 }}>{t.intelligence.radarTitle}</h2>
                <p className="intel-muted" style={{ fontSize: 12.5, marginTop: 2 }}>
                  Vs. {state.passThreshold}% threshold
                </p>
              </div>
              <span className={`badge ${activeR1 ? 'badge-mint-adaptive' : 'badge-subtle-adaptive'}`}>
                {activeR1 ? t.status.verified : 'Unverified'}
              </span>
            </div>

            <div style={{ width: '100%', height: 310 }}>
              <ResponsiveContainer>
                <RadarChart data={radarData}>
                  <PolarGrid stroke={isLight ? 'rgba(16,19,34,0.14)' : 'rgba(255,255,255,0.14)'} />
                  <PolarAngleAxis dataKey="subject" tick={{ fill: isLight ? '#334155' : '#e2e8f0', fontSize: 12 }} />
                  <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                  <Radar
                    name="Threshold"
                    dataKey="benchmark"
                    stroke={isLight ? 'rgba(16,19,34,0.3)' : 'rgba(255,255,255,0.35)'}
                    fill={isLight ? 'rgba(16,19,34,0.03)' : 'rgba(255,255,255,0.03)'}
                    strokeDasharray="4 4"
                  />
                  <Radar
                    name="Score"
                    dataKey="score"
                    stroke={isLight ? '#2e43d8' : '#c084fc'}
                    fill={isLight ? 'rgba(46, 67, 216, 0.24)' : 'rgba(167, 139, 250, 0.36)'}
                    strokeWidth={2.5}
                  />
                  <Tooltip contentStyle={tooltipStyle} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="intel-panel">
            <div className="row-between" style={{ marginBottom: 22 }}>
              <h2 style={{ fontSize: 18 }}>
                {rightView === 'breakdown' ? t.intelligence.strengthsTitle : t.intelligence.growthTitle}
              </h2>
              <div className="intel-seg">
                <button
                  type="button"
                  className={`intel-seg-btn ${rightView === 'breakdown' ? 'active' : ''}`}
                  onClick={() => setRightView('breakdown')}
                >
                  {t.intelligence.topicsTab}
                </button>
                <button
                  type="button"
                  className={`intel-seg-btn ${rightView === 'trend' ? 'active' : ''}`}
                  onClick={() => setRightView('trend')}
                >
                  {t.intelligence.progressTab}
                </button>
              </div>
            </div>

            {rightView === 'breakdown' ? (
              <div className="stack-md">
                {(activeR1 ? activeR1.topicBreakdown : ROUND_1_META.categories.map((topic) => ({ topic, percentage: null }))).map((item) => {
                  const pct = item.percentage
                  const cls = pct === null ? '' : pct >= 75 ? 'success' : pct >= 60 ? 'warning' : 'danger'
                  return (
                    <div key={item.topic}>
                      <div className="row-between" style={{ marginBottom: 7, fontSize: 13.5 }}>
                        <span style={{ opacity: pct === null ? 0.55 : 1 }}>{item.topic}</span>
                        <span className="mono intel-muted" style={{ fontSize: 12.5 }}>
                          {pct !== null ? `${pct}%` : '—'}
                        </span>
                      </div>
                      <div className={`progress-track ${isLight ? 'light' : ''}`}>
                        <div className={`progress-fill ${cls}`} style={{ width: `${pct || 0}%` }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div style={{ width: '100%', height: 274 }}>
                <ResponsiveContainer>
                  <AreaChart data={state.skillProgressHistory} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="plumGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={isLight ? '#2e43d8' : '#c4b5fd'} stopOpacity={0.45} />
                        <stop offset="95%" stopColor={isLight ? '#2e43d8' : '#c4b5fd'} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={isLight ? 'rgba(16,19,34,0.08)' : 'rgba(255,255,255,0.08)'} />
                    <XAxis dataKey="label" tick={{ fill: isLight ? '#52586b' : 'rgba(255,255,255,0.65)', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={{ fill: isLight ? '#52586b' : 'rgba(255,255,255,0.65)', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <ReferenceLine y={state.passThreshold} stroke="#10b981" strokeDasharray="5 5" />
                    <Area type="monotone" dataKey="score" stroke={isLight ? '#2e43d8' : '#c4b5fd'} strokeWidth={2.5} fill="url(#plumGrad)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </section>

        {/* Quiet Domain Strip */}
        <section style={{ paddingTop: 12 }}>
          <div className="intel-muted" style={{ fontSize: 12, marginBottom: 12, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            {t.intelligence.domainStatusTitle} · {round1Passed ? `${t.status.fundamentalsVerified} ${bestRound1.percentage}%` : t.status.notStarted}
          </div>
          <div className="row-wrap" style={{ gap: 10 }}>
            {DOMAINS.map((dom) => {
              const isVer = verifiedDomains.includes(dom.id)
              return (
                <span
                  key={dom.id}
                  className={`badge ${isVer ? 'badge-mint-adaptive' : 'badge-subtle-adaptive'}`}
                  style={{ padding: '7px 14px', fontSize: 12.5, opacity: isVer ? 1 : 0.65 }}
                >
                  {isVer && <CheckCircle2 size={13} />}
                  {dom.name}
                </span>
              )
            })}
          </div>
        </section>
      </div>
    </div>
  )
}
