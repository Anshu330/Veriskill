import React, { useState, useEffect } from 'react'
import { Save, RotateCcw, Sun, Moon, ShieldCheck } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { LANGUAGE_OPTIONS } from '../data/translations'

export default function ProfileSettings() {
  const { t, state, authUser, updateProfile, setSetting, resetJourney } = useApp()
  const isRecruiter = authUser?.role === 'recruiter'
  const isLight = state.theme === 'light'

  const [form, setForm] = useState({
    name: authUser?.name || state.profile.name || '',
    email: authUser?.email || state.profile.email || '',
    phone: authUser?.phone ?? state.profile.phone ?? '',
    location: authUser?.location ?? state.profile.location ?? '',
    headline: state.profile.headline ?? '',
    college: state.profile.college ?? '',
    availability: state.profile.availability ?? '',
    company: authUser?.company ?? state.profile.company ?? '',
    designation: authUser?.designation ?? state.profile.designation ?? '',
  })

  useEffect(() => {
    setForm({
      name: authUser?.name || state.profile.name || '',
      email: authUser?.email || state.profile.email || '',
      phone: authUser?.phone ?? state.profile.phone ?? '',
      location: authUser?.location ?? state.profile.location ?? '',
      headline: state.profile.headline ?? '',
      college: state.profile.college ?? '',
      availability: state.profile.availability ?? '',
      company: authUser?.company ?? state.profile.company ?? '',
      designation: authUser?.designation ?? state.profile.designation ?? '',
    })
  }, [authUser, state.profile])

  const handleSave = (e) => {
    e.preventDefault()
    if (!form.name.trim()) return
    updateProfile({
      name: form.name.trim(),
      phone: form.phone.trim(),
      location: form.location.trim(),
      headline: form.headline.trim(),
      college: form.college.trim(),
      availability: form.availability,
      company: form.company.trim(),
      designation: form.designation.trim(),
    })
  }

  return (
    <div className="page-container">
      <div className="stack-xl">
        <div>
          <h1 style={{ fontSize: 34 }}>{t.settings.title}</h1>
          <p className="settings-muted" style={{ marginTop: 6 }}>
            {t.settings.subtitle}
          </p>
        </div>

        <div className="grid-2" style={{ gap: 48, alignItems: 'start' }}>
          {/* User-Controlled Profile Form */}
          <form onSubmit={handleSave} className="stack-md">
            <div className="row-between" style={{ marginBottom: 4 }}>
              <div className="row-wrap" style={{ gap: 14 }}>
                <div className="avatar lg" style={{ background: 'linear-gradient(135deg, #2e43d8, #7c3aed)' }}>
                  {state.profile.initials}
                </div>
                <div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 600 }}>
                    {authUser?.name || state.profile.name || t.settings.fullName}
                  </div>
                  <div className="mono settings-subtle" style={{ fontSize: 12 }}>
                    {isRecruiter
                      ? [authUser?.company || form.company || 'Recruiter', authUser?.designation || form.designation]
                          .filter(Boolean)
                          .join(' · ')
                      : state.profile.candidateCode || 'Student'}
                  </div>
                </div>
              </div>
            </div>

            <div className="proctor-info-box" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '12px 14px' }}>
              <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span className="settings-muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                {t.settings.privacyConsentNote}
              </span>
            </div>

            <div>
              <label className="settings-label" htmlFor="prof-name">
                {t.settings.fullName} <span style={{ opacity: 0.6, fontWeight: 400 }}>({t.settings.requiredTag})</span>
              </label>
              <input
                id="prof-name"
                className="input-clean"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                minLength={2}
                required
              />
            </div>

            <div className="grid-2" style={{ gap: 14 }}>
              <div>
                <label className="settings-label" htmlFor="prof-email">{t.settings.email}</label>
                <input
                  id="prof-email"
                  type="email"
                  className="input-clean"
                  value={form.email}
                  disabled
                  style={{ opacity: 0.72, cursor: 'not-allowed' }}
                />
              </div>
              <div>
                <label className="settings-label" htmlFor="prof-phone">
                  {t.settings.phone} <span style={{ opacity: 0.6, fontWeight: 400 }}>({t.settings.optionalTag})</span>
                </label>
                <input
                  id="prof-phone"
                  type="tel"
                  className="input-clean"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+91 9876543210"
                />
              </div>
            </div>

            <div>
              <label className="settings-label" htmlFor="prof-location">
                {t.settings.location} <span style={{ opacity: 0.6, fontWeight: 400 }}>({t.settings.optionalTag})</span>
              </label>
              <input
                id="prof-location"
                className="input-clean"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="City, State"
              />
            </div>

            {isRecruiter ? (
              <div className="grid-2" style={{ gap: 14 }}>
                <div>
                  <label className="settings-label" htmlFor="prof-company">
                    {t.settings.company} <span style={{ opacity: 0.6, fontWeight: 400 }}>({t.settings.optionalTag})</span>
                  </label>
                  <input
                    id="prof-company"
                    className="input-clean"
                    value={form.company}
                    onChange={(e) => setForm({ ...form, company: e.target.value })}
                    placeholder="Company name"
                  />
                </div>
                <div>
                  <label className="settings-label" htmlFor="prof-designation">
                    {t.settings.designation} <span style={{ opacity: 0.6, fontWeight: 400 }}>({t.settings.optionalTag})</span>
                  </label>
                  <input
                    id="prof-designation"
                    className="input-clean"
                    value={form.designation}
                    onChange={(e) => setForm({ ...form, designation: e.target.value })}
                    placeholder="Talent Partner"
                  />
                </div>
              </div>
            ) : (
              <>
                <div>
                  <label className="settings-label" htmlFor="prof-headline">
                    {t.settings.targetRole} <span style={{ opacity: 0.6, fontWeight: 400 }}>({t.settings.optionalTag})</span>
                  </label>
                  <input
                    id="prof-headline"
                    className="input-clean"
                    value={form.headline}
                    onChange={(e) => setForm({ ...form, headline: e.target.value })}
                    placeholder="e.g. Full-Stack Developer"
                  />
                </div>

                <div>
                  <label className="settings-label" htmlFor="prof-college">
                    {t.settings.college} <span style={{ opacity: 0.6, fontWeight: 400 }}>({t.settings.optionalTag})</span>
                  </label>
                  <input
                    id="prof-college"
                    className="input-clean"
                    value={form.college}
                    onChange={(e) => setForm({ ...form, college: e.target.value })}
                    placeholder="Your college or university"
                  />
                </div>

                <div>
                  <label className="settings-label" htmlFor="prof-avail">
                    {t.settings.availability} <span style={{ opacity: 0.6, fontWeight: 400 }}>({t.settings.optionalTag})</span>
                  </label>
                  <select
                    id="prof-avail"
                    className="select-clean"
                    value={form.availability}
                    onChange={(e) => setForm({ ...form, availability: e.target.value })}
                  >
                    <option value="">{t.settings.notSetOption}</option>
                    <option value="Open to Internships & Full-Time">Open to Internships & Full-Time</option>
                    <option value="Available Immediately">Available Immediately</option>
                    <option value="Open to Remote Roles">Open to Remote Roles</option>
                    <option value="Exploring Apprenticeships">Exploring Apprenticeships</option>
                  </select>
                </div>
              </>
            )}

            <div style={{ paddingTop: 6 }}>
              <button type="submit" className="btn btn-primary">
                <Save size={15} /> {t.settings.saveProfile}
              </button>
            </div>
          </form>

          {/* Hairline-Divided Preferences */}
          <div className="stack-sm">
            {/* Theme Mode Switcher */}
            <div className="settings-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: 15 }}>{t.theme.label}</div>
                <div className="settings-muted" style={{ fontSize: 13, marginTop: 2 }}>
                  {t.theme.desc}
                </div>
              </div>
              <div className="row-wrap" style={{ gap: 6 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${state.theme === 'dark' ? 'btn-primary' : 'btn-outline-adaptive'}`}
                  onClick={() => setSetting('theme', 'dark')}
                >
                  <Moon size={13} /> {t.theme.dark}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${state.theme === 'light' ? 'btn-primary' : 'btn-outline-adaptive'}`}
                  onClick={() => setSetting('theme', 'light')}
                >
                  <Sun size={13} /> {t.theme.light}
                </button>
              </div>
            </div>

            {/* Multilingual Selector (EN / HI / KN) */}
            <div className="settings-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: 15 }}>{t.settings.language}</div>
                <div className="settings-muted" style={{ fontSize: 13, marginTop: 2 }}>
                  {t.settings.languageDesc}
                </div>
              </div>
              <div className="row-wrap" style={{ gap: 6 }}>
                {LANGUAGE_OPTIONS.map((lang) => (
                  <button
                    key={lang.code}
                    type="button"
                    className={`btn btn-sm ${state.language === lang.code ? 'btn-primary' : 'btn-outline-adaptive'}`}
                    onClick={() => setSetting('language', lang.code)}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>
            </div>

            {!isRecruiter && (
              <div className="settings-row">
                <div>
                  <div style={{ fontWeight: 600, fontSize: 15 }}>{t.settings.blindMode}</div>
                  <div className="settings-muted" style={{ fontSize: 13, marginTop: 2 }}>
                    {t.settings.blindModeDesc}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={state.profile.collegeBlindMode}
                  className={`switch ${state.profile.collegeBlindMode ? 'on' : ''} ${isLight ? 'light' : ''}`}
                  onClick={() => updateProfile({ collegeBlindMode: !state.profile.collegeBlindMode })}
                  aria-label="Toggle college-blind mode"
                >
                  <span className="switch-thumb" />
                </button>
              </div>
            )}

            <div className="settings-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: 15 }}>{t.settings.lowBandwidth}</div>
                <div className="settings-muted" style={{ fontSize: 13, marginTop: 2 }}>
                  {t.settings.lowBandwidthDesc}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={state.lowBandwidth}
                className={`switch ${state.lowBandwidth ? 'on' : ''} ${isLight ? 'light' : ''}`}
                onClick={() => setSetting('lowBandwidth', !state.lowBandwidth)}
                aria-label="Toggle low-bandwidth mode"
              >
                <span className="switch-thumb" />
              </button>
            </div>

            {!isRecruiter && (
              <>
                <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
                  <div className="row-between">
                    <div style={{ fontWeight: 600, fontSize: 15 }}>{t.settings.passThreshold}</div>
                    <span className="badge badge-violet-adaptive mono">{state.passThreshold}%</span>
                  </div>
                  <input
                    type="range"
                    min="50"
                    max="85"
                    step="5"
                    value={state.passThreshold}
                    onChange={(e) => setSetting('passThreshold', Number(e.target.value))}
                    style={{ width: '100%', accentColor: '#2e43d8' }}
                    aria-label="Pass threshold percentage"
                  />
                </div>

                <div className="settings-row" style={{ borderBottom: 'none' }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 15 }}>{t.settings.resetDemo}</div>
                    <div className="settings-muted" style={{ fontSize: 13, marginTop: 2 }}>
                      {t.settings.resetDesc}
                    </div>
                  </div>
                  <button type="button" className="btn btn-outline-adaptive btn-sm" onClick={resetJourney}>
                    <RotateCcw size={13} /> {t.settings.resetBtn}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
