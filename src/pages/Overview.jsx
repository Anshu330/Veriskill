import React from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Award,
  Check,
  ClipboardCheck,
  Compass,
  Lock,
  ShieldCheck,
  BookOpen,
  BarChart2,
  Map,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import { getDomainById } from '../data/domains'
import ProgressRing from '../components/ProgressRing'

export default function Overview() {
  const {
    t,
    state,
    round1Passed,
    latestRound1,
    bestRound1,
    verifiedDomains,
    qualificationLevel,
    overallProgress,
  } = useApp()
  const navigate = useNavigate()
  const isLight = state.theme === 'light'

  const hasR1Attempt = state.round1Attempts.length > 0

  const translatedLevel =
    qualificationLevel === 'Skilled'
      ? t.status.skilled
      : qualificationLevel === 'Semi-Skilled'
      ? t.status.semiSkilled
      : qualificationLevel === 'In Progress'
      ? t.status.inProgress
      : t.status.notStarted

  const journeyStages = [
    {
      title: t.overview.stageStarted,
      meta: 'Ready',
      status: hasR1Attempt || round1Passed ? 'completed' : 'in-progress',
      icon: Compass,
    },
    {
      title: t.overview.stageFundamentals,
      meta: round1Passed
        ? `${t.status.semiSkilled} · ${bestRound1.percentage}%`
        : hasR1Attempt
        ? `${latestRound1.percentage}% · Retry`
        : 'Round 1',
      status: round1Passed ? 'completed' : hasR1Attempt ? 'in-progress' : 'locked',
      icon: ShieldCheck,
    },
    {
      title: t.overview.stageDomain,
      meta:
        verifiedDomains.length > 0
          ? getDomainById(verifiedDomains[0]).shortName
          : round1Passed
          ? 'Unlocked'
          : 'Round 2',
      status: verifiedDomains.length > 0 ? 'completed' : round1Passed ? 'in-progress' : 'locked',
      icon: ClipboardCheck,
    },
    {
      title: t.overview.stagePassport,
      meta: verifiedDomains.length > 0 ? `${t.status.skilled} · Active` : t.nav.passport,
      status: verifiedDomains.length > 0 ? 'completed' : 'locked',
      icon: Award,
    },
  ]

  const getRecommendedAction = () => {
    if (verifiedDomains.length > 0) {
      return {
        label: t.overview.viewPassport,
        note: `${getDomainById(verifiedDomains[0]).name} — ${t.overview.noteSkilled}`,
        path: '/skill-passport',
        icon: Award,
      }
    }
    if (round1Passed) {
      return {
        label: t.overview.startR2,
        note: t.overview.noteR1Passed,
        path: '/assessments',
        icon: ArrowRight,
      }
    }
    if (hasR1Attempt) {
      return {
        label: t.overview.openRoadmap,
        note: t.overview.noteFailed,
        path: '/learning-roadmap',
        icon: BookOpen,
      }
    }
    return {
      label: t.overview.startR1,
      note: t.overview.noteNotStarted,
      path: '/assessments',
      icon: ArrowRight,
    }
  }

  const action = getRecommendedAction()
  const ActionIcon = action.icon

  const destinations = [
    {
      to: '/assessments',
      title: t.nav.assessments,
      desc: round1Passed ? t.assessments.r2SubOpen : t.assessments.r1Badge,
      icon: ClipboardCheck,
    },
    {
      to: '/skill-intelligence',
      title: t.nav.intelligence,
      desc: t.intelligence.strengthsTitle,
      icon: BarChart2,
    },
    {
      to: '/learning-roadmap',
      title: t.nav.roadmap,
      desc: t.roadmap.eyebrow,
      icon: Map,
    },
    {
      to: '/skill-passport',
      title: t.nav.passport,
      desc: t.passport.subtitle,
      icon: Award,
    },
  ]

  return (
    <div className="page-container">
      {/* 1. Focal Stage: Qualification Level + Overall Progress + One Recommended Action */}
      <section className="overview-stage">
        <div>
          <div className="overview-eyebrow">
            {state.profile.name} · {t.overview.currentQual}
          </div>
          <h1 className="overview-level-display">{translatedLevel}</h1>
          <p className="overview-note" style={{ fontSize: 16, maxWidth: '48ch', marginBottom: 28 }}>
            {action.note}
          </p>
          <button
            type="button"
            className={`btn ${isLight ? 'btn-primary' : 'btn-hero'}`}
            onClick={() => navigate(action.path)}
          >
            <span>{action.label}</span>
            <ActionIcon size={17} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          <ProgressRing
            value={overallProgress}
            size={146}
            strokeWidth={9}
            color={verifiedDomains.length > 0 ? 'url(#ringGradSuccess)' : 'url(#ringGradViolet)'}
            trackColor={isLight ? 'rgba(16,19,34,0.1)' : 'rgba(255,255,255,0.12)'}
            sublabel={t.overview.progress}
          />
        </div>
      </section>

      {/* 2. Clean 4-Step Assessment Journey */}
      <section className="journey-rail">
        {journeyStages.map((stage) => {
          const Icon = stage.icon
          return (
            <div key={stage.title} className={`journey-milestone ${stage.status}`}>
              <div className="milestone-orb">
                {stage.status === 'completed' ? (
                  <Check size={20} strokeWidth={2.5} />
                ) : stage.status === 'locked' ? (
                  <Lock size={17} />
                ) : (
                  <Icon size={19} />
                )}
              </div>
              <div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 15, fontWeight: 600 }}>
                  {stage.title}
                </div>
                <div className="overview-meta" style={{ fontSize: 12.5, marginTop: 3 }}>
                  {stage.meta}
                </div>
              </div>
            </div>
          )
        })}
      </section>

      {/* 3. Progressive Entry Links into Focused Experiences */}
      <section className="feature-portal-row">
        {destinations.map((dest) => {
          const Icon = dest.icon
          return (
            <button
              key={dest.to}
              type="button"
              className="feature-portal-btn"
              onClick={() => navigate(dest.to)}
            >
              <Icon size={20} color={isLight ? '#2e43d8' : '#c4b5fd'} />
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 16.5, fontWeight: 600, marginTop: 4 }}>
                {dest.title}
              </div>
              <div className="overview-meta" style={{ fontSize: 13 }}>
                {dest.desc}
              </div>
            </button>
          )
        })}
      </section>
    </div>
  )
}
