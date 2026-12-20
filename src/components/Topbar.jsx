import React, { useState, useEffect, useRef } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  Menu,
  X,
  Languages,
  Sparkles,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Award,
  Briefcase,
  Sun,
  Moon,
  LogOut,
  LogIn,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import { LANGUAGE_OPTIONS } from '../data/translations'

export default function Topbar({ isLight }) {
  const {
    t,
    state,
    authUser,
    setSetting,
    toggleTheme,
    logoutUser,
    quickDemoLogin,
    resetJourney,
    simulateFailRound1,
    simulatePassRound1,
    simulatePassRound2,
  } = useApp()

  const location = useLocation()
  const navigate = useNavigate()
  const [demoOpen, setDemoOpen] = useState(false)
  const [langOpen, setLangOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const demoRef = useRef(null)
  const langRef = useRef(null)

  const isLanding = location.pathname === '/'
  const isAuth = location.pathname === '/auth'
  const isRecruiterRoute = location.pathname === '/explore-talent'
  const isRecruiterUser = authUser?.role === 'recruiter'

  useEffect(() => {
    const onDocClick = (e) => {
      if (demoRef.current && !demoRef.current.contains(e.target)) setDemoOpen(false)
      if (langRef.current && !langRef.current.contains(e.target)) setLangOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  const studentLinks = [
    { to: '/overview', label: t.nav.overview },
    { to: '/assessments', label: t.nav.assessments },
    { to: '/skill-intelligence', label: t.nav.intelligence },
    { to: '/learning-roadmap', label: t.nav.roadmap },
    { to: '/skill-passport', label: t.nav.passport },
  ]

  const runDemoAction = async (fn, path) => {
    await fn()
    setDemoOpen(false)
    navigate(path)
  }

  const currentLang = LANGUAGE_OPTIONS.find((l) => l.code === state.language) || LANGUAGE_OPTIONS[0]

  const handleSignOut = async () => {
    await logoutUser()
    navigate('/auth')
  }

  const initials = authUser
    ? authUser.name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0].toUpperCase())
        .join('')
    : state.profile.initials

  return (
    <>
      <header className={`top-nav no-print ${isLight ? 'is-light' : ''}`}>
        <div className="row-wrap" style={{ gap: 12 }}>
          <button
            type="button"
            className="mobile-nav-btn"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X size={17} /> : <Menu size={17} />}
          </button>

          <NavLink to="/" className="brand-link">
            <span className="brand-dot" aria-hidden="true">V</span>
            <span>{t.brandName}</span>
          </NavLink>
        </div>

        {/* Role-aware Center Links */}
        {!isLanding && !isAuth && authUser?.role === 'student' && (
          <nav className="nav-links" aria-label="Student navigation">
            {studentLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) => `nav-pill ${isActive ? 'active' : ''}`}
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
        )}

        {!isLanding && !isAuth && isRecruiterUser && (
          <nav className="nav-links" aria-label="Recruiter navigation">
            <NavLink
              to="/explore-talent"
              className={({ isActive }) => `nav-pill ${isActive ? 'active' : ''}`}
            >
              {t.nav.talent}
            </NavLink>
            <NavLink
              to="/settings"
              className={({ isActive }) => `nav-pill ${isActive ? 'active' : ''}`}
            >
              {t.nav.settings}
            </NavLink>
          </nav>
        )}

        <div className="nav-actions">
          {/* Theme Switcher */}
          <button
            type="button"
            className="nav-switch-pill"
            onClick={toggleTheme}
            title={state.theme === 'dark' ? t.theme.light : t.theme.dark}
            aria-label={`Switch to ${state.theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            {state.theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            <span className="hide-xs">{state.theme === 'dark' ? t.theme.light : t.theme.dark}</span>
          </button>

          {/* Language Selector (EN / HI / KN) */}
          <div className="popover-anchor" ref={langRef}>
            <button
              type="button"
              className="nav-switch-pill"
              onClick={() => setLangOpen((o) => !o)}
              aria-expanded={langOpen}
              aria-haspopup="menu"
              title="Language (English / Hindi / Kannada)"
            >
              <Languages size={14} />
              <span className="hide-xs">{currentLang.native}</span>
            </button>

            {langOpen && (
              <div className="demo-popover" style={{ width: 170 }} role="menu">
                <div className="demo-popover-header">{t.settings.language}</div>
                {LANGUAGE_OPTIONS.map((lang) => (
                  <button
                    key={lang.code}
                    type="button"
                    className={`demo-popover-item ${state.language === lang.code ? 'selected-lang' : ''}`}
                    onClick={() => {
                      setSetting('language', lang.code)
                      setLangOpen(false)
                    }}
                  >
                    <span style={{ flex: 1 }}>{lang.label}</span>
                    {state.language === lang.code && <CheckCircle2 size={14} color="#34d399" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Demo Controls Menu */}
          <div className="popover-anchor" ref={demoRef}>
            <button
              type="button"
              className="nav-switch-pill"
              onClick={() => setDemoOpen((o) => !o)}
              aria-expanded={demoOpen}
              aria-haspopup="menu"
            >
              <Sparkles size={13} />
              <span className="hide-xs">Demo</span>
            </button>

            {demoOpen && (
              <div className="demo-popover" role="menu">
                <div className="demo-popover-header">{t.demoHelper.label}</div>
                <button
                  type="button"
                  className="demo-popover-item"
                  onClick={() => runDemoAction(simulateFailRound1, '/assessments')}
                >
                  <XCircle size={15} color="#fb7185" />
                  <span>{t.demoHelper.simFail}</span>
                </button>
                <button
                  type="button"
                  className="demo-popover-item"
                  onClick={() => runDemoAction(simulatePassRound1, '/assessments')}
                >
                  <CheckCircle2 size={15} color="#38bdf8" />
                  <span>{t.demoHelper.simPassR1}</span>
                </button>
                <button
                  type="button"
                  className="demo-popover-item"
                  onClick={() => runDemoAction(simulatePassRound2, '/skill-passport')}
                >
                  <Award size={15} color="#34d399" />
                  <span>{t.demoHelper.simPassR2}</span>
                </button>
                <button
                  type="button"
                  className="demo-popover-item"
                  onClick={() => runDemoAction(() => quickDemoLogin('recruiter'), '/explore-talent')}
                >
                  <Briefcase size={15} color="#c4b5fd" />
                  <span>{t.demoHelper.simRecruiter}</span>
                </button>
                <div style={{ height: 1, background: 'rgba(255,255,255,0.1)', margin: '5px 8px' }} />
                <button
                  type="button"
                  className="demo-popover-item danger"
                  onClick={() => runDemoAction(resetJourney, authUser?.role === 'recruiter' ? '/explore-talent' : '/overview')}
                >
                  <RotateCcw size={14} />
                  <span>{t.demoHelper.reset}</span>
                </button>
              </div>
            )}
          </div>

          {/* Auth Action / Profile Circle */}
          {authUser ? (
            <>
              <button
                type="button"
                className="nav-avatar-btn"
                onClick={() => navigate('/settings')}
                title={`${authUser.name} (${authUser.role})`}
                aria-label="Profile and Settings"
              >
                {initials}
              </button>
              <button
                type="button"
                className="nav-switch-pill"
                onClick={handleSignOut}
                title={t.nav.signOut}
              >
                <LogOut size={14} />
                <span className="hide-xs">{t.nav.signOut}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              className="nav-switch-pill"
              onClick={() => navigate('/auth')}
            >
              <LogIn size={14} />
              <span>{t.nav.signIn}</span>
            </button>
          )}
        </div>
      </header>

      {/* Mobile Fullscreen Menu */}
      {mobileOpen && (
        <div className="mobile-drawer no-print">
          <NavLink to="/" className={({ isActive }) => `mobile-drawer-link ${isActive ? 'active' : ''}`}>
            {t.nav.home}
          </NavLink>
          {!authUser && (
            <NavLink to="/auth" className={({ isActive }) => `mobile-drawer-link ${isActive ? 'active' : ''}`}>
              {t.nav.signIn}
            </NavLink>
          )}
          {authUser?.role === 'student' &&
            studentLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) => `mobile-drawer-link ${isActive ? 'active' : ''}`}
              >
                {link.label}
              </NavLink>
            ))}
          {isRecruiterUser && (
            <NavLink to="/explore-talent" className={({ isActive }) => `mobile-drawer-link ${isActive ? 'active' : ''}`}>
              {t.nav.talent}
            </NavLink>
          )}
          {authUser && (
            <NavLink to="/settings" className={({ isActive }) => `mobile-drawer-link ${isActive ? 'active' : ''}`}>
              {t.nav.settings}
            </NavLink>
          )}
          {isRecruiterRoute && !authUser && (
            <NavLink to="/auth" className="mobile-drawer-link">
              {t.nav.signIn}
            </NavLink>
          )}
        </div>
      )}
    </>
  )
}
