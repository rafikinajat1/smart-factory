import { useEffect, useState } from 'react'
import { useSession } from './session.jsx'
import { useTheme } from './theme.jsx'
import Login from './pages/Login.jsx'
import Machine from './pages/Machine.jsx'
import History from './pages/History.jsx'
import Alerts from './pages/Alerts.jsx'
import Maintenance from './pages/Maintenance.jsx'
import MaintenanceKpi from './pages/MaintenanceKpi.jsx'
import Settings from './pages/Settings.jsx'
import Operations from './pages/Operations.jsx'
import Icon from './components/Icons.jsx'
import { useAsync } from './hooks.js'
import { statusMeta } from './lib/status.js'
import { roleLabel, initials, atLeast } from './lib/roles.js'
import { fmtTime } from './lib/format.js'

const TABS = [
  { id: 'machine', label: 'Tableau de bord', title: 'Tableau de bord', subtitle: 'Vue d’ensemble opérationnelle de la machine supervisée', icon: 'dashboard' },
  { id: 'historique', label: 'Historique', title: 'Mesures et historique', subtitle: 'Températures et vibrations enregistrées', icon: 'history' },
  { id: 'alertes', label: 'Alertes', title: 'Centre d’alertes', subtitle: 'Alertes générées par le serveur', icon: 'alert' },
  { id: 'maintenance', label: 'Maintenance', title: 'Maintenance prédictive', subtitle: 'Analyse et séances de maintenance préventive', icon: 'wrench' },
  { id: 'kpi', label: 'KPI maintenance', title: 'KPI maintenance', subtitle: 'Indicateurs dérivés de l’historique des alertes', icon: 'chart' },
  { id: 'operations', label: 'Opérations', title: 'Opérations', subtitle: 'Diagnostic d’ingestion et état des services', icon: 'cpu', minRole: 'operator' },
  { id: 'parametres', label: 'Paramètres', title: 'Paramètres', subtitle: 'Apparence et session', icon: 'settings' },
]

const fromHash = () => {
  const h = window.location.hash.replace('#', '')
  return TABS.some((t) => t.id === h) ? h : 'machine'
}

const allowed = (t, role) => !t.minRole || atLeast(role, t.minRole)

const COLLAPSE_KEY = 'sf.sidebar'

export default function App() {
  const { session, api, logout, scenario, setScenario, machineId, setMachineId } = useSession()
  const { theme, toggle } = useTheme()
  const [tab, setTab] = useState(fromHash)
  const [drawer, setDrawer] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(COLLAPSE_KEY) === '1' } catch { return false }
  })

  useEffect(() => {
    const on = () => setTab(fromHash())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])

  useEffect(() => {
    if (!drawer) return undefined
    const on = (e) => { if (e.key === 'Escape') setDrawer(false) }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [drawer])

  const goTo = (id) => { window.location.hash = id; setTab(id); setDrawer(false) }
  const toggleCollapsed = () => {
    setCollapsed((c) => {
      try { localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1') } catch {}
      return !c
    })
  }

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
  const visibleTabs = TABS.filter((t) => allowed(t, session.role))
  const page = visibleTabs.find((t) => t.id === tab) || visibleTabs[0]
  const current = page.id
  const dark = theme === 'dark'

  return (
    <div className={`shell ${collapsed ? 'shell--collapsed' : ''}`}>
      {drawer && <div className="scrim" onClick={() => setDrawer(false)} aria-hidden="true" />}

      <aside className={`sidebar ${drawer ? 'sidebar--open' : ''}`} aria-label="Barre latérale">
        <div className="sidebar__brand">
          <div className="brand__icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 32 32">
              <path d="M4 20h6l4-11 5 16 4-11h5" stroke="currentColor" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div className="sidebar__brand-text">
            <span className="brand__name">Smart Factory</span>
            <span className="brand__sub">Supervision industrielle</span>
          </div>
          <button className="icon-btn icon-btn--dark sidebar__close" onClick={() => setDrawer(false)} aria-label="Fermer le menu">
            <Icon name="close" />
          </button>
        </div>

        <nav className="sidebar__nav" aria-label="Navigation principale">
          {visibleTabs.map((t) => (
            <a
              key={t.id}
              href={`#${t.id}`}
              className={current === t.id ? 'nav nav--on' : 'nav'}
              aria-current={current === t.id ? 'page' : undefined}
              title={collapsed ? t.label : undefined}
              onClick={(e) => { e.preventDefault(); goTo(t.id) }}
            >
              <Icon name={t.icon} />
              <span className="nav__label">{t.label}</span>
              {t.id === 'alertes' && active > 0 && (
                <span className="pill" aria-label={`${active} alertes actives`}>{active}</span>
              )}
            </a>
          ))}
        </nav>

        <div className="sidebar__foot">
          <button className="nav nav--btn sidebar__collapse" onClick={toggleCollapsed} aria-label={collapsed ? 'Développer le menu' : 'Réduire le menu'}>
            <Icon name="collapse" className={collapsed ? 'flip' : ''} />
            <span className="nav__label">Réduire</span>
          </button>
          <div className="profile">
            <div className="avatar" aria-hidden="true">{initials(session.username)}</div>
            <div className="profile__text">
              <span className="profile__name">{session.username}</span>
              <span className="profile__role">{roleLabel(session.role)}</span>
            </div>
            <button className="icon-btn icon-btn--dark" onClick={() => logout()} aria-label="Déconnexion" title="Déconnexion">
              <Icon name="logout" size={18} />
            </button>
          </div>
        </div>
      </aside>

      <div className="main">
        {api.isDemo && (
          <div className="demobar" role="region" aria-label="Mode démonstration">
            <div className="demobar__tag">
              <span className="demobar__dot" aria-hidden="true" />
              <span>MODE DÉMO · données fictives</span>
            </div>
            <label className="demobar__select">
              <span>Scénario</span>
              <select aria-label="Scénario" value={scenario} onChange={(e) => setScenario(e.target.value)}>
                {api.scenarios.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>
          </div>
        )}

        <header className="header">
          <button className="icon-btn header__menu" onClick={() => setDrawer(true)} aria-label="Ouvrir le menu">
            <Icon name="menu" />
          </button>

          <div className="header__title">
            <h1>{page.title}</h1>
            <p>{page.subtitle}</p>
          </div>

          <div className="header__tools">
            <div className="machine-pick">
              <span className="status-dot" style={{ background: sm.color }} title={sm.label} />
              {machines.length > 1 ? (
                <select aria-label="Machine" value={machineId} onChange={(e) => setMachineId(e.target.value)}>
                  {machines.map((m) => <option key={m.machine_id} value={m.machine_id}>{m.machine_id}</option>)}
                </select>
              ) : (
                <span className="machine-pick__id">{machineId}</span>
              )}
            </div>

            <span className="sync-meta header__sync" title="Dernière actualisation">
              <span className={`sync-dot ${badge.loading ? 'sync-dot--active' : ''}`} />
              {badge.updatedAt ? fmtTime(badge.updatedAt.toISOString()) : '—'}
            </span>

            <button
              className="icon-btn"
              onClick={() => goTo('alertes')}
              aria-label={active > 0 ? `Alertes actives : ${active}` : 'Aucune alerte active'}
              title="Alertes actives"
            >
              <Icon name="bell" />
              {active > 0 && <span className="icon-btn__badge">{active > 99 ? '99+' : active}</span>}
            </button>

            <button
              className="icon-btn"
              onClick={toggle}
              aria-label={dark ? 'Passer au thème clair' : 'Passer au thème sombre'}
              title={dark ? 'Thème clair' : 'Thème sombre'}
            >
              <Icon name={dark ? 'sun' : 'moon'} />
            </button>

            <div className="who">
              <div className="avatar avatar--sm" aria-hidden="true">{initials(session.username)}</div>
              <div className="who__text">
                <span className="who__name">{session.username}</span>
                <span className="who__role">{roleLabel(session.role)}</span>
              </div>
            </div>
          </div>
        </header>

        <main className="content" key={`${scenario}-${machineId}`}>
          {current === 'machine' && <Machine goTo={goTo} />}
          {current === 'historique' && <History />}
          {current === 'alertes' && <Alerts />}
          {current === 'maintenance' && <Maintenance />}
          {current === 'kpi' && <MaintenanceKpi />}
          {current === 'parametres' && <Settings />}
          {current === 'operations' && <Operations />}
        </main>
      </div>
    </div>
  )
}
