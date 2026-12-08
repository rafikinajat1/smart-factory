import { useState } from 'react'
import { useSession } from '../session.jsx'
import { useAsync } from '../hooks.js'
import { LevelBadge, ConditionTag, AckTag, SimBadge } from '../components/Badges.jsx'
import { Loading, Empty, ErrorBox, Pagination } from '../components/States.jsx'
import { errorMessage } from '../lib/api.js'
import { useToast } from '../components/Toast.jsx'
import { fmtDateTime, fmtUtc, fmtTemp, fmtVib } from '../lib/format.js'

const CAN_ACK = ['operator', 'admin']

export default function Alerts() {
  const { api, session, machineId } = useSession()
  const [condition, setCondition] = useState('active')
  const [level, setLevel] = useState('')
  const [ack, setAck] = useState('')
  const [offset, setOffset] = useState(0)
  const limit = 25
  const [openId, setOpenId] = useState(null)
  const [q, setQ] = useState('')
  const toast = useToast()

  const { data, error, loading, reload } = useAsync(
    () => api.alerts({
      machine_id: machineId,
      condition_status: condition || undefined,
      level: level || undefined,
      ack_status: ack || undefined,
      limit,
      offset,
    }),
    [api, machineId, condition, level, ack, offset],
    { intervalMs: 10000 },
  )

  const change = (setter) => (e) => { setter(e.target.value); setOffset(0) }
  const all = data?.items || []
  const term = q.trim().toLowerCase()
  const items = term ? all.filter((a) => `${a.reason} ${a.machine_id} ${a.level}`.toLowerCase().includes(term)) : all
  const selected = all.find((a) => a.alert_id === openId)

  return (
    <div className="stack">
      <section className="card filters" aria-label="Filtres">
        <div className="row">
          <label className="grow">
            <span>Recherche (page affichée)</span>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Raison, machine, niveau…" />
          </label>
          <label>
            <span>État de la condition</span>
            <select value={condition} onChange={change(setCondition)}>
              <option value="active">Actives</option>
              <option value="resolved">Résolues</option>
              <option value="">Toutes</option>
            </select>
          </label>
          <label>
            <span>Niveau</span>
            <select value={level} onChange={change(setLevel)}>
              <option value="">Tous</option>
              <option value="warning">Avertissement</option>
              <option value="critical">Critique</option>
              <option value="offline">Hors ligne</option>
            </select>
          </label>
          <label>
            <span>Acquittement</span>
            <select value={ack} onChange={change(setAck)}>
              <option value="">Tous</option>
              <option value="unacknowledged">Non acquittées</option>
              <option value="acknowledged">Acquittées</option>
            </select>
          </label>
        </div>
      </section>

      {error && <ErrorBox error={error} onRetry={reload} />}
      {!data && loading && <Loading label="Chargement des alertes…" />}
      {data && items.length === 0 && !error && (
        <Empty title={condition === 'active' ? 'Aucune alerte active' : 'Aucune alerte pour ces filtres'} />
      )}

      {items.length > 0 && (
        <ul className="alerts" aria-label="Liste des alertes">
          {items.map((a) => (
            <li key={a.alert_id} className={`alert alert--${a.level} ${a.condition_status === 'resolved' ? 'alert--resolved' : ''}`} data-alert-id={a.alert_id}>
              <div className="alert__main">
                <div className="row">
                  <LevelBadge level={a.level} />
                  <ConditionTag value={a.condition_status} />
                  <AckTag value={a.ack_status} />
                  {a.odoo_request_id != null && <span className="tag">Odoo #{a.odoo_request_id}</span>}
                </div>
                <p className="alert__reason">{a.reason}</p>
                <p className="muted small">
                  Début <span title={fmtUtc(a.started_at)}>{fmtDateTime(a.started_at)}</span>
                  {a.resolved_at && <> · Résolue <span title={fmtUtc(a.resolved_at)}>{fmtDateTime(a.resolved_at)}</span></>}
                </p>
              </div>
              <button className="btn btn--ghost btn--sm" onClick={() => setOpenId(a.alert_id)}>Détails</button>
            </li>
          ))}
        </ul>
      )}

      <Pagination total={data?.total} limit={limit} offset={offset} onChange={setOffset} disabled={loading} />

      {selected && (
        <AlertDialog
          alert={selected}
          canAck={CAN_ACK.includes(session.role)}
          role={session.role}
          onClose={() => setOpenId(null)}
          onAck={async (note) => { await api.ack(selected.alert_id, note); toast.push('Alerte acquittée.', 'success'); await reload() }}
        />
      )}
    </div>
  )
}

function AlertDialog({ alert: a, canAck, role, onClose, onAck }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)

  async function submit() {
    setBusy(true)
    setErr(null)
    try { await onAck(note.trim() || undefined) }
    catch (e) { setErr(errorMessage(e)) }
    finally { setBusy(false) }
  }

  return (
    <div className="overlay" role="presentation" onClick={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="Détail de l’alerte" onClick={(e) => e.stopPropagation()}>
        <header className="dialog__head">
          <div className="row">
            <LevelBadge level={a.level} />
            <ConditionTag value={a.condition_status} />
            <AckTag value={a.ack_status} />
          </div>
          <button className="btn btn--ghost btn--sm" onClick={onClose} aria-label="Fermer">Fermer</button>
        </header>

        <p className="alert__reason">{a.reason}</p>

        <dl className="dl">
          <div><dt>Identifiant</dt><dd><code>{a.alert_id}</code></dd></div>
          <div><dt>Début</dt><dd title={fmtUtc(a.started_at)}>{fmtDateTime(a.started_at)}</dd></div>
          <div><dt>Résolution</dt><dd title={fmtUtc(a.resolved_at)}>{a.resolved_at ? fmtDateTime(a.resolved_at) : 'Condition active'}</dd></div>
          {a.resolution_reason && <div><dt>Motif de résolution</dt><dd>{a.resolution_reason}</dd></div>}
          {a.trigger_measurement_id && (
            <>
              <div><dt>Mesure déclenchante</dt><dd><code>{a.trigger_measurement_id}</code> <SimBadge simulated={a.trigger_simulated} /></dd></div>
              <div><dt>Valeurs</dt><dd>{fmtTemp(a.trigger_temperature_c)} · {fmtVib(a.trigger_vibration_rms_g)}</dd></div>
            </>
          )}
          {a.ack_status === 'acknowledged' && (
            <>
              <div><dt>Acquittée par</dt><dd>{a.acknowledged_by || '—'} · {fmtDateTime(a.acknowledged_at)}</dd></div>
              {a.ack_note && <div><dt>Note</dt><dd>{a.ack_note}</dd></div>}
            </>
          )}
          {a.odoo_request_id != null && <div><dt>Demande Odoo</dt><dd>n° {a.odoo_request_id}</dd></div>}
        </dl>

        {a.ack_status === 'unacknowledged' && (
          canAck ? (
            <div className="ackbox">
              <label>
                <span>Note (facultative)</span>
                <textarea maxLength={500} rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Commentaire d’intervention…" />
              </label>
              {err && <div className="errorbox errorbox--compact" role="alert"><p>{err}</p></div>}
              <button className="btn btn--primary" onClick={submit} disabled={busy}>{busy ? 'Acquittement…' : 'Acquitter l’alerte'}</button>
            </div>
          ) : (
            <p className="notice">Rôle « {role} » : accès en lecture seule.</p>
          )
        )}
      </div>
    </div>
  )
}
