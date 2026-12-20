import React, { useState, useMemo, useEffect } from 'react'
import {
  Search,
  SlidersHorizontal,
  Star,
  MapPin,
  Award,
  ShieldCheck,
  X,
  Copy,
  Sparkles,
  ArrowUpRight,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import { DOMAINS, getDomainById } from '../data/domains'
import QRBadge from '../components/QRBadge'

export default function ExploreTalent() {
  const { t, state, authUser, recruiterCandidates, syncRecruiterCandidates, toggleShortlist, notify } = useApp()

  useEffect(() => {
    if (authUser?.role === 'recruiter') {
      syncRecruiterCandidates()
    }
  }, [authUser?.role, syncRecruiterCandidates])

  const [query, setQuery] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [domainFilter, setDomainFilter] = useState('all')
  const [levelFilter, setLevelFilter] = useState('all')
  const [skillFilter, setSkillFilter] = useState('all')
  const [locationFilter, setLocationFilter] = useState('all')
  const [minScore, setMinScore] = useState(0)
  const [onlyShortlisted, setOnlyShortlisted] = useState(false)
  const [selectedCandidate, setSelectedCandidate] = useState(null)

  const allSkills = useMemo(() => {
    const s = new Set()
    recruiterCandidates.forEach((c) => c.skills.forEach((sk) => s.add(sk.name)))
    return Array.from(s).sort()
  }, [recruiterCandidates])

  const allLocations = useMemo(() => {
    return Array.from(new Set(recruiterCandidates.map((c) => c.location))).sort()
  }, [recruiterCandidates])

  const activeFilterCount = [
    levelFilter !== 'all',
    skillFilter !== 'all',
    locationFilter !== 'all',
    minScore > 0,
  ].filter(Boolean).length

  const filtered = useMemo(() => {
    return recruiterCandidates.filter((c) => {
      if (onlyShortlisted && !state.shortlistedIds.includes(c.id)) return false
      if (domainFilter !== 'all' && !c.verifiedDomains.includes(domainFilter) && c.primaryDomain !== domainFilter) return false
      if (levelFilter !== 'all' && c.qualificationLevel !== levelFilter) return false
      if (locationFilter !== 'all' && c.location !== locationFilter) return false
      if (c.overallScore < minScore) return false
      if (skillFilter !== 'all' && !c.skills.some((sk) => sk.name === skillFilter)) return false
      if (query.trim()) {
        const q = query.toLowerCase()
        const hay = [
          c.name,
          c.headline,
          c.location,
          ...c.skills.map((s) => s.name),
          ...c.verifiedDomains.map((d) => getDomainById(d).name),
        ]
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [recruiterCandidates, query, domainFilter, levelFilter, skillFilter, locationFilter, minScore, onlyShortlisted, state.shortlistedIds])

  const analytics = useMemo(() => {
    const total = recruiterCandidates.length
    const skilled = recruiterCandidates.filter((c) => c.qualificationLevel === 'Skilled').length
    const avg = total
      ? Math.round(recruiterCandidates.reduce((acc, c) => acc + c.overallScore, 0) / total)
      : 0
    return { total, skilled, avg, shortlisted: state.shortlistedIds.length }
  }, [recruiterCandidates, state.shortlistedIds.length])

  const clearFilters = () => {
    setQuery('')
    setDomainFilter('all')
    setLevelFilter('all')
    setSkillFilter('all')
    setLocationFilter('all')
    setMinScore(0)
    setOnlyShortlisted(false)
  }

  const copyCandLink = async (ref) => {
    const url = `${window.location.origin}/#/verify/${ref}`
    try {
      await navigator.clipboard.writeText(url)
      notify('Verification link copied.', 'success')
    } catch {
      notify(url, 'info')
    }
  }

  const currentStudentVisible = recruiterCandidates.some((c) => c.isCurrentStudent)

  return (
    <div className="recruiter-stage-wrap">
      {/* Beats-Inspired Recruiter Spotlight Hero */}
      <section className="recruiter-hero-band">
        <div className="page-container" style={{ paddingBottom: 42 }}>
          <div className="row-between" style={{ alignItems: 'flex-end', gap: 28 }}>
            <div style={{ maxWidth: 680 }}>
              <div className="landing-eyebrow" style={{ color: '#a5b4fc', marginBottom: 12 }}>
                {authUser?.company ? `${authUser.company} · ${authUser.designation || 'Recruiter'}` : t.recruiterBanner.eyebrow}
              </div>
              <h1 style={{ fontSize: 'clamp(36px, 5vw, 56px)', lineHeight: 1.04, letterSpacing: '-0.035em' }}>
                {t.recruiterBanner.title}
              </h1>
              <p className="recruiter-sub" style={{ marginTop: 14, fontSize: 16, maxWidth: '54ch' }}>
                {t.recruiterBanner.subtitle}
              </p>
            </div>

            {currentStudentVisible && (
              <span className="badge badge-violet" style={{ padding: '8px 15px', fontSize: 12.5 }}>
                <Sparkles size={13} /> Demo Student Verified & Listed
              </span>
            )}
          </div>

          {/* Minimal Beats-Style Analytics Strip */}
          <div className="recruiter-metrics-bar">
            <div className="recruiter-metric">
              <div className="recruiter-metric-val">{analytics.total}</div>
              <div className="recruiter-metric-label">{t.recruiterBanner.verifiedPool}</div>
            </div>
            <div className="recruiter-metric">
              <div className="recruiter-metric-val" style={{ color: '#34d399' }}>{analytics.skilled}</div>
              <div className="recruiter-metric-label">{t.recruiterBanner.skilledTalent}</div>
            </div>
            <div className="recruiter-metric">
              <div className="recruiter-metric-val" style={{ color: '#93c5fd' }}>{analytics.avg}%</div>
              <div className="recruiter-metric-label">{t.recruiterBanner.avgScore}</div>
            </div>
            <div className="recruiter-metric">
              <div className="recruiter-metric-val" style={{ color: '#c4b5fd' }}>{analytics.shortlisted}</div>
              <div className="recruiter-metric-label">{t.recruiterBanner.shortlistedCount}</div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Discovery Canvas */}
      <div className="page-container" style={{ paddingTop: 34 }}>
        <div className="stack-lg">
          {/* Sleek Search & Track Filter Controls */}
          <section className="stack-md">
            <div className="row-wrap" style={{ gap: 10 }}>
              <div className="input-search-wrap" style={{ flex: 1, minWidth: 240 }}>
                <Search size={16} />
                <input
                  type="text"
                  className="input-clean recruiter-search-input"
                  placeholder={t.recruiterBanner.searchPlaceholder}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>

              <button
                type="button"
                className={`btn ${filtersOpen || activeFilterCount > 0 ? 'btn-primary' : 'btn-outline-adaptive'}`}
                onClick={() => setFiltersOpen((o) => !o)}
              >
                <SlidersHorizontal size={15} />
                <span>{t.recruiterBanner.moreFilters}{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
              </button>

              <button
                type="button"
                className={`btn ${onlyShortlisted ? 'btn-primary' : 'btn-outline-adaptive'}`}
                onClick={() => setOnlyShortlisted((v) => !v)}
              >
                <Star size={15} fill={onlyShortlisted ? 'currentColor' : 'none'} />
                <span>{t.recruiterBanner.shortlistedBtn} ({state.shortlistedIds.length})</span>
              </button>
            </div>

            {/* Domain Pills */}
            <div className="row-wrap" style={{ gap: 8 }}>
              <button
                type="button"
                className={`recruiter-pill ${domainFilter === 'all' ? 'active' : ''}`}
                onClick={() => setDomainFilter('all')}
              >
                All Tracks
              </button>
              {DOMAINS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className={`recruiter-pill ${domainFilter === d.id ? 'active' : ''}`}
                  onClick={() => setDomainFilter(d.id)}
                >
                  {d.shortName}
                </button>
              ))}
            </div>

            <div className={`accordion-body ${filtersOpen ? 'open' : ''}`}>
              <div className="accordion-inner">
                <div className="recruiter-filter-drawer">
                  <div className="grid-4" style={{ gap: 14 }}>
                    <div>
                      <label className="recruiter-filter-label" htmlFor="f-level">Qualification</label>
                      <select id="f-level" className="select-clean" value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)}>
                        <option value="all">All levels</option>
                        <option value="Skilled">Skilled</option>
                        <option value="Semi-Skilled">Semi-Skilled</option>
                      </select>
                    </div>
                    <div>
                      <label className="recruiter-filter-label" htmlFor="f-skill">Verified Skill</label>
                      <select id="f-skill" className="select-clean" value={skillFilter} onChange={(e) => setSkillFilter(e.target.value)}>
                        <option value="all">All skills</option>
                        {allSkills.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="recruiter-filter-label" htmlFor="f-loc">Location</label>
                      <select id="f-loc" className="select-clean" value={locationFilter} onChange={(e) => setLocationFilter(e.target.value)}>
                        <option value="all">All cities</option>
                        {allLocations.map((loc) => <option key={loc} value={loc}>{loc}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="recruiter-filter-label" htmlFor="min-score">
                        Min Score: <span className="mono">{minScore}%</span>
                      </label>
                      <input
                        id="min-score"
                        type="range"
                        min="0"
                        max="90"
                        step="5"
                        value={minScore}
                        onChange={(e) => setMinScore(Number(e.target.value))}
                        style={{ width: '100%', accentColor: '#2e43d8', marginTop: 10 }}
                      />
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', marginTop: 14 }}>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
                      Reset all filters
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Product-Grade Candidate Showcase Cards */}
          {filtered.length === 0 ? (
            <div className="recruiter-empty">
              <p className="recruiter-sub" style={{ marginBottom: 16 }}>No candidates match your active filters.</p>
              <button type="button" className="btn btn-primary" onClick={clearFilters}>Show all candidates</button>
            </div>
          ) : (
            <div className="grid-2" style={{ gap: 26 }}>
              {filtered.map((cand) => {
                const isShortlisted = state.shortlistedIds.includes(cand.id)
                return (
                  <article
                    key={cand.id}
                    className={`recruiter-card ${cand.isCurrentStudent ? 'featured' : ''}`}
                    onClick={() => setSelectedCandidate(cand)}
                  >
                    {/* Top Row: Large Visual Avatar + Score Badge + Shortlist */}
                    <div className="row-between" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
                      <div style={{ display: 'flex', gap: 18, alignItems: 'center', minWidth: 0 }}>
                        <div className="recruiter-avatar-wrap">
                          <div className="avatar xl" style={{ background: cand.avatarColor }}>
                            {cand.initials}
                          </div>
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div className="row-wrap" style={{ gap: 8 }}>
                            <h2 style={{ fontSize: 21 }}>{cand.name}</h2>
                            {cand.isCurrentStudent && (
                              <span className="badge badge-violet" style={{ fontSize: 10.5 }}>Live Demo</span>
                            )}
                          </div>
                          <div className="recruiter-sub" style={{ fontSize: 14, marginTop: 2 }}>{cand.headline}</div>
                          <div className="recruiter-muted" style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 5, marginTop: 5 }}>
                            <MapPin size={12} /> {[cand.location, cand.backgroundNote].filter(Boolean).join(' · ') || 'Merit-Verified Candidate'}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        className={`recruiter-star-btn ${isShortlisted ? 'active' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          toggleShortlist(cand.id, cand.name)
                        }}
                        aria-label={isShortlisted ? `Remove ${cand.name} from shortlist` : `Shortlist ${cand.name}`}
                        title={isShortlisted ? t.recruiterBanner.shortlistedBtn : t.recruiterBanner.shortlistBtn}
                      >
                        <Star size={17} fill={isShortlisted ? 'currentColor' : 'none'} />
                      </button>
                    </div>

                    {/* Qualification & Verified Domain Pills */}
                    <div className="row-wrap" style={{ gap: 8 }}>
                      <span className={`badge ${cand.qualificationLevel === 'Skilled' ? 'badge-mint-adaptive' : 'badge-violet-adaptive'}`}>
                        {cand.qualificationLevel === 'Skilled' ? <Award size={12} /> : <ShieldCheck size={12} />}
                        {cand.qualificationLevel} · {cand.overallScore}%
                      </span>
                      {cand.verifiedDomains.map((dId) => (
                        <span key={dId} className="badge badge-subtle-adaptive">
                          {getDomainById(dId).shortName} Verified
                        </span>
                      ))}
                    </div>

                    {/* Clean Visual Skill Indicators (Top 3) */}
                    <div className="stack-sm">
                      {cand.skills.slice(0, 3).map((sk) => (
                        <div key={sk.name}>
                          <div className="row-between" style={{ fontSize: 12.5, marginBottom: 4 }}>
                            <span style={{ opacity: 0.88 }}>{sk.name}</span>
                            <span className="mono" style={{ opacity: 0.72 }}>
                              {sk.score !== null ? `${sk.score}%` : 'Pending'}
                            </span>
                          </div>
                          <div className="progress-track">
                            <div
                              className={`progress-fill ${sk.score >= 85 ? 'success' : ''}`}
                              style={{ width: `${sk.score || 0}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="recruiter-card-footer">
                      <span className="recruiter-muted" style={{ fontSize: 12.5 }}>
                        Fundamentals <strong className="mono">{cand.fundamentalsScore}%</strong>
                      </span>
                      <span style={{ fontSize: 13, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5, color: '#93c5fd' }}>
                        {t.recruiterBanner.inspectProfile} <ArrowUpRight size={14} />
                      </span>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* Candidate Inspection Modal */}
      {selectedCandidate && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="cand-modal-title">
          <div className={`modal-panel wide ${state.theme === 'light' ? 'light' : ''}`}>
            <div className="row-between" style={{ alignItems: 'flex-start', marginBottom: 24 }}>
              <div style={{ display: 'flex', gap: 18, alignItems: 'center' }}>
                <div className="avatar xl" style={{ background: selectedCandidate.avatarColor }}>
                  {selectedCandidate.initials}
                </div>
                <div>
                  <h2 id="cand-modal-title" style={{ fontSize: 24 }}>{selectedCandidate.name}</h2>
                  <div style={{ opacity: 0.76, fontSize: 14, marginTop: 2 }}>
                    {[selectedCandidate.headline, selectedCandidate.location].filter(Boolean).join(' · ')}
                  </div>
                  <div className="row-wrap" style={{ marginTop: 10, gap: 8 }}>
                    <span className={`badge ${selectedCandidate.qualificationLevel === 'Skilled' ? 'badge-mint-adaptive' : 'badge-violet-adaptive'}`}>
                      {selectedCandidate.qualificationLevel}
                    </span>
                    <span className="badge badge-subtle-adaptive">Overall {selectedCandidate.overallScore}%</span>
                    <span style={{ fontSize: 12, opacity: 0.62 }}>
                      {selectedCandidate.backgroundNote}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedCandidate(null)}
                aria-label="Close candidate profile"
                style={{ opacity: 0.7 }}
              >
                <X size={20} />
              </button>
            </div>

            <div className="grid-2" style={{ gap: 28, marginBottom: 24 }}>
              <div className="stack-sm">
                <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', opacity: 0.6, marginBottom: 4 }}>
                  Verified Skill Breakdown
                </div>
                {selectedCandidate.skills.map((sk) => (
                  <div key={sk.name}>
                    <div className="row-between" style={{ fontSize: 13.5, marginBottom: 5 }}>
                      <span style={{ fontWeight: 500 }}>{sk.name}</span>
                      <span className="mono" style={{ fontSize: 12.5, opacity: 0.72 }}>
                        {sk.score !== null ? `${sk.score}%` : 'Pending'}
                      </span>
                    </div>
                    <div className="progress-track">
                      <div
                        className={`progress-fill ${sk.score >= 80 ? 'success' : sk.score >= 60 ? '' : 'warning'}`}
                        style={{ width: `${sk.score || 0}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="recruiter-evidence-box">
                <div className="row-between" style={{ alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#93c5fd', textTransform: 'uppercase' }}>
                      Credential (Demo)
                    </div>
                    <div className="mono" style={{ fontSize: 13, marginTop: 4 }}>
                      {selectedCandidate.credentialRef}
                    </div>
                    <div style={{ fontSize: 12, opacity: 0.6, marginTop: 2 }}>
                      Issued {selectedCandidate.issuedDate}
                    </div>
                  </div>
                  <QRBadge value={selectedCandidate.credentialRef} size={72} />
                </div>
                <div style={{ fontSize: 13, opacity: 0.78 }}>
                  {selectedCandidate.availability}
                </div>
                <button
                  type="button"
                  className="btn btn-outline-adaptive btn-sm"
                  onClick={() => copyCandLink(selectedCandidate.credentialRef)}
                >
                  <Copy size={13} /> {t.passport.copyLink}
                </button>
              </div>
            </div>

            <div style={{ marginBottom: 24 }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', opacity: 0.6, marginBottom: 10 }}>
                Verified Evidence & Projects
              </div>
              <div className="stack-sm">
                {selectedCandidate.evidence.map((ev) => (
                  <div key={ev.title} className="recruiter-evidence-item">
                    <div className="row-between">
                      <strong style={{ fontSize: 14 }}>{ev.title}</strong>
                      <span style={{ fontSize: 12, opacity: 0.65 }}>{ev.stack}</span>
                    </div>
                    <p style={{ fontSize: 13, opacity: 0.78, marginTop: 4 }}>{ev.summary}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="row-between" style={{ paddingTop: 18, borderTop: '1px solid rgba(148,163,184,0.16)' }}>
              <span style={{ fontSize: 12, opacity: 0.58 }}>
                Evidence-backed hiring support · Private contact details remain hidden
              </span>
              <div className="row-wrap">
                <button
                  type="button"
                  className={`btn ${state.shortlistedIds.includes(selectedCandidate.id) ? 'btn-primary' : 'btn-primary'}`}
                  onClick={() => toggleShortlist(selectedCandidate.id, selectedCandidate.name)}
                >
                  <Star size={15} fill={state.shortlistedIds.includes(selectedCandidate.id) ? 'currentColor' : 'none'} />
                  <span>
                    {state.shortlistedIds.includes(selectedCandidate.id)
                      ? t.recruiterBanner.shortlistedBtn
                      : t.recruiterBanner.shortlistBtn}
                  </span>
                </button>
                <button type="button" className="btn btn-outline-adaptive" onClick={() => setSelectedCandidate(null)}>
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
