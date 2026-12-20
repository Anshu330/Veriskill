import React, { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, ArrowUpRight } from 'lucide-react'
import { useApp } from '../context/AppContext'
import TalentPrism3D from '../components/TalentPrism3D'

function useScrollReveals() {
  const rootRef = useRef(null)
  useEffect(() => {
    const root = rootRef.current
    if (!root) return undefined
    const nodes = root.querySelectorAll('.reveal')
    if (typeof IntersectionObserver === 'undefined') {
      nodes.forEach((el) => el.classList.add('is-visible'))
      return undefined
    }
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible')
            obs.unobserve(entry.target)
          }
        })
      },
      { threshold: 0.14 }
    )
    nodes.forEach((el) => obs.observe(el))
    return () => obs.disconnect()
  }, [])
  return rootRef
}

export default function Landing() {
  const navigate = useNavigate()
  const { t, authUser } = useApp()
  const rootRef = useScrollReveals()

  const handlePrimaryStart = () => {
    if (authUser) {
      navigate(authUser.role === 'recruiter' ? '/explore-talent' : '/overview')
    } else {
      navigate('/auth')
    }
  }

  const handleRecruiterEntry = () => {
    if (authUser?.role === 'recruiter') {
      navigate('/explore-talent')
    } else {
      navigate('/auth')
    }
  }

  return (
    <div ref={rootRef}>
      {/* Band 1: Full-Viewport Beats-Inspired Hero */}
      <section className="landing-hero">
        <div className="landing-hero-inner">
          <div>
            <div className="landing-eyebrow">{t.hero.eyebrow}</div>
            <h1 className="landing-display">
              {t.hero.display1}
              <br />
              {t.hero.display2}
              <br />
              {t.hero.display3}
            </h1>
            <p className="landing-lead">{t.tagline}</p>
            <div className="row-wrap landing-hero-actions" style={{ gap: 16 }}>
              <button type="button" className="btn btn-hero" onClick={handlePrimaryStart}>
                <span>{t.hero.startBtn}</span>
                <ArrowRight size={18} />
              </button>
              <button
                type="button"
                className="btn btn-ghost landing-ghost-link"
                onClick={handleRecruiterEntry}
              >
                <span>{t.hero.forRecruiters}</span>
                <ArrowUpRight size={16} />
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <TalentPrism3D />
          </div>
        </div>
      </section>

      {/* Band 2: Editorial Light Bone — "Potential is everywhere." */}
      <section className="story-band bone">
        <div className="story-inner">
          <div className="reveal">
            <h2 className="story-heading">{t.hero.story1Heading}</h2>
            <p className="story-sub">{t.hero.story1Sub}</p>
          </div>

          <div className="story-pillars reveal">
            <div className="story-pillar">
              <div className="story-num">01</div>
              <h3 style={{ fontSize: 21, marginBottom: 8 }}>{t.howItWorks.p1Title}</h3>
              <p style={{ fontSize: 14.5, opacity: 0.72, lineHeight: 1.6 }}>
                {t.howItWorks.p1Desc}
              </p>
            </div>
            <div className="story-pillar">
              <div className="story-num">02</div>
              <h3 style={{ fontSize: 21, marginBottom: 8 }}>{t.howItWorks.p2Title}</h3>
              <p style={{ fontSize: 14.5, opacity: 0.72, lineHeight: 1.6 }}>
                {t.howItWorks.p2Desc}
              </p>
            </div>
            <div className="story-pillar">
              <div className="story-num">03</div>
              <h3 style={{ fontSize: 21, marginBottom: 8 }}>{t.howItWorks.p3Title}</h3>
              <p style={{ fontSize: 14.5, opacity: 0.72, lineHeight: 1.6 }}>
                {t.howItWorks.p3Desc}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Band 3: Midnight Plum — "Ability deserves proof." */}
      <section className="story-band plum">
        <div className="story-inner">
          <div className="grid-2" style={{ alignItems: 'center', gap: 48 }}>
            <div className="reveal">
              <div className="landing-eyebrow" style={{ color: '#f9a8d4' }}>
                {t.hero.story2Eyebrow}
              </div>
              <h2 className="story-heading">{t.hero.story2Heading}</h2>
              <p className="story-sub" style={{ marginBottom: 28 }}>
                {t.hero.story2Sub}
              </p>
              <button
                type="button"
                className="btn btn-outline-adaptive btn-lg"
                onClick={handlePrimaryStart}
              >
                <span>{t.assessments.startR1}</span>
                <ArrowRight size={17} />
              </button>
            </div>

            <div className="reveal stack-md">
              <div className="story-tier-card">
                <span className="badge badge-violet" style={{ marginBottom: 12 }}>
                  Level 1 · {t.status.semiSkilled}
                </span>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 600 }}>
                  {t.status.fundamentalsVerified}
                </div>
                <p style={{ fontSize: 14, opacity: 0.72, marginTop: 6 }}>
                  {t.assessments.r1Desc}
                </p>
              </div>

              <div className="story-tier-card highlight">
                <span className="badge badge-mint" style={{ marginBottom: 12 }}>
                  Level 2 · {t.status.skilled}
                </span>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 600 }}>
                  {t.nav.passport}
                </div>
                <p style={{ fontSize: 14, opacity: 0.78, marginTop: 6 }}>
                  {t.assessments.r2SubOpen}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Band 4: Deep Cobalt — "Learn. Improve. Prove." */}
      <section className="story-band cobalt-dark">
        <div className="story-inner" style={{ textAlign: 'center' }}>
          <div className="reveal">
            <h2 className="story-heading">{t.hero.story3Heading}</h2>
            <p className="story-sub" style={{ margin: '0 auto 38px' }}>
              {t.hero.story3Sub}
            </p>
            <div className="row-wrap" style={{ justifyContent: 'center', gap: 16 }}>
              <button type="button" className="btn btn-hero" onClick={handlePrimaryStart}>
                <span>{t.hero.startBtn}</span>
                <ArrowRight size={18} />
              </button>
              <button
                type="button"
                className="btn btn-outline-adaptive btn-lg"
                onClick={handleRecruiterEntry}
              >
                <span>{t.hero.exploreTalentBtn}</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
