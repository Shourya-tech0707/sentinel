/*
  Centralized native fetch client for SENTINEL FastAPI integration.
  - Sends HttpOnly session cookies automatically via credentials: 'include'.
  - Reads the readable `sentinel_csrf` cookie (never the HttpOnly session cookie)
    and attaches `X-CSRF-Token` on state-changing requests.
  - Never stores tokens or passwords in localStorage/sessionStorage.
  - Maps HTTP 401/403/404/409/422/429/503 and network/timeout errors cleanly.
*/

const API_BASE_URL = (import.meta.env?.VITE_API_BASE_URL || '/api').replace(/\/+$/, '')
const REQUEST_TIMEOUT_MS = 12000
const CSRF_COOKIE_NAME = 'sentinel_csrf'
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'UNKNOWN', detail = null, isNetwork = false } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.detail = detail
    this.isNetwork = isNetwork
  }
}

function readCookie(name) {
  if (typeof document === 'undefined' || !document.cookie) return null
  const prefix = `${name}=`
  const parts = document.cookie.split(';')
  for (let i = 0; i < parts.length; i += 1) {
    const trimmed = parts[i].trim()
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length))
    }
  }
  return null
}

function formatValidationErrors(detail) {
  if (!Array.isArray(detail) || detail.length === 0) {
    return 'Please check your input and try again.'
  }
  const messages = detail.map((item) => {
    const field = Array.isArray(item?.loc) ? item.loc[item.loc.length - 1] : ''
    const label = field && field !== 'body' ? `${String(field).replace(/_/g, ' ')}: ` : ''
    return `${label}${item?.msg || 'Invalid value.'}`
  })
  return messages.join(' ')
}

function extractUserMessage(status, payload) {
  const detail = payload?.detail
  if (status === 422) return formatValidationErrors(detail)
  if (typeof detail === 'string' && detail.trim()) return detail

  switch (status) {
    case 401:
      return 'Your session has expired or you need to sign in.'
    case 403:
      return 'This action was blocked for security reasons. Please refresh and try again.'
    case 404:
      return 'The requested item could not be found.'
    case 409:
      return 'This record already exists.'
    case 429:
      return 'Too many attempts. Please wait a moment and try again.'
    case 503:
      return 'Unable to connect to SENTINEL services. Please try again.'
    default:
      return 'Something went wrong. Please try again.'
  }
}

export async function apiRequest(path, options = {}) {
  const {
    method = 'GET',
    body = undefined,
    timeoutMs = REQUEST_TIMEOUT_MS,
    headers = {},
    signal: externalSignal = undefined,
  } = options

  const upperMethod = method.toUpperCase()
  const requestHeaders = {
    Accept: 'application/json',
    ...headers,
  }

  if (body !== undefined) {
    requestHeaders['Content-Type'] = 'application/json'
  }

  // Attach readable CSRF token on state-changing requests (never logs tokens)
  if (STATE_CHANGING_METHODS.has(upperMethod)) {
    const csrfToken = readCookie(CSRF_COOKIE_NAME)
    if (csrfToken) {
      requestHeaders['X-CSRF-Token'] = csrfToken
    }
  }

  const controller = new AbortController()
  let timedOut = false
  const onExternalAbort = () => controller.abort()
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort()
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true })
    }
  }
  const timerId = window.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  let response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: upperMethod,
      headers: requestHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'include',
      signal: controller.signal,
    })
  } catch (err) {
    if (externalSignal?.aborted && !timedOut) {
      throw new ApiError('Request cancelled.', {
        status: 0,
        code: 'ABORTED',
        isNetwork: false,
      })
    }
    const isTimeout = timedOut || err?.name === 'AbortError'
    throw new ApiError(
      isTimeout
        ? 'SENTINEL took too long to respond. Please try again.'
        : 'Unable to connect to SENTINEL services. Please try again.',
      { status: 0, code: isTimeout ? 'TIMEOUT' : 'NETWORK', isNetwork: true },
    )
  } finally {
    window.clearTimeout(timerId)
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort)
    }
  }

  let payload = null
  const contentType = response.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    payload = await response.json().catch(() => null)
  }

  if (!response.ok) {
    throw new ApiError(extractUserMessage(response.status, payload), {
      status: response.status,
      code: `HTTP_${response.status}`,
      detail: payload?.detail ?? null,
    })
  }

  return payload
}
