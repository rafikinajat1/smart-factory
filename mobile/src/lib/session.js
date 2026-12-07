import * as SecureStore from 'expo-secure-store'

const K_SESSION = 'sf.session'
const K_URL = 'sf.apiurl'

export async function loadSession() {
  try {
    const s = JSON.parse((await SecureStore.getItemAsync(K_SESSION)) || 'null')
    if (!s || !s.token || !s.expiresAt || Date.now() >= s.expiresAt) {
      await clearSession()
      return null
    }
    return s
  } catch { return null }
}

export const saveSession = (s) => SecureStore.setItemAsync(K_SESSION, JSON.stringify(s)).catch(() => {})
export const clearSession = () => SecureStore.deleteItemAsync(K_SESSION).catch(() => {})
export const loadApiUrl = () => SecureStore.getItemAsync(K_URL).catch(() => null)
export const saveApiUrl = (u) => SecureStore.setItemAsync(K_URL, u).catch(() => {})
