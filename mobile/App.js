import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { View, Text, Pressable, SafeAreaView, Platform, StatusBar as RNStatusBar, StyleSheet, ActivityIndicator } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { AppCtx } from './src/context'
import { createHttpClient } from './src/lib/api'
import { createMockClient } from './src/lib/mock'
import { loadSession, saveSession, clearSession, loadApiUrl, saveApiUrl } from './src/lib/session'
import { normalizeApiUrl } from './src/lib/url'
import { DEFAULT_API_URL, MACHINE_ID } from './src/lib/config'
import { useAsync } from './src/hooks'
import { statusMeta } from './src/lib/status'
import LoginScreen from './src/screens/LoginScreen'
import MachineScreen from './src/screens/MachineScreen'
import HistoryScreen from './src/screens/HistoryScreen'
import AlertsScreen from './src/screens/AlertsScreen'
import MaintenanceScreen from './src/screens/MaintenanceScreen'
import KpiScreen from './src/screens/KpiScreen'
import SettingsScreen from './src/screens/SettingsScreen'
import { C } from './src/theme'

const TABS = [
  { id: 'machine', label: 'Supervision' },
  { id: 'historique', label: 'Historique' },
  { id: 'alertes', label: 'Alertes' },
  { id: 'maintenance', label: 'Maintenance' },
  { id: 'kpi', label: 'KPI' },
  { id: 'reglages', label: 'Compte' },
]

export default function App() {
  const [boot, setBoot] = useState(true)
  const [session, setSession] = useState(null)
  const [apiUrl, setApiUrl] = useState(DEFAULT_API_URL)
  const [notice, setNotice] = useState(null)
  const [scenario, setScenarioState] = useState('normal')
  const [machineId, setMachineId] = useState(MACHINE_ID)
  const [tab, setTab] = useState('machine')
  const ref = useRef(null)
  ref.current = session

  useEffect(() => {
    (async () => {
      const [s, u] = await Promise.all([loadSession(), loadApiUrl()])
      if (u) setApiUrl(u)
      if (s && !s.demo) setSession(s)
      setBoot(false)
    })()
  }, [])

  const logout = useCallback(async (message) => {
    await clearSession()
    setSession(null)
    setNotice(message || null)
    setTab('machine')
  }, [])

  const api = useMemo(() => {
    if (session?.demo) {
      return createMockClient({
        getRole: () => ref.current?.role,
        onUnauthorized: () => logout('Session expirée. Reconnectez-vous.'),
      })
    }
    return createHttpClient({
      baseUrl: apiUrl,
      getToken: () => ref.current?.token,
      onUnauthorized: () => logout('Votre session a expiré. Reconnectez-vous.'),
    })
  }, [session?.demo, session?.token, apiUrl])

  useEffect(() => {
    if (!session) return undefined
    const t = setTimeout(
      () => logout('Votre session a expiré. Reconnectez-vous.'),
      Math.max(0, Math.min(session.expiresAt - Date.now(), 2 ** 31 - 1)),
    )
    return () => clearTimeout(t)
  }, [session, logout])

  const login = useCallback(async (url, username, password) => {
    const base = normalizeApiUrl(url)
    const r = await createHttpClient({ baseUrl: base }).login(username, password)
    const s = {
      token: r.access_token,
      username: r.username,
      role: r.role,
      expiresAt: Date.now() + (r.expires_in_minutes || 30) * 60000,
      demo: false,
    }
    await saveApiUrl(base)
    await saveSession(s)
    setApiUrl(base)
    setNotice(null)
    setSession(s)
  }, [])

  const loginDemo = useCallback((role) => {
    setNotice(null)
    setScenarioState('normal')
    setSession({ token: 'demo', username: `demo-${role}`, role, expiresAt: Date.now() + 8 * 3600e3, demo: true })
  }, [])

  const setScenario = useCallback((id) => {
    api.setScenario?.(id)
    setScenarioState(id)
  }, [api])

  const machinesReq = useAsync(() => api.machines(), [api, session?.token, scenario], { intervalMs: 15000, enabled: !!session })
  const machines = machinesReq.data || []

  useEffect(() => {
    if (machines.length && !machines.some((m) => m.machine_id === machineId)) {
      setMachineId(machines[0].machine_id)
    }
  }, [machines, machineId])

  const badge = useAsync(() => api.latest(machineId), [api, session?.token, machineId, scenario], { intervalMs: 10000, enabled: !!session })

  const ctx = { api, session, apiUrl, notice, login, loginDemo, logout, scenario, setScenario, machineId, setMachineId, machines }

  if (boot) return <View style={st.boot}><ActivityIndicator color="#fff" /></View>
  if (!session) return <AppCtx.Provider value={ctx}><StatusBar style="light" /><LoginScreen /></AppCtx.Provider>

  const currentMachine = badge.data?.machine || machines.find((m) => m.machine_id === machineId)
  const active = currentMachine?.active_alerts_count || 0
  const sm = statusMeta(currentMachine?.status)

  return (
    <AppCtx.Provider value={ctx}>
      <StatusBar style="light" />
      <SafeAreaView style={st.safe}>
        <View style={st.top}>
          <View style={st.brandRow}>
            <View style={st.logoDot} />
            <Text style={st.title}>Smart Factory</Text>
          </View>
          <View style={st.unitPill}>
            <View style={[st.statusDot, { backgroundColor: sm.color }]} />
            <Text style={st.unitText}>{machineId}</Text>
          </View>
        </View>

        {api.isDemo ? (
          <View style={st.demo}>
            <Text style={st.demoText}>MODE DÉMO</Text>
          </View>
        ) : null}

        <View style={{ flex: 1 }} key={`${scenario}-${machineId}`}>
          {tab === 'machine' && <MachineScreen goTo={setTab} />}
          {tab === 'historique' && <HistoryScreen />}
          {tab === 'alertes' && <AlertsScreen />}
          {tab === 'maintenance' && <MaintenanceScreen />}
          {tab === 'kpi' && <KpiScreen />}
          {tab === 'reglages' && <SettingsScreen />}
        </View>

        <View style={st.tabs} accessibilityRole="tablist">
          {TABS.map((t) => (
            <Pressable
              key={t.id}
              onPress={() => setTab(t.id)}
              style={st.tab}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === t.id }}
              accessibilityLabel={t.id === 'alertes' && active > 0 ? `Alertes, ${active} actives` : t.label}
            >
              <View style={[st.tabInner, tab === t.id && st.tabOn]}>
                <Text numberOfLines={1} adjustsFontSizeToFit style={[st.tabText, tab === t.id && { color: C.accent, fontWeight: '700' }]}>{t.label}</Text>
                {t.id === 'alertes' && active > 0 ? (
                  <View style={st.pill}><Text style={st.pillText}>{active}</Text></View>
                ) : null}
              </View>
            </Pressable>
          ))}
        </View>
      </SafeAreaView>
    </AppCtx.Provider>
  )
}

const st = StyleSheet.create({
  boot: { flex: 1, backgroundColor: C.header, justifyContent: 'center' },
  safe: { flex: 1, backgroundColor: C.paper, paddingTop: Platform.OS === 'android' ? RNStatusBar.currentHeight : 0 },
  top: {
    backgroundColor: C.header,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logoDot: { width: 10, height: 10, borderRadius: 3, backgroundColor: C.accent },
  title: { color: '#F8FAFC', fontSize: 17, fontWeight: '700', letterSpacing: -0.2 },
  unitPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1E293B',
    borderRadius: 999,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  unitText: { color: '#E2E8F0', fontSize: 12, fontWeight: '700' },
  demo: { backgroundColor: '#1E293B', paddingVertical: 4, alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#334155' },
  demoText: { color: '#FBBF24', fontWeight: '700', fontSize: 11, letterSpacing: 1 },
  tabs: { flexDirection: 'row', backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.line },
  tab: { flex: 1, minHeight: 54, alignItems: 'center', justifyContent: 'center' },
  tabInner: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingVertical: 8, paddingHorizontal: 2, borderTopWidth: 2, borderTopColor: 'transparent' },
  tabOn: { borderTopColor: C.accent },
  tabText: { color: C.muted, fontSize: 11, fontWeight: '500' },
  pill: { backgroundColor: C.crit, borderRadius: 10, minWidth: 18, paddingHorizontal: 5, alignItems: 'center' },
  pillText: { color: '#fff', fontSize: 11, fontWeight: '700' },
})
