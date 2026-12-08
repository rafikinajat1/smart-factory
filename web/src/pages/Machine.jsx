import { useMemo } from 'react'
import { useSession } from '../session.jsx'
import { useAsync } from '../hooks.js'
import { REFRESH_MS } from '../lib/config.js'
import { StatusBadge, SimBadge, LevelBadge, ConditionTag } from '../components/Badges.jsx'
import Icon from '../components/Icons.jsx'
import RolePanel from '../components/RolePanel.jsx'
import LineChart from '../components/LineChart.jsx'
import Gauge from '../components/Gauge.jsx'
import { Loading, Empty, ErrorBox } from '../components/States.jsx'
import { fmtDateTime, fmtUtc, fmtDuration, fmtTime, fmtTemp, fmtVib } from '../lib/format.js'
import { qualityLabel, statusMeta } from '../lib/status.js'

export default function Machine({ goTo }) {
  const { api, machineId } = useSession()
  const { data, error, loading, reload, updatedAt } = useAsync(() => api.latest(machineId), [api, machineId], { intervalMs: REFRESH_MS })

  const recentAlerts = useAsync(() => api.alerts({ machine_id: machineId, limit: 5 }), [api, machineId], { intervalMs: REFRESH_MS * 2 })
  const recentMeas = useAsync(() => api.measurements(machineId, { limit: 6 }), [api, machineId], { intervalMs: REFRESH_MS * 2 })
  const trend = useAsync(() => api.measurements(machineId, { limit: 60 }), [api, machineId], { intervalMs: REFRESH_MS * 2 })
  const series = useMemo(() => [...(trend.data?.items || [])].reverse().map((r) => ({
    id: r.measurement_id,
    t: new Date(r.measured_at),
    status: r.computed_status,
    temp: r.temperature_c,
    vib: r.vibration_rms_g,
  })), [trend.data])

  if (!data && loading) return <Loading label="Chargement de la télémétrie…" />
  if (!data && error) return <ErrorBox error={error} onRetry={reload} />
  if (!data) return null

  const m = data.machine
  const meas = data.latest_measurement
  const th = m.thresholds
  const sm = statusMeta(m.status)
  const isOffline = m.status === 'offline'
  const noData = !meas && m.last_temperature_c == null
  const temp = meas ? meas.temperature_c : m.last_temperature_c
  const vib = meas ? meas.vibration_rms_g : m.last_vibration_rms_g
  const simulated = meas ? meas.simulated : m.last_simulated

  return (
    <div className="stack">
      {error && <ErrorBox error={error} onRetry={reload} compact />}

      <RolePanel goTo={goTo} />

      <section className="kpi-row" aria-label="Indicateurs clés">
        <div className="kpi-card" style={{ '--c': sm.color, '--s': sm.soft }}>
          <span className="kpi-card__icon"><Icon name="cpu" /></span>
          <span className="kpi-card__label">Statut machine</span>
          <span className="kpi-card__value kpi-card__value--status"><StatusBadge status={m.status} /></span>
          <span className="kpi-card__hint">{m.machine_id}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__icon"><Icon name="thermo" /></span>
          <span className="kpi-card__label">Température</span>
          <span className="kpi-card__value">{typeof temp === 'number' ? temp.toFixed(1).replace('.', ',') : '—'}<small>°C</small></span>
          <span className="kpi-card__hint">Dernière mesure</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__icon"><Icon name="pulse" /></span>
          <span className="kpi-card__label">Vibration (RMS)</span>
          <span className="kpi-card__value">{typeof vib === 'number' ? vib.toFixed(2).replace('.', ',') : '—'}<small>g</small></span>
          <span className="kpi-card__hint">Dernière mesure</span>
        </div>
        <div className={`kpi-card ${m.active_alerts_count ? 'kpi-card--crit' : ''}`}>
          <span className="kpi-card__icon"><Icon name="alert" /></span>
          <span className="kpi-card__label">Alertes actives</span>
          <span className="kpi-card__value">{m.active_alerts_count}</span>
          <span className="kpi-card__hint">Selon le serveur</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-card__icon"><Icon name="clock" /></span>
          <span className="kpi-card__label">Fraîcheur des données</span>
          <span className="kpi-card__value kpi-card__value--sm">{fmtDuration(m.seconds_since_last_measurement)}</span>
          <span className="kpi-card__hint">depuis la dernière mesure</span>
        </div>
      </section>

      <section className="plate" style={{ '--c': sm.color, '--s': sm.soft }} aria-label="État de la machine" data-status={m.status}>
        <div className="plate__id">
          <div className="plate__title-row">
            <span className="plate__code">{m.machine_id}</span>
            <SimBadge simulated={simulated} />
            <span className={`tag ${m.data_quality === 'ok' ? 'tag--ok' : 'tag--warn'}`}>{qualityLabel(m.data_quality)}</span>
          </div>
          <h2>{m.name}</h2>
          <p className="muted">{m.location}</p>
        </div>

        <div className="plate__state">
          <div className="plate__state-head">
            <StatusBadge status={m.status} big />
            {m.odoo_equipment_id != null && <span className="tag">Odoo #{m.odoo_equipment_id}</span>}
          </div>
          <p className="plate__reason">{m.status_reason}</p>
        </div>
      </section>

      {noData ? (
        <Empty
          title="Aucune mesure reçue"
          action={<button className="btn" onClick={reload}>Actualiser</button>}
        />
      ) : (
        <section className="grid2" aria-label="Dernières valeurs">
          <Gauge label="Température" value={temp} unit="°C" decimals={1} warning={th.temp_warning_c} critical={th.temp_critical_c} dim={isOffline} />
          <Gauge label="Vibration RMS" value={vib} unit="g" decimals={2} warning={th.vib_warning_g} critical={th.vib_critical_g} dim={isOffline} />
        </section>
      )}

      <div className="stack">
        <section className="card">
          <div className="card__head">
            <h3>Télémétrie</h3>
            <span className="sync-meta">
              <span className={`sync-dot ${loading ? 'sync-dot--active' : ''}`} />
              {Math.round(REFRESH_MS / 1000)} s · {updatedAt ? fmtTime(updatedAt.toISOString()) : '—'}
            </span>
          </div>
          <dl className="dl">
            <div><dt>Mesurée le</dt><dd title={fmtUtc(m.last_measured_at)}>{fmtDateTime(m.last_measured_at)}</dd></div>
            <div><dt>Reçue le</dt><dd title={fmtUtc(m.last_received_at)}>{fmtDateTime(m.last_received_at)}</dd></div>
            <div><dt>Ancienneté</dt><dd>{fmtDuration(m.seconds_since_last_measurement)}</dd></div>
            <div><dt>Origine</dt><dd>{simulated === null || simulated === undefined ? '—' : simulated ? 'Simulateur' : 'Capteurs réels'}</dd></div>
            <div><dt>Délai hors ligne</dt><dd>{th.offline_timeout_seconds} s</dd></div>
            <div><dt>Identifiant</dt><dd><code>{m.last_measurement_id || '—'}</code></dd></div>
          </dl>
          {m.last_error_at && (
            <p className="notice notice--warn">Rejet le {fmtDateTime(m.last_error_at)} : {m.last_error_reason || 'erreur d’ingestion'}</p>
          )}
        </section>

      </div>

      <div className="grid2" aria-label="Évolution des mesures">
        <section className="card">
          <div className="card__head"><h3>Température</h3><span className="muted small">°C · {series.length} dernières mesures</span></div>
          {!trend.data && trend.loading && <div className="skeleton" />}
          {!trend.data && trend.error && <p className="muted small">Courbe indisponible pour le moment.</p>}
          {trend.data && series.length === 0 && <p className="muted small">Aucune mesure à afficher.</p>}
          {series.length > 0 && (
            <LineChart title="Température dans le temps" unit="°C" decimals={1} warning={th?.temp_warning_c} critical={th?.temp_critical_c} gapSeconds={th?.offline_timeout_seconds || 30} points={series.map((p) => ({ id: p.id, t: p.t, v: p.temp, status: p.status }))} />
          )}
        </section>
        <section className="card">
          <div className="card__head"><h3>Vibration</h3><span className="muted small">g · {series.length} dernières mesures</span></div>
          {!trend.data && trend.loading && <div className="skeleton" />}
          {!trend.data && trend.error && <p className="muted small">Courbe indisponible pour le moment.</p>}
          {trend.data && series.length === 0 && <p className="muted small">Aucune mesure à afficher.</p>}
          {series.length > 0 && (
            <LineChart title="Vibration dans le temps" unit="g" decimals={2} warning={th?.vib_warning_g} critical={th?.vib_critical_g} gapSeconds={th?.offline_timeout_seconds || 30} points={series.map((p) => ({ id: p.id, t: p.t, v: p.vib, status: p.status }))} />
          )}
        </section>
      </div>

      <div className="grid2">
        <section className="card" aria-label="Alertes récentes">
          <div className="card__head">
            <h3>Alertes récentes</h3>
            <button className="btn btn--ghost btn--sm" onClick={() => goTo('alertes')}>Tout voir</button>
          </div>
          {!recentAlerts.data && recentAlerts.loading && <div className="skeleton" />}
          {!recentAlerts.data && recentAlerts.error && <p className="muted small">Alertes indisponibles pour le moment.</p>}
          {recentAlerts.data && recentAlerts.data.items.length === 0 && <p className="muted small">Aucune alerte enregistrée.</p>}
          {recentAlerts.data && recentAlerts.data.items.length > 0 && (
            <ul className="mini-list">
              {recentAlerts.data.items.map((a) => (
                <li key={a.alert_id}>
                  <span className="mini-list__time">{fmtTime(a.started_at)}</span>
                  <span className="mini-list__text">{a.reason}</span>
                  <span className="mini-list__tags"><LevelBadge level={a.level} /><ConditionTag value={a.condition_status} /></span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card" aria-label="Mesures récentes">
          <div className="card__head">
            <h3>Mesures récentes</h3>
            <button className="btn btn--ghost btn--sm" onClick={() => goTo('historique')}>Historique</button>
          </div>
          {!recentMeas.data && recentMeas.loading && <div className="skeleton" />}
          {!recentMeas.data && recentMeas.error && <p className="muted small">Mesures indisponibles pour le moment.</p>}
          {recentMeas.data && recentMeas.data.items.length === 0 && <p className="muted small">Aucune mesure reçue.</p>}
          {recentMeas.data && recentMeas.data.items.length > 0 && (
            <table className="table table--compact">
              <thead><tr><th>Heure</th><th className="num">Température</th><th className="num">Vibration</th><th>Origine</th></tr></thead>
              <tbody>
                {recentMeas.data.items.map((r) => (
                  <tr key={r.measurement_id}>
                    <td>{fmtTime(r.measured_at)}</td>
                    <td className="num">{fmtTemp(r.temperature_c)}</td>
                    <td className="num">{fmtVib(r.vibration_rms_g)}</td>
                    <td><SimBadge simulated={r.simulated} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  )
}
