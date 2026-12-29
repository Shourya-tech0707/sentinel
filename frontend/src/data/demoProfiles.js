// A public demo code lets people try the form without choosing a real password.
export const DEMO_CODE = 'Sentinel08'
export const DEMO_PROFILE = { name: 'Demo Operator', email: 'demo@sentinel.test' }
const sessionKey = 'sentinel.demo.email'
const DB_NAME = 'sentinel-demo'
const DB_VERSION = 4

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result

      // v1 store: registered demo profiles (preserved untouched across migrations)
      if (!db.objectStoreNames.contains('profiles')) {
        const profiles = db.createObjectStore('profiles', { keyPath: 'email' })
        profiles.add({ ...DEMO_PROFILE, createdAt: Date.now() })
      }

      // v2 store: per-profile dashboard workspace records
      if (!db.objectStoreNames.contains('workspaces')) {
        db.createObjectStore('workspaces', { keyPath: 'email' })
      }

      // v3 store: kept intact so existing browser databases never downgrade
      if (!db.objectStoreNames.contains('simulationHistory')) {
        db.createObjectStore('simulationHistory', { keyPath: 'email' })
      }

      // v4 store: per-profile appearance, language, notification, accessibility & demo preferences
      if (!db.objectStoreNames.contains('preferences')) {
        db.createObjectStore('preferences', { keyPath: 'email' })
      }
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}

// Wait for the whole transaction to commit before announcing success.
async function withStore(storeName, mode, action) {
  const db = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, mode)
      const request = action(transaction.objectStore(storeName))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error)
      transaction.onerror = () => reject(transaction.error)
    })
  } finally {
    db.close()
  }
}

export function findProfile(email) {
  return withStore('profiles', 'readonly', (profiles) => profiles.get(email))
}

export function registerProfile({ name, email, createdAt = Date.now() }) {
  return withStore('profiles', 'readwrite', (profiles) =>
    profiles.add({ name, email, createdAt }),
  )
}

export async function updateProfileRecord(email, updates) {
  if (!email) return null
  const existing = (await findProfile(email)) || { email, name: DEMO_PROFILE.name }
  const merged = {
    ...existing,
    ...updates,
    email, // email remains read-only primary key identifying this demo workspace
  }
  await withStore('profiles', 'readwrite', (profiles) => profiles.put(merged))
  return merged
}

export function loadPreferences(email) {
  if (!email) return Promise.resolve(null)
  return withStore('preferences', 'readonly', (store) => store.get(email))
}

export function savePreferences(email, preferences) {
  if (!email) return Promise.resolve(null)
  return withStore('preferences', 'readwrite', (store) =>
    store.put({ email, ...preferences, updatedAt: Date.now() }),
  )
}

export function clearPreferences(email) {
  if (!email) return Promise.resolve(null)
  return withStore('preferences', 'readwrite', (store) => store.delete(email))
}

export function loadWorkspace(email) {
  if (!email) return Promise.resolve(null)
  return withStore('workspaces', 'readonly', (workspaces) => workspaces.get(email))
}

export function saveWorkspace(email, workspace) {
  if (!email) return Promise.resolve(null)
  return withStore('workspaces', 'readwrite', (workspaces) =>
    workspaces.put({ email, ...workspace, updatedAt: Date.now() }),
  )
}

export function clearWorkspace(email) {
  if (!email) return Promise.resolve(null)
  return withStore('workspaces', 'readwrite', (workspaces) => workspaces.delete(email))
}

export function saveSession(email, remember) {
  sessionStorage.removeItem(sessionKey)
  localStorage.removeItem(sessionKey)
  if (email) {
    const storage = remember ? localStorage : sessionStorage
    storage.setItem(sessionKey, email)
  }
}

export async function restoreSession() {
  const email = sessionStorage.getItem(sessionKey) || localStorage.getItem(sessionKey)
  if (!email) return null
  const stored = await findProfile(email)
  if (stored) return stored
  if (email === DEMO_PROFILE.email) return DEMO_PROFILE
  return null
}
