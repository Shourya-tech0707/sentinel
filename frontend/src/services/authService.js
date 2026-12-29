/*
  Frontend authentication API wrappers for FastAPI /auth/* endpoints.
  Never stores passwords or session tokens in browser storage.
*/

import { apiRequest } from './apiClient.js'

export function registerAccount({ name, email, password }) {
  return apiRequest('/auth/register', {
    method: 'POST',
    body: {
      name: name.trim(),
      email: email.trim(),
      password,
    },
  })
}

export function loginAccount({ email, password }) {
  return apiRequest('/auth/login', {
    method: 'POST',
    body: {
      email: email.trim(),
      password,
    },
  })
}

export function fetchCurrentUser() {
  return apiRequest('/auth/me', { method: 'GET' })
}

export function logoutAccount() {
  return apiRequest('/auth/logout', { method: 'POST' })
}

/*
  Coordinates logout safely for both registered accounts and Explore Demo.
  - Prevents overlapping/duplicate logout submissions via inFlightRef.
  - Treats HTTP 401 (already expired) as safely signed out.
  - Never reports success or clears local auth state on network/server failure.
*/
export async function performLogout({
  authMode,
  logoutFn = logoutAccount,
  clearDemoSession,
  inFlightRef,
}) {
  if (inFlightRef?.current) {
    return { ok: false, skipped: true }
  }
  if (inFlightRef) inFlightRef.current = true

  try {
    if (authMode === 'backend') {
      try {
        await logoutFn()
        return { ok: true, expired: false }
      } catch (err) {
        if (err?.status === 401) {
          return { ok: true, expired: true }
        }
        return {
          ok: false,
          error:
            err?.message ||
            'Could not confirm logout with SENTINEL. Please check your connection and retry.',
        }
      }
    }

    try {
      clearDemoSession?.()
    } catch {
      // Ignore storage errors during demo logout
    }
    return { ok: true, expired: false }
  } finally {
    if (inFlightRef) inFlightRef.current = false
  }
}
