// Centralized FastAPI HTTP client with Bearer token attachment

const TOKEN_KEY = 'veriskill_access_token_v1'
const ENV = (typeof import.meta !== 'undefined' && import.meta.env) || {}
const API_BASE = (ENV.VITE_API_BASE_URL || ENV.VITE_AUTH_API_URL || '').replace(/\/+$/, '')

export function getApiUrl(path) {
  const normalized = path.startsWith('/') ? path : `/${path}`
  return `${API_BASE}${normalized}`
}

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || ''
  } catch {
    return ''
  }
}

export function setStoredToken(token) {
  try {
    if (!token) {
      localStorage.removeItem(TOKEN_KEY)
    } else {
      localStorage.setItem(TOKEN_KEY, token)
    }
  } catch {
    // ignore storage limits
  }
}

export async function apiRequest(path, options = {}) {
  const token = getStoredToken()
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  }
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`
  }

  let response
  try {
    response = await fetch(getApiUrl(path), {
      ...options,
      headers,
    })
  } catch {
    const err = new Error('Unable to reach backend API server. Ensure FastAPI is running on port 8000.')
    err.status = 0
    err.code = 'NETWORK_ERROR'
    throw err
  }

  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const detail = Array.isArray(data?.detail)
      ? data.detail.map((d) => d.msg || String(d)).join(', ')
      : data?.detail || data?.message || `Request failed (${response.status})`
    const err = new Error(detail)
    err.status = response.status
    err.data = data
    throw err
  }

  return data
}
