import { useMemo, useState } from 'react'
import { useSession } from '../session.jsx'
import { useAsync } from '../hooks.js'
import { StatusBadge, SimBadge } from '../components/Badges.jsx'
import LineChart from '../components/LineChart.jsx'
import { Loading, Empty, ErrorBox, Pagination } from '../components/States.jsx'
import { fmtDateTime, fmtUtc, fmtTemp, fmtVib, toIsoUtc, toLocalInput } from '../lib/format.js'

const PRESETS = [
  { id: '15m', label: '15 min', ms: 15 * 60e3 },
  { id: '1h', label: '1 h', ms: 3600e3 },
  { id: '6h', label: '6 h', ms: 6 * 3600e3 },
  { id: '24h', label: '24 h', ms: 24 * 3600e3 },
  { id: 'all', label: 'Tout', ms: 0 },
  { id: 'custom', label: 'Personnalisée', ms: -1 },
]

export default function History() {
  const { api, machineId } = useSession()
  const [preset, setPreset] = useState('1h')
  const [from, setFrom] = useState(toLocalInput(new Date(Date.now() - 3600e3)))
  const [to, setTo] = useState('')
  const [origin, setOrigin] = useState('')
  const [limit, setLimit] = useState(100)
  const [offset, setOffset] = useState(0)
  const [stamp, setStamp] = useState(0)

  const range = useMemo(() => {
    const p = PRESETS.find((x) => x.id === preset)
    if (p.id === 'all') return {}
    if (p.id === 'custom') return { from: toIsoUtc(from), to: toIsoUtc(to) }
    return { from: new Date(Date.now() - p.ms).toISOString().replace(/\.\d{3}Z$/, 'Z') }
  }, [preset, from, to, stamp])

  const invalidRange = range.from && range.to && range.from > range.to
  const { data, error, loading, reload } = useAsync(
    () => api.measurements(machineId, { ...range, simulated: origin === '' ? undefined : origin, limit, offset }),
    [api, machineId, range.from, range.to, origin, limit, offset],
    { enabled: !invalidRange },
  )

  const reset = (fn) => (v) => { fn(v); setOffset(0) }
  const items = data?.items || []
  const asc = useMemo(() => [...items].reverse().map((m) => ({
    id: m.measurement_id,
    t: new Date(m.measured_at),
    status: m.computed_status,
    temp: m.temperature_c,
    vib: m.vibration_rms_g,
  })), [items])

  const machine = useAsync(() => api.latest(machineId), [api, machineId])
  const th = machine.data?.machine.thresholds

  return (
    <div className="stack">
      <section className="card filters" aria-label="Filtres">
        <div className="filters__top">
          <fieldset>
            <legend>Période</legend>
            <div className="chips" role="group">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  className={`chip ${preset === p.id ? 'chip--on' : ''}`}
                  aria-pressed={preset === p.id}
                  onClick={() => { setPreset(p.id); setOffset(0); setStamp((s) => s + 1) }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="row">
            <label>
              <span>Origine</span>
              <select value={origin} onChange={(e) => reset(setOrigin)(e.target.value)}>
                <option value="">Toutes</option>
                <option value="true">Simulées</option>
                <option value="false">Réelles</option>
              </select>
            </label>
            <label>
              <span>Lignes</span>
              <select value={limit} onChange={(e) => reset((v) => setLimit(Number(v)))(e.target.value)}>
                {[50, 100, 200, 500].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <button className="btn btn--align-end" onClick={() => { setStamp((s) => s + 1); reload() }}>Actualiser</button>
          </div>
        </div>

        {preset === 'custom' && (
          <div className="row">
            <label><span>Du</span><input type="datetime-local" value={from} onChange={(e) => reset(setFrom)(e.target.value)} /></label>
            <label><span>Au</span><input type="datetime-local" value={to} onChange={(e) => reset(setTo)(e.target.value)} /></label>
          </div>
        )}
      </section>

      {invalidRange && <div className="errorbox errorbox--compact" role="alert"><p>La date de début est postérieure à la date de fin.</p></div>}
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!data && loading && <Loading label="Chargement de l’historique…" />}

      {data && items.length === 0 && !error && (
        <Empty title="Aucune mesure sur cette période" />
      )}

      {items.length > 0 && (
        <>
          <div className="grid2">
            <section className="card">
              <div className="card__head">
                <h3>Température</h3>
                <span className="muted small">°C</span>
              </div>
              <LineChart
                title="Température dans le temps"
                unit="°C"
                decimals={1}
                warning={th?.temp_warning_c}
                critical={th?.temp_critical_c}
                gapSeconds={th?.offline_timeout_seconds || 30}
                points={asc.map((p) => ({ id: p.id, t: p.t, v: p.temp, status: p.status }))}
              />
            </section>
            <section className="card">
              <div className="card__head">
                <h3>Vibration RMS</h3>
                <span className="muted small">g</span>
              </div>
              <LineChart
                title="Vibration dans le temps"
                unit="g"
                decimals={2}
                warning={th?.vib_warning_g}
                critical={th?.vib_critical_g}
                gapSeconds={th?.offline_timeout_seconds || 30}
                points={asc.map((p) => ({ id: p.id, t: p.t, v: p.vib, status: p.status }))}
              />
            </section>
          </div>

          <section className="card card--table">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th className="num">Température</th>
                  <th className="num">Vibration</th>
                  <th>État</th>
                  <th>Origine</th>
                  <th>Identifiant</th>
                </tr>
              </thead>
              <tbody>
                {items.map((m) => (
                  <tr key={m.measurement_id}>
                    <td title={fmtUtc(m.measured_at)}>{fmtDateTime(m.measured_at)}</td>
                    <td className="num">{fmtTemp(m.temperature_c)}</td>
                    <td className="num">{fmtVib(m.vibration_rms_g)}</td>
                    <td><StatusBadge status={m.computed_status} /></td>
                    <td><SimBadge simulated={m.simulated} /></td>
                    <td><code>{m.measurement_id}</code></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <Pagination total={data.total} limit={data.limit} offset={data.offset} onChange={setOffset} disabled={loading} />
        </>
      )}
    </div>
  )
}
