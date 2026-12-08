import { useMemo, useState } from 'react'
import { useSession } from '../session.jsx'
import { useAsync } from '../hooks.js'
import { Loading, Empty, ErrorBox } from '../components/States.jsx'
import BarChart from '../components/BarChart.jsx'
import { computeMaintenanceKpis, fmtPct, fmtSpan, RANGES } from '../lib/kpi.js'
import { LEVEL_LABEL } from '../lib/status.js'
import { fmtTime } from '../lib/format.js'

const ALERTS_LIMIT = 500
const LEVEL_SERIES = [
  { key: 'warning', label: LEVEL_LABEL.warning, cls: 'bar--warning' },
  { key: 'critical', label: LEVEL_LABEL.critical, cls: 'bar--critical' },
  { key: 'offline', label: LEVEL_LABEL.offline, cls: 'bar--offline' },
]

function Kpi({ label, value, hint, tone }) {
  return (
    <div className={`kpi ${tone ? `kpi--${tone}` : ''}`} data-testid={`kpi-${label}`}>
      <span className="kpi__label">{label}</span>
      <span className="kpi__value">{value}</span>
      {hint && <span className="kpi__hint">{hint}</span>}
    </div>
  )
}

export default function MaintenanceKpi() {
  const { api, machineId } = useSession()
  const [rangeId, setRangeId] = useState('30')
  const range = RANGES.find((r) => r.id === rangeId) || RANGES[1]

  const { data, error, loading, reload, updatedAt } = useAsync(
    () => api.alerts({ machine_id: machineId, limit: ALERTS_LIMIT }),
    [api, machineId],
    { intervalMs: 30000 },
  )

  const items = data?.items
  const kpi = useMemo(
    () => (items ? computeMaintenanceKpis(items, { now: Date.now(), days: range.days }) : null),
    [items, range.days, updatedAt],
  )

  const levelRows = kpi?.byLevel || []
  const reactivity = levelRows.map((r) => ({
    label: LEVEL_LABEL[r.level],
    values: {
      mttr: r.mttrMs === null ? null : r.mttrMs / 60000,
      mtta: r.mttaMs === null ? null : r.mttaMs / 60000,
    },
  }))
  const hasReactivity = reactivity.some((r) => r.values.mttr || r.values.mtta)

  return (
    <div className="stack">
      <section className="card filters" aria-label="Période d’analyse">
        <div className="row row--between">
          <label>
            <span>Période</span>
            <select value={rangeId} onChange={(e) => setRangeId(e.target.value)}>
              {RANGES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </select>
          </label>
          <span className="sync-meta">
            <span className={`sync-dot ${loading ? 'sync-dot--active' : ''}`} />
            Actualisé à {updatedAt ? fmtTime(updatedAt.toISOString()) : '—'}
            <button className="btn btn--ghost btn--sm" onClick={reload} disabled={loading}>Actualiser</button>
          </span>
        </div>
      </section>

      {error && <ErrorBox error={error} onRetry={reload} />}
      {!data && loading && <Loading label="Calcul des indicateurs…" />}

      {data && kpi && kpi.total === 0 && !error && (
        <Empty
          title="Aucune alerte sur la période"
          hint="Les indicateurs de maintenance sont calculés à partir de l’historique des alertes."
        />
      )}

      {kpi && kpi.total > 0 && (
        <>
          {data.total > items.length && (
            <p className="notice notice--warn">
              Calcul basé sur les {items.length} alertes retournées sur {data.total} au total.
            </p>
          )}

          <section className="kpis" aria-label="Indicateurs clés">
            <Kpi label="Disponibilité" value={fmtPct(kpi.availability, 2)} hint={`Arrêt cumulé : ${fmtSpan(kpi.downtimeMs)}`} tone={kpi.availability !== null && kpi.availability < 0.95 ? 'warn' : 'ok'} />
            <Kpi label="MTBF" value={fmtSpan(kpi.mtbfMs)} hint={`${kpi.incidents} incident${kpi.incidents > 1 ? 's' : ''} (critique / hors ligne)`} />
            <Kpi label="MTTR" value={fmtSpan(kpi.mttrMs)} hint={`${kpi.resolved} alerte${kpi.resolved > 1 ? 's' : ''} résolue${kpi.resolved > 1 ? 's' : ''}`} />
            <Kpi label="MTTA" value={fmtSpan(kpi.mttaMs)} hint={`${kpi.acked} alerte${kpi.acked > 1 ? 's' : ''} acquittée${kpi.acked > 1 ? 's' : ''}`} />
            <Kpi label="Taux de résolution" value={fmtPct(kpi.resolutionRate, 0)} hint={`${kpi.resolved} / ${kpi.total} alertes`} />
            <Kpi label="Taux d’acquittement" value={fmtPct(kpi.ackRate, 0)} hint={kpi.activeUnacked ? `${kpi.activeUnacked} active${kpi.activeUnacked > 1 ? 's' : ''} non acquittée${kpi.activeUnacked > 1 ? 's' : ''}` : 'Aucune alerte active en attente'} tone={kpi.activeUnacked ? 'crit' : undefined} />
          </section>

          <section className="card">
            <div className="card__head"><h3>Alertes par jour</h3><span className="sync-meta">{kpi.total} alertes</span></div>
            <BarChart title="Alertes par jour et par niveau" unit="alertes" series={LEVEL_SERIES} data={kpi.daily} mode="stacked" integerAxis />
          </section>

          <div className="grid2">
            <section className="card">
              <div className="card__head"><h3>Répartition par niveau</h3></div>
              <BarChart
                title="Nombre d’alertes par niveau"
                unit="alertes"
                series={[{ key: 'count', label: 'Alertes', cls: 'bar--accent' }]}
                data={levelRows.map((r) => ({ label: LEVEL_LABEL[r.level], values: { count: r.count } }))}
                mode="grouped"
                integerAxis
              />
            </section>
            <section className="card">
              <div className="card__head"><h3>Réactivité par niveau</h3></div>
              {hasReactivity ? (
                <BarChart
                  title="Délais moyens de résolution et d’acquittement par niveau"
                  unit="min"
                  series={[
                    { key: 'mttr', label: 'MTTR (résolution)', cls: 'bar--accent' },
                    { key: 'mtta', label: 'MTTA (acquittement)', cls: 'bar--accent2' },
                  ]}
                  data={reactivity}
                  mode="grouped"
                  formatValue={(v) => `${v.toFixed(1).replace('.', ',')} min`}
                />
              ) : (
                <p className="muted">Aucune alerte résolue ou acquittée sur la période.</p>
              )}
            </section>
          </div>

          <details className="card formulas">
            <summary>Formules de calcul</summary>
            <ul>
              <li><strong>Disponibilité</strong> = 1 − arrêt cumulé / durée de la période (alertes critique et hors ligne, chevauchements fusionnés).</li>
              <li><strong>MTBF</strong> = (durée de la période − arrêt cumulé) / nombre d’incidents.</li>
              <li><strong>MTTR</strong> = moyenne de (résolution − début) des alertes résolues.</li>
              <li><strong>MTTA</strong> = moyenne de (acquittement − début) des alertes acquittées.</li>
            </ul>
          </details>
        </>
      )}
    </div>
  )
}
