import React, { useState, useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Award,
  CheckCircle2,
  Copy,
  Download,
  Share2,
  ShieldCheck,
  FileSearch,
  Lock,
  X,
  ArrowRight,
  Users,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import { getDomainById } from '../data/domains'
import { apiRequest } from '../services/apiClient'
import QRBadge from '../components/QRBadge'

export default function SkillPassport() {
  const { t, state, authUser, round1Passed, bestRound1, verifiedDomains, notify } = useApp()
  const navigate = useNavigate()
  const { ref: verifyRefParam } = useParams()
  const [publicCredential, setPublicCredential] = useState(null)
  const [publicError, setPublicError] = useState('')
  const [showEvidence, setShowEvidence] = useState(false)
  const [cardTilt, setCardTilt] = useState({ x: 0, y: 0 })
  const isLight = state.theme === 'light'

  useEffect(() => {
    if (!verifyRefParam) {
      setPublicCredential(null)
      setPublicError('')
      return undefined
    }
    let active = true
    ;(async () => {
      try {
        const res = await apiRequest(`/api/passport/verify/${encodeURIComponent(verifyRefParam)}`)
        if (active) setPublicCredential(res.credential)
      } catch (err) {
        if (active) setPublicError(err.message || 'Credential not found.')
      }
    })()
    return () => {
      active = false
    }
  }, [verifyRefParam])

  const viewData = verifyRefParam && publicCredential ? {
    name: publicCredential.name,
    initials: publicCredential.initials || 'VS',
    location: publicCredential.location || '',
    collegeBlindMode: publicCredential.collegeHidden ?? true,
    college: publicCredential.college || '',
    candidateCode: publicCredential.candidateCode || verifyRefParam,
    credentialRef: publicCredential.credentialRef || verifyRefParam,
    verifiedDomains: publicCredential.verifiedDomains || [],
    fundamentalsScore: publicCredential.fundamentalsScore,
    qualificationLevel: publicCredential.qualificationLevel,
  } : null

  const activeName = viewData ? viewData.name : state.profile.name
  const activeInitials = viewData ? viewData.initials : state.profile.initials
  const activeLocation = viewData ? viewData.location : state.profile.location
  const activeBlind = viewData ? viewData.collegeBlindMode : state.profile.collegeBlindMode
  const activeCollege = viewData ? viewData.college : state.profile.college
  const activeCode = viewData ? viewData.candidateCode : state.profile.candidateCode
  const activeRef = viewData ? viewData.credentialRef : state.credentialRef
  const activeDomains = viewData ? viewData.verifiedDomains : verifiedDomains
  const activeFScore = viewData ? viewData.fundamentalsScore : bestRound1?.percentage

  const hasLevel2 = activeDomains.length > 0
  const hasLevel1 = viewData ? activeFScore !== null && activeFScore !== undefined : round1Passed
  const verificationUrl = `${window.location.origin}/#/verify/${activeRef}`
  const issueDate = hasLevel2
    ? (state.round2Attempts[activeDomains[0]] || []).slice(-1)[0]?.date || new Date().toISOString().slice(0, 10)
    : bestRound1?.date || 'Pending'

  const handleCardMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const nx = (e.clientX - rect.left) / rect.width - 0.5
    const ny = (e.clientY - rect.top) / rect.height - 0.5
    setCardTilt({ x: -ny * 7, y: nx * 9 })
  }

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(verificationUrl)
      notify('Verification link copied.', 'success')
    } catch {
      notify(verificationUrl, 'info')
    }
  }

  const shareCredential = async () => {
    const domText = verifiedDomains.map((d) => getDomainById(d).name).join(', ')
    const text = hasLevel2
      ? `${state.profile.name} earned Skilled status in ${domText} on VeriSkill (${state.credentialRef}).`
      : `${state.profile.name} earned Fundamentals Verified on VeriSkill (${state.credentialRef}).`
    if (navigator.share) {
      try {
        await navigator.share({ title: 'VeriSkill Skill Passport', text, url: verificationUrl })
        return
      } catch {
        // Fallback
      }
    }
    try {
      await navigator.clipboard.writeText(`${text} ${verificationUrl}`)
      notify('Credential summary copied!', 'success')
    } catch {
      notify('Use Copy Link to share your credential.', 'info')
    }
  }

  const downloadCertificate = () => {
    const levelLabel = hasLevel2
      ? `Level 2 · Skilled (${verifiedDomains.map((d) => getDomainById(d).shortName).join(', ')})`
      : hasLevel1
      ? 'Level 1 · Semi-Skilled (Fundamentals Verified)'
      : 'Unverified Preview'
    const scoreLine = bestRound1 ? `Fundamentals Score: ${bestRound1.percentage}%` : 'Fundamentals: Pending'
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="580" viewBox="0 0 960 580">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#161830"/>
          <stop offset="55%" stop-color="#0d0e1a"/>
          <stop offset="100%" stop-color="#1f143b"/>
        </linearGradient>
      </defs>
      <rect width="960" height="580" rx="28" fill="url(#bg)"/>
      <rect x="20" y="20" width="920" height="540" rx="20" fill="none" stroke="#c4b5fd" stroke-opacity="0.35" stroke-width="1.5"/>
      <text x="60" y="88" fill="#c4b5fd" font-family="sans-serif" font-size="14" font-weight="700" letter-spacing="3">VERISKILL · DIGITAL SKILL PASSPORT (DEMO)</text>
      <text x="60" y="152" fill="#f8fafc" font-family="sans-serif" font-size="42" font-weight="700">${state.profile.name}</text>
      <text x="60" y="190" fill="#94a3b8" font-family="sans-serif" font-size="18">Candidate ID: ${state.profile.candidateCode} · ${state.profile.location}</text>
      <rect x="60" y="226" width="500" height="44" rx="22" fill="#10b981" fill-opacity="0.18"/>
      <text x="84" y="254" fill="#34d399" font-family="sans-serif" font-size="16" font-weight="700">${levelLabel}</text>
      <text x="60" y="330" fill="#cbd5e1" font-family="sans-serif" font-size="18">${scoreLine}</text>
      <text x="60" y="366" fill="#cbd5e1" font-family="sans-serif" font-size="18">Credential Ref: ${state.credentialRef}</text>
      <text x="60" y="402" fill="#cbd5e1" font-family="sans-serif" font-size="18">Issued: ${issueDate}</text>
      <text x="60" y="504" fill="#64748b" font-family="sans-serif" font-size="13">Demo certificate generated from local mock assessment records (not blockchain verified).</text>
    </svg>`

    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `VeriSkill-Passport-${state.profile.candidateCode}.svg`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    notify('Passport downloaded!', 'success')
  }

  return (
    <div className="page-container">
      <div className="stack-lg" style={{ alignItems: 'center' }}>
        {publicError && (
          <div className="termination-banner" style={{ maxWidth: 680, width: '100%' }}>
            <strong>Verification Error:</strong> {publicError}
          </div>
        )}
        {!hasLevel1 && !verifyRefParam && (
          <div className="row-wrap no-print" style={{ justifyContent: 'center', gap: 14, opacity: 0.8, fontSize: 13.5 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              <Lock size={15} color="#f59e0b" /> Preview mode — pass Round 1 to activate your credential.
            </span>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/assessments')}>
              {t.assessments.startR1} <ArrowRight size={14} />
            </button>
          </div>
        )}

        {/* Collectible Hardware-Grade Credential Artifact (always rich obsidian/violet card like Beats product) */}
        <div className="passport-stage" style={{ width: '100%' }}>
          <section
            className={`passport-artifact ${hasLevel2 ? 'verified' : ''}`}
            style={{
              transform: `rotateX(${cardTilt.x}deg) rotateY(${cardTilt.y}deg)`,
            }}
            onPointerMove={handleCardMove}
            onPointerLeave={() => setCardTilt({ x: 0, y: 0 })}
          >
            <div className="row-between" style={{ marginBottom: 34 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 14,
                    background: 'rgba(255,255,255,0.08)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {hasLevel2 ? <Award size={24} color="#34d399" /> : <ShieldCheck size={24} color={hasLevel1 ? '#93c5fd' : '#64748b'} />}
                </div>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--lavender-soft)' }}>
                    {t.passport.eyebrow}
                  </div>
                  <div style={{ fontSize: 13, color: 'rgba(248,250,252,0.72)', marginTop: 2 }}>
                    {t.passport.subtitle}
                  </div>
                </div>
              </div>

              <span className={`badge ${hasLevel2 ? 'badge-mint' : hasLevel1 ? 'badge-violet' : 'badge-glass'}`}>
                <CheckCircle2 size={13} />
                {hasLevel2 ? `Level 2 · ${t.status.skilled}` : hasLevel1 ? `Level 1 · ${t.status.semiSkilled}` : 'Preview'}
              </span>
            </div>

            <div className="row-between" style={{ gap: 28, paddingBottom: 32, borderBottom: '1px solid rgba(255,255,255,0.12)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
                <div
                  className="avatar xl"
                  style={{
                    background: 'linear-gradient(135deg, #2e43d8 0%, #7c3aed 60%, #fb7185 100%)',
                    boxShadow: '0 14px 36px rgba(46, 67, 216, 0.45)',
                  }}
                >
                  {activeInitials}
                </div>
                <div>
                  <h1 style={{ fontSize: 'clamp(26px, 4vw, 36px)', lineHeight: 1.08, color: '#fff' }}>{activeName || 'Candidate'}</h1>
                  <div style={{ fontSize: 14, color: 'rgba(248,250,252,0.74)', marginTop: 4 }}>
                    {(activeBlind
                      ? [activeLocation, 'Merit-Blind Profile']
                      : [activeCollege, activeLocation]
                    )
                      .filter(Boolean)
                      .join(' · ') || 'Merit-Verified Profile'}
                  </div>
                  <div className="mono" style={{ fontSize: 12, color: 'rgba(248,250,252,0.52)', marginTop: 8 }}>
                    {activeCode || 'Pending Verification'}
                  </div>
                </div>
              </div>

              <QRBadge value={activeRef} size={96} />
            </div>

            <div className="grid-2" style={{ marginTop: 28, gap: 24 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#93c5fd' }}>
                  {t.passport.level1Title}
                </div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 19, fontWeight: 600, marginTop: 5, color: '#fff' }}>
                  {hasLevel1 ? `${t.status.verified} · ${activeFScore}%` : 'Pending Round 1'}
                </div>
                <div style={{ fontSize: 12.5, color: 'rgba(248,250,252,0.68)', marginTop: 3 }}>
                  {t.status.semiSkilled}
                </div>
              </div>

              <div>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#34d399' }}>
                  {t.passport.level2Title}
                </div>
                {hasLevel2 ? (
                  <div className="row-wrap" style={{ marginTop: 8, gap: 8 }}>
                    {activeDomains.map((domId) => {
                      const dom = getDomainById(domId)
                      const best = viewData
                        ? null
                        : Math.max(...(state.round2Attempts[domId] || []).map((a) => a.percentage))
                      return (
                        <span key={domId} className="badge badge-mint" style={{ padding: '6px 13px', fontSize: 12.5 }}>
                          {dom.name}{best !== null ? ` · ${best}%` : ''}
                        </span>
                      )
                    })}
                  </div>
                ) : (
                  <div style={{ fontSize: 14, color: 'rgba(248,250,252,0.68)', marginTop: 6 }}>
                    {t.assessments.r2SubOpen}
                  </div>
                )}
              </div>
            </div>

            <div className="row-between" style={{ marginTop: 30, paddingTop: 18, borderTop: '1px solid rgba(255,255,255,0.1)', fontSize: 12, color: 'rgba(248,250,252,0.52)' }}>
              <span className="mono">{activeRef}</span>
              <span className="mono">Issued {issueDate}</span>
            </div>
          </section>
        </div>

        {/* Clean Action Pills */}
        <div className="row-wrap no-print" style={{ justifyContent: 'center', gap: 12 }}>
          <button type="button" className={`btn ${isLight ? 'btn-primary' : 'btn-hero'}`} style={{ padding: '12px 24px' }} onClick={downloadCertificate}>
            <Download size={16} /> {t.passport.download}
          </button>
          <button type="button" className="btn btn-outline-adaptive" onClick={shareCredential}>
            <Share2 size={15} /> {t.passport.share}
          </button>
          <button type="button" className="btn btn-outline-adaptive" onClick={copyLink}>
            <Copy size={15} /> {t.passport.copyLink}
          </button>
          <button type="button" className="btn btn-outline-adaptive" onClick={() => setShowEvidence(true)}>
            <FileSearch size={15} /> {t.passport.viewEvidence}
          </button>
          {authUser?.role === 'recruiter' && (
            <button type="button" className="btn btn-ghost" onClick={() => navigate('/explore-talent')}>
              <Users size={15} /> {t.nav.talent}
            </button>
          )}
        </div>

        <p className="no-print" style={{ fontSize: 12, opacity: 0.58, textAlign: 'center' }}>
          {t.passport.demoNotice}
        </p>

        {/* Evidence Modal */}
        {showEvidence && (
          <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="evidence-modal-title">
            <div className={`modal-panel wide ${isLight ? 'light' : ''}`}>
              <div className="row-between" style={{ marginBottom: 22 }}>
                <div>
                  <h3 id="evidence-modal-title" style={{ fontSize: 22 }}>{t.passport.viewEvidence}</h3>
                  <p style={{ fontSize: 12.5, opacity: 0.6, marginTop: 2 }}>
                    <span className="mono">{state.credentialRef}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEvidence(false)}
                  aria-label="Close evidence modal"
                  style={{ opacity: 0.7 }}
                >
                  <X size={20} />
                </button>
              </div>

              {state.round1Attempts.length === 0 ? (
                <p style={{ opacity: 0.72, fontSize: 14 }}>
                  No attempts recorded yet. Complete Round 1 to generate evidence.
                </p>
              ) : (
                <div className="stack-md">
                  {state.round1Attempts.map((att, i) => (
                    <div key={att.id} className="recruiter-evidence-item">
                      <div className="row-between" style={{ marginBottom: 12 }}>
                        <strong>Round 1 · Attempt #{i + 1}</strong>
                        <span className={`badge ${att.passed ? 'badge-mint-adaptive' : 'badge-rose-adaptive'}`}>
                          {att.percentage}% · {att.passed ? t.status.passed : 'Retry'}
                        </span>
                      </div>
                      <div className="grid-2" style={{ gap: 8 }}>
                        {att.topicBreakdown.map((tb) => (
                          <div key={tb.topic} className="row-between" style={{ fontSize: 13, opacity: 0.78 }}>
                            <span>{tb.topic}</span>
                            <span className="mono">{tb.percentage}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}

                  {Object.entries(state.round2Attempts).map(([domId, list]) =>
                    list.map((att, i) => (
                      <div key={att.id} className="recruiter-evidence-item">
                        <div className="row-between" style={{ marginBottom: 12 }}>
                          <strong>Round 2 · {getDomainById(domId).name} (#{i + 1})</strong>
                          <span className={`badge ${att.passed ? 'badge-mint-adaptive' : 'badge-rose-adaptive'}`}>
                            {att.percentage}% · {att.passed ? t.status.verified : 'Retry'}
                          </span>
                        </div>
                        <div className="grid-2" style={{ gap: 8 }}>
                          {att.topicBreakdown.map((tb) => (
                            <div key={tb.topic} className="row-between" style={{ fontSize: 13, opacity: 0.78 }}>
                              <span>{tb.topic}</span>
                              <span className="mono">{tb.percentage}%</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
