import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { createHttpClient } from './lib/api.js'
import { createMockClient } from './lib/mock.js'
import { API_URL, MACHINE_ID } from './lib/config.js'

const KEY = 'sf.session'
const Ctx = createContext(null)
export const useSession = () => useContext(Ctx)

function load() {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) || 'null')
    if (!s || !s.token || !s.expiresAt || Date.now() >= s.expiresAt) return null
    return s
  } catch { return null }
}

const save = (s) => {
  try {
    s ? sessionStorage.setItem(KEY, JSON.stringify(s)) : sessionStorage.removeItem(KEY)
  } catch {}
}

export function SessionProvider({ children, initialApi }) {
  const [session, setSession] = useState(load)
  const [notice, setNotice] = useState(null)
  const [scenario, setScenarioState] = useState('normal')
  const [machineId, setMachineId] = useState(MACHINE_ID)
  const ref = useRef(session)
  ref.current = session

  const logout = useCallback((message) => {
    save(null)
    setSession(null)
    setNotice(message || null)
  }, [])

  const api = useMemo(() => {
    if (initialApi) return initialApi
    if (session?.demo) {
      return createMockClient({
        getRole: () => ref.current?.role,
        onUnauthorized: () => logout('Session expirée. Reconnectez-vous.'),
      })
    }
    return createHttpClient({
      baseUrl: API_URL,
      getToken: () => ref.current?.token,
      onUnauthorized: () => logout('Votre session a expiré. Reconnectez-vous.'),
    })
  }, [session?.demo, session?.token, initialApi])

  useEffect(() => {
    if (!session) return undefined
    const ms = session.expiresAt - Date.now()
    const t = setTimeout(() => logout('Votre session a expiré. Reconnectez-vous.'), Math.max(0, Math.min(ms, 2 ** 31 - 1)))
    return () => clearTimeout(t)
  }, [session, logout])

  const login = useCallback(async (username, password) => {
    const client = createHttpClient({ baseUrl: API_URL })
    const r = await client.login(username, password)
    const s = {
      token: r.access_token,
      username: r.username,
      role: r.role,
      expiresAt: Date.now() + (r.expires_in_minutes || 30) * 60000,
      demo: false,
    }
    save(s)
    setNotice(null)
    setSession(s)
  }, [])

  const loginDemo = useCallback((role) => {
    const s = {
      token: 'demo',
      username: `demo-${role}`,
      role,
      expiresAt: Date.now() + 8 * 3600e3,
      demo: true,
    }
    save(s)
    setNotice(null)
    setScenarioState('normal')
    setSession(s)
  }, [])

  const setScenario = useCallback((id) => {
    api.setScenario?.(id)
    setScenarioState(id)
  }, [api])

  const value = { session, api, notice, login, loginDemo, logout, scenario, setScenario, machineId, setMachineId }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
