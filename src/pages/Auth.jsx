import React, { useState, useMemo, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import {
  GraduationCap,
  Briefcase,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  ShieldCheck,
  Eye,
  EyeOff,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import {
  validateRegistrationForm,
  validateLoginForm,
} from '../services/authService'

const EMPTY_FORM = {
  name: '',
  email: '',
  password: '',
}

export default function Auth() {
  const { t, authUser, backendStatus, registerUser, loginUser, notify } = useApp()
  const navigate = useNavigate()
  const location = useLocation()

  const [selectedRole, setSelectedRole] = useState(null) // null | 'student' | 'recruiter'
  const [authTab, setAuthTab] = useState('login') // 'login' | 'register'
  const [form, setForm] = useState(EMPTY_FORM)
  const [touched, setTouched] = useState({})
  const [showPw, setShowPw] = useState(false)
  const [serverError, setServerError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // If already logged in and visiting /auth, redirect by role
  useEffect(() => {
    if (authUser) {
      navigate(authUser.role === 'recruiter' ? '/explore-talent' : '/overview', { replace: true })
    }
  }, [authUser, navigate])

  const supabaseConnected = Boolean(backendStatus?.supabaseConnected)
  const dbOnline = Boolean(backendStatus?.online && backendStatus?.databaseConnected)
  const statusNotice = !backendStatus?.checked || !backendStatus?.online
    ? t.auth.backendOfflineNotice
    : supabaseConnected
    ? t.auth.backendAuthNotice
    : t.auth.demoAuthNotice

  const validationErrors = useMemo(() => {
    if (!selectedRole) return {}
    if (authTab === 'login') return validateLoginForm(form)
    return validateRegistrationForm(selectedRole, form)
  }, [selectedRole, authTab, form])

  const isFormValid = Object.keys(validationErrors).length === 0

  const chooseRole = (role) => {
    setSelectedRole(role)
    setAuthTab('login')
    setForm(EMPTY_FORM)
    setTouched({})
    setServerError('')
  }

  const switchTab = (tab) => {
    setAuthTab(tab)
    setTouched({})
    setServerError('')
  }

  const updateField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }))
    setTouched((prev) => ({ ...prev, [field]: true }))
    setServerError('')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!selectedRole) return

    // Touch all visible fields so any invalid message shows clearly
    const allFields =
      authTab === 'login'
        ? ['email', 'password']
        : ['name', 'email', 'password']

    const touchedAll = {}
    allFields.forEach((f) => {
      touchedAll[f] = true
    })
    setTouched(touchedAll)

    if (!isFormValid) return

    setSubmitting(true)
    setServerError('')

    try {
      if (authTab === 'register') {
        const res = await registerUser(selectedRole, form)
        if (!res.ok) {
          if (res.code === 'EMAIL_EXISTS') setServerError(t.auth.errEmailExists)
          else setServerError(res.message || t.auth.errPasswordShort)
          return
        }
        if (res.authenticated && res.user) {
          notify(t.auth.registeredAndSignedIn, 'success')
          navigate(res.user.role === 'recruiter' ? '/explore-talent' : '/overview', { replace: true })
          return
        }
        notify(t.auth.registeredSuccess, 'success')
        setAuthTab('login')
        setForm((prev) => ({
          ...EMPTY_FORM,
          email: prev.email,
        }))
        setTouched({})
      } else {
        const res = await loginUser(selectedRole, form)
        if (!res.ok) {
          if (res.code === 'ROLE_MISMATCH') setServerError(t.auth.errRoleMismatch)
          else if (res.code === 'INVALID_CREDENTIALS') setServerError(t.auth.errInvalidCredentials)
          else setServerError(res.message || t.auth.errInvalidCredentials)
          return
        }
        const params = new URLSearchParams(location.search)
        const nextPath = params.get('next')
        const defaultHome = res.user.role === 'recruiter' ? '/explore-talent' : '/overview'
        // Ensure next path matches role permissions
        const canVisitNext =
          nextPath &&
          ((res.user.role === 'recruiter' && nextPath === '/explore-talent') ||
            (res.user.role === 'student' && nextPath !== '/explore-talent'))
        navigate(canVisitNext ? nextPath : defaultHome, { replace: true })
      }
    } finally {
      setSubmitting(false)
    }
  }

  const renderError = (field) => {
    const errKey = validationErrors[field]
    if (!touched[field] || !errKey) return null
    return (
      <div className="field-error" role="alert">
        <AlertCircle size={13} />
        <span>{t.auth[errKey] || errKey}</span>
      </div>
    )
  }

  return (
    <div className="page-container narrow" style={{ paddingTop: 48 }}>
      {/* STEP 1: MANDATORY ROLE SELECTION */}
      {!selectedRole ? (
        <div className="stack-xl page-transition">
          <div style={{ textAlign: 'center' }}>
            <div className="landing-eyebrow" style={{ marginBottom: 10 }}>
              {t.auth.chooseRoleEyebrow}
            </div>
            <h1 style={{ fontSize: 'clamp(32px, 4.5vw, 48px)', lineHeight: 1.08 }}>
              {t.auth.chooseRoleTitle}
            </h1>
            <p className="auth-subtext" style={{ marginTop: 12, fontSize: 16 }}>
              {t.auth.chooseRoleSub}
            </p>
          </div>

          <div className="grid-2" style={{ gap: 24 }}>
            <button
              type="button"
              className="role-portal-card student"
              onClick={() => chooseRole('student')}
            >
              <div className="role-portal-icon">
                <GraduationCap size={28} />
              </div>
              <h2 style={{ fontSize: 26, marginTop: 18 }}>{t.auth.studentCardTitle}</h2>
              <p className="role-portal-desc">{t.auth.studentCardDesc}</p>
              <div className="role-portal-cta">
                <span>{t.auth.continueAsStudent}</span>
                <ArrowRight size={17} />
              </div>
            </button>

            <button
              type="button"
              className="role-portal-card recruiter"
              onClick={() => chooseRole('recruiter')}
            >
              <div className="role-portal-icon recruiter">
                <Briefcase size={28} />
              </div>
              <h2 style={{ fontSize: 26, marginTop: 18 }}>{t.auth.recruiterCardTitle}</h2>
              <p className="role-portal-desc">{t.auth.recruiterCardDesc}</p>
              <div className="role-portal-cta">
                <span>{t.auth.continueAsRecruiter}</span>
                <ArrowRight size={17} />
              </div>
            </button>
          </div>

          {/* Transparent Auth Mode Notice */}
          <div className="auth-notice-box">
            <ShieldCheck size={16} style={{ flexShrink: 0 }} />
            <span>{statusNotice}</span>
          </div>
        </div>
      ) : (
        /* STEP 2: ROLE-SPECIFIC LOGIN & REGISTRATION */
        <div className="stack-lg page-transition" style={{ maxWidth: 540, margin: '0 auto' }}>
          <div className="row-between">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setSelectedRole(null)}
            >
              <ArrowLeft size={15} />
              <span>{t.auth.changeRole}</span>
            </button>

            <span className={`badge ${selectedRole === 'recruiter' ? 'badge-violet' : 'badge-mint'}`}>
              {selectedRole === 'recruiter' ? t.auth.recruiterCardTitle : t.auth.studentCardTitle}
            </span>
          </div>

          <div className="auth-panel">
            <div style={{ marginBottom: 24 }}>
              <h1 style={{ fontSize: 28 }}>
                {selectedRole === 'student'
                  ? authTab === 'login'
                    ? t.auth.studentLoginTitle
                    : t.auth.studentRegisterTitle
                  : authTab === 'login'
                  ? t.auth.recruiterLoginTitle
                  : t.auth.recruiterRegisterTitle}
              </h1>
              {authTab === 'register' && (
                <p className="auth-subtext" style={{ fontSize: 13.5, marginTop: 6 }}>
                  {selectedRole === 'recruiter' ? t.auth.recruiterRegisterSub : t.auth.studentRegisterSub}
                </p>
              )}

              {/* Login / Register Toggle */}
              <div className="auth-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={authTab === 'login'}
                  className={`auth-tab ${authTab === 'login' ? 'active' : ''}`}
                  onClick={() => switchTab('login')}
                >
                  {t.auth.loginTab}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authTab === 'register'}
                  className={`auth-tab ${authTab === 'register' ? 'active' : ''}`}
                  onClick={() => switchTab('register')}
                >
                  {t.auth.registerTab}
                </button>
              </div>
            </div>

            {serverError && (
              <div className="auth-alert-error" role="alert">
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{serverError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="stack-md" noValidate>
              {authTab === 'register' && (
                <div>
                  <label className="auth-label" htmlFor="auth-name">
                    {t.auth.fullName} <span style={{ opacity: 0.6, fontWeight: 400 }}>({t.auth.requiredTag})</span>
                  </label>
                  <input
                    id="auth-name"
                    className="input-clean"
                    value={form.name}
                    onChange={(e) => updateField('name', e.target.value)}
                    onBlur={() => setTouched((p) => ({ ...p, name: true }))}
                    placeholder={t.auth.fullName}
                  />
                  {renderError('name')}
                </div>
              )}

              <div>
                <label className="auth-label" htmlFor="auth-email">
                  {t.auth.email}{' '}
                  <span style={{ opacity: 0.6, fontWeight: 400 }}>({t.auth.requiredTag})</span>
                </label>
                <input
                  id="auth-email"
                  type="email"
                  className="input-clean"
                  value={form.email}
                  onChange={(e) => updateField('email', e.target.value)}
                  onBlur={() => setTouched((p) => ({ ...p, email: true }))}
                  placeholder="student123@gmail.com"
                />
                {renderError('email')}
              </div>

              <div>
                <label className="auth-label" htmlFor="auth-pw">
                  {authTab === 'register' ? t.auth.createPassword : t.auth.password}{' '}
                  <span style={{ opacity: 0.6, fontWeight: 400 }}>({t.auth.requiredTag})</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    id="auth-pw"
                    type={showPw ? 'text' : 'password'}
                    className="input-clean"
                    style={{ paddingRight: 42 }}
                    value={form.password}
                    onChange={(e) => updateField('password', e.target.value)}
                    onBlur={() => setTouched((p) => ({ ...p, password: true }))}
                    placeholder="••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((s) => !s)}
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    style={{
                      position: 'absolute',
                      right: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      opacity: 0.65,
                    }}
                  >
                    {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {renderError('password')}

                {authTab === 'register' && (
                  <div style={{ fontSize: 12.5, opacity: 0.68, marginTop: 6 }}>
                    {t.auth.pwMin6Hint}
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="btn btn-primary btn-lg"
                style={{ width: '100%', marginTop: 6 }}
                disabled={!isFormValid || submitting}
              >
                <span>{authTab === 'login' ? t.auth.submitLogin : t.auth.submitRegister}</span>
                <ArrowRight size={16} />
              </button>
            </form>
          </div>

          <div className="auth-notice-box">
            <ShieldCheck size={15} style={{ flexShrink: 0 }} />
            <span>
              {statusNotice}
              {backendStatus?.checked && backendStatus?.online && !dbOnline && backendStatus?.databaseError
                ? ` (${backendStatus.databaseError})`
                : ''}
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
