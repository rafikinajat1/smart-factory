import { useSession } from '../session.jsx'
import { useAsync } from '../hooks.js'
import { REFRESH_MS } from '../lib/config.js'
import { StatusBadge, SimBadge } from '../components/Badges.jsx'
import Gauge from '../components/Gauge.jsx'
import { Loading, Empty, ErrorBox } from '../components/States.jsx'
import { fmtDateTime, fmtUtc, fmtDuration, fmtTime } from '../lib/format.js'
import { qualityLabel, statusMeta } from '../lib/status.js'

export default function Machine({ goTo }) {
  const { api, machineId } = useSession()
  const { data, error, loading, reload, updatedAt } = useAsync(() => api.latest(machineId), [api, machineId], { intervalMs: REFRESH_MS })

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

      <div className="grid-split">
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

        <section className={`card card--kpi ${m.active_alerts_count ? 'card--kpi-alert' : ''}`}>
          <div>
            <h3>Alertes actives</h3>
            <p className={m.active_alerts_count ? 'big-count big-count--on' : 'big-count'}>{m.active_alerts_count}</p>
          </div>
          <button className="btn btn--full" onClick={() => goTo('alertes')}>Consulter les alertes</button>
        </section>
      </div>
    </div>
  )
}
