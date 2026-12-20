import { apiRequest, getStoredToken, setStoredToken } from './apiClient.js'

const SESSION_KEY = 'veriskill_auth_session_v1'

export const isBackendAuthConfigured = () => true

export function validateName(name) {
  const trimmed = (name || '').trim()
  if (!trimmed) return 'errNameRequired'
  if (trimmed.length < 2) return 'errNameShort'
  return ''
}

export function validateEmail(email) {
  const trimmed = (email || '').trim().toLowerCase()
  if (!trimmed) return 'errEmailRequired'
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
  if (!emailRegex.test(trimmed)) return 'errEmailInvalid'
  return ''
}

export function getPasswordChecks(password = '') {
  return {
    minLength: (password || '').length >= 6,
  }
}

export function validatePassword(password) {
  if (!password) return 'errPasswordRequired'
  if (password.length < 6) return 'errPasswordShort'
  return ''
}

export function validatePhone(phone) {
  const cleaned = (phone || '').replace(/[\s\-()]/g, '')
  if (!cleaned) return ''
  if (!/^\+?[1-9]\d{9,14}$/.test(cleaned)) return 'errPhoneInvalid'
  return ''
}

export function validateRequiredField(val, errKey) {
  if (!(val || '').trim()) return errKey
  return ''
}

export function validateRegistrationForm(role, form) {
  const errors = {}
  const nameErr = validateName(form.name)
  if (nameErr) errors.name = nameErr

  const emailErr = validateEmail(form.email)
  if (emailErr) errors.email = emailErr

  const passErr = validatePassword(form.password)
  if (passErr) errors.password = passErr

  if (form.phone && form.phone.trim()) {
    const phoneErr = validatePhone(form.phone)
    if (phoneErr) errors.phone = phoneErr
  }

  return errors
}

export function validateLoginForm(form) {
  const errors = {}
  const emailErr = validateEmail(form.email)
  if (emailErr) errors.email = emailErr
  if (!form.password) errors.password = 'errPasswordRequired'
  return errors
}

export function loadStoredSession() {
  try {
    const token = getStoredToken()
    if (!token) return null
    const raw = localStorage.getItem(SESSION_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function saveStoredSession(user, accessToken) {
  try {
    if (!user) {
      localStorage.removeItem(SESSION_KEY)
      setStoredToken('')
      return
    }
    if (accessToken) {
      setStoredToken(accessToken)
    }
    const safeSession = {
      id: user.id,
      role: user.role,
      name: user.name,
      email: user.email,
      company: user.company || '',
      designation: user.designation || '',
      authMode: user.authMode || 'backend-api',
      signedInAt: user.signedInAt || new Date().toISOString(),
    }
    localStorage.setItem(SESSION_KEY, JSON.stringify(safeSession))
  } catch {
    // ignore
  }
}

export async function registerAccount(role, form) {
  const errors = validateRegistrationForm(role, form)
  if (Object.keys(errors).length > 0) {
    return { ok: false, errors, code: 'VALIDATION_ERROR' }
  }

  try {
    const payload = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        role,
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
      }),
    })
    if (payload.access_token && payload.user) {
      saveStoredSession(payload.user, payload.access_token)
    }
    return { ok: true, user: payload.user, authenticated: Boolean(payload.access_token) }
  } catch (err) {
    if (err.status === 409) {
      return { ok: false, code: 'EMAIL_EXISTS', message: err.message }
    }
    return { ok: false, code: err.code || 'API_ERROR', message: err.message }
  }
}

export async function loginAccount(role, form) {
  const errors = validateLoginForm(form)
  if (Object.keys(errors).length > 0) {
    return { ok: false, errors, code: 'VALIDATION_ERROR' }
  }

  try {
    const payload = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        role,
        email: form.email.trim().toLowerCase(),
        password: form.password,
      }),
    })
    saveStoredSession(payload.user, payload.access_token)
    return { ok: true, user: payload.user }
  } catch (err) {
    if (err.status === 403 && String(err.message).includes('ROLE_MISMATCH')) {
      return { ok: false, code: 'ROLE_MISMATCH', message: err.message }
    }
    if (err.status === 401) {
      return { ok: false, code: 'INVALID_CREDENTIALS', message: err.message }
    }
    return { ok: false, code: err.code || 'API_ERROR', message: err.message }
  }
}

export async function demoLoginAccount(role) {
  const payload = await apiRequest('/api/auth/demo-login', {
    method: 'POST',
    body: JSON.stringify({ role }),
  })
  saveStoredSession(payload.user, payload.access_token)
  return payload.user
}

export async function fetchCurrentUser() {
  const payload = await apiRequest('/api/auth/me')
  if (payload?.user) {
    saveStoredSession(payload.user)
  }
  return payload?.user || null
}

export async function logoutAccount() {
  try {
    await apiRequest('/api/auth/logout', { method: 'POST' })
  } catch {
    // clear local session regardless
  }
  saveStoredSession(null, '')
}
