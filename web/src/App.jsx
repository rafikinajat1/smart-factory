import { useEffect, useState } from 'react'
import { useSession } from './session.jsx'
import Login from './pages/Login.jsx'
import Machine from './pages/Machine.jsx'
import History from './pages/History.jsx'
import Alerts from './pages/Alerts.jsx'
import Maintenance from './pages/Maintenance.jsx'
import { useAsync } from './hooks.js'
import { statusMeta } from './lib/status.js'

const TABS = [
  { id: 'machine', label: 'Supervision' },
  { id: 'historique', label: 'Historique' },
  { id: 'alertes', label: 'Alertes' },
  { id: 'maintenance', label: 'Maintenance' },
]

const fromHash = () => {
  const h = window.location.hash.replace('#', '')
  return TABS.some((t) => t.id === h) ? h : 'machine'
}

export default function App() {
  const { session, api, logout, scenario, setScenario, machineId, setMachineId } = useSession()
  const [tab, setTab] = useState(fromHash)

  useEffect(() => {
    const on = () => setTab(fromHash())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])

  const goTo = (id) => { window.location.hash = id; setTab(id) }

  const machinesReq = useAsync(() => api.machines(), [api, session?.token, scenario], { intervalMs: 15000, enabled: !!session })
  const machines = machinesReq.data || []

  useEffect(() => {
    if (machines.length && !machines.some((m) => m.machine_id === machineId)) {
      setMachineId(machines[0].machine_id)
    }
  }, [machines, machineId, setMachineId])

  const badge = useAsync(() => api.latest(machineId), [api, session?.token, machineId, scenario], { intervalMs: 10000, enabled: !!session })

  if (!session) return <Login />

  const currentMachine = badge.data?.machine || machines.find((m) => m.machine_id === machineId)
  const active = currentMachine?.active_alerts_count || 0
  const sm = statusMeta(currentMachine?.status)

  return (
    <div className="app">
      {api.isDemo && (
        <div className="demobar" role="region" aria-label="Mode démonstration">
          <div className="demobar__tag">
            <span className="demobar__dot" aria-hidden="true" />
            <span>MODE DÉMO</span>
          </div>
          <label className="demobar__select">
            <span>Scénario</span>
            <select aria-label="Scénario" value={scenario} onChange={(e) => setScenario(e.target.value)}>
              {api.scenarios.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </label>
        </div>
      )}

      <header className="topbar">
        <div className="topbar__inner">
          <div className="brand">
            <div className="brand__icon" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 32 32">
                <path d="M4 20h6l4-11 5 16 4-11h5" stroke="currentColor" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div className="brand__text">
              <span className="brand__name">Smart Factory</span>
              <span className="brand__unit">
                <span className="status-dot" style={{ background: sm.color }} />
                {machines.length > 1 ? (
                  <select className="machine-select" aria-label="Machine" value={machineId} onChange={(e) => setMachineId(e.target.value)}>
                    {machines.map((m) => <option key={m.machine_id} value={m.machine_id}>{m.machine_id}</option>)}
                  </select>
                ) : machineId}
              </span>
            </div>
          </div>

          <nav className="tabs" aria-label="Navigation principale">
            {TABS.map((t) => (
              <a
                key={t.id}
                href={`#${t.id}`}
                className={tab === t.id ? 'tab tab--on' : 'tab'}
                aria-current={tab === t.id ? 'page' : undefined}
                onClick={(e) => { e.preventDefault(); goTo(t.id) }}
              >
                {t.label}
                {t.id === 'alertes' && active > 0 && (
                  <span className="pill" aria-label={`${active} alertes actives`}>{active}</span>
                )}
              </a>
            ))}
          </nav>

          <div className="user">
            <div className="user__chip">
              <span className="user__name">{session.username}</span>
              <span className="user__role">{session.role}</span>
            </div>
            <button className="btn btn--ghost btn--light btn--sm" onClick={() => logout()}>Déconnexion</button>
          </div>
        </div>
      </header>

      <main className="content" key={`${scenario}-${machineId}`}>
        {tab === 'machine' && <Machine goTo={goTo} />}
        {tab === 'historique' && <History />}
        {tab === 'alertes' && <Alerts />}
        {tab === 'maintenance' && <Maintenance />}
      </main>
    </div>
  )
}
