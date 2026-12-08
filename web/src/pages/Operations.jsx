import { useState } from 'react'
import { useSession } from '../session.jsx'
import { useAsync } from '../hooks.js'
import { Loading, Empty, ErrorBox } from '../components/States.jsx'
import { useToast } from '../components/Toast.jsx'
import { errorMessage } from '../lib/api.js'
import { atLeast } from '../lib/roles.js'
import { fmtDateTime, fmtUtc } from '../lib/format.js'

const dot = (ok) => <span className="status-dot" style={{ background: ok ? 'var(--ok)' : 'var(--crit)' }} aria-hidden="true" />

export default function Operations() {
  const { api, session } = useSession()
  const toast = useToast()
  const isAdmin = atLeast(session.role, 'admin')
  const errors = useAsync(() => api.ingestionErrors({ limit: 50 }), [api, session.role], { intervalMs: 15000 })
  const health = useAsync(() => api.health(), [api], { intervalMs: 15000, enabled: isAdmin })
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)

  async function retry() {
    setBusy(true)
    try {
      const r = await api.odooRetry()
      setResult(r)
      setConfirm(false)
      toast.push('Relance Odoo demandée.', 'success')
      await health.reload()
    } catch (e) {
      toast.push(errorMessage(e), 'error')
      setConfirm(false)
    } finally { setBusy(false) }
  }

  const h = health.data

  return (
    <div className="stack">
      {isAdmin && (
        <section className="card" aria-label="État des services">
          <div className="card__head">
            <h3>État des services</h3>
            <button className="btn btn--ghost btn--sm" onClick={health.reload}>Actualiser</button>
          </div>
          {!h && health.loading && <Loading label="Lecture de l’état des services…" />}
          {!h && health.error && <ErrorBox error={health.error} onRetry={health.reload} compact />}
          {h && (
            <dl className="dl">
              <div><dt>Statut global</dt><dd>{dot(h.status === 'ok')} {h.status === 'ok' ? 'Opérationnel' : 'Dégradé'}</dd></div>
              <div><dt>Base de données</dt><dd>{dot(h.database === 'ok')} {h.database === 'ok' ? 'OK' : 'Erreur'}</dd></div>
              <div><dt>MQTT</dt><dd>{h.mqtt_connected == null ? '—' : <>{dot(h.mqtt_connected)} {h.mqtt_connected ? 'Connecté' : 'Déconnecté'}</>}</dd></div>
              <div><dt>Dernier message MQTT</dt><dd title={fmtUtc(h.mqtt_last_message_at)}>{fmtDateTime(h.mqtt_last_message_at)}</dd></div>
              <div><dt>Odoo</dt><dd>{h.odoo_enabled ? 'Activé' : 'Désactivé'}</dd></div>
              <div><dt>File Odoo en attente</dt><dd>{h.odoo_pending_outbox}</dd></div>
            </dl>
          )}
          <div className="row ops-actions">
            <button className="btn btn--primary" onClick={() => setConfirm(true)}>Relancer la synchronisation Odoo</button>
            {result && <span className="muted small">Dernier résultat : {result.sent} envoyé(s), {result.failed} échec(s), {result.reset} remis en file.</span>}
          </div>
        </section>
      )}

      <section className="card card--table" aria-label="Rejets d’ingestion">
        <div className="card__head card__head--pad">
          <h3>Rejets d’ingestion</h3>
          <button className="btn btn--ghost btn--sm" onClick={errors.reload}>Actualiser</button>
        </div>
        {!errors.data && errors.loading && <Loading label="Chargement des rejets…" />}
        {errors.error && <div className="pad"><ErrorBox error={errors.error} onRetry={errors.reload} compact /></div>}
        {errors.data && errors.data.length === 0 && <Empty title="Aucun rejet d’ingestion" hint="Toutes les mesures reçues ont été acceptées." />}
        {errors.data && errors.data.length > 0 && (
          <table className="table">
            <thead><tr><th>Reçu le</th><th>Machine</th><th>Code</th><th>Détail</th><th>Aperçu du message</th></tr></thead>
            <tbody>
              {errors.data.map((e) => (
                <tr key={e.error_id}>
                  <td title={fmtUtc(e.received_at)}>{fmtDateTime(e.received_at)}</td>
                  <td>{e.machine_id || '—'}</td>
                  <td><code>{e.error_code}</code></td>
                  <td className="wrap">{e.error_detail}</td>
                  <td className="wrap">{e.payload_preview ? <code>{e.payload_preview}</code> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {confirm && (
        <div className="overlay" role="presentation" onClick={() => !busy && setConfirm(false)}>
          <div className="dialog" role="dialog" aria-modal="true" aria-label="Confirmer la relance Odoo" onClick={(e) => e.stopPropagation()}>
            <h3>Relancer la synchronisation Odoo ?</h3>
            <p className="muted">Les éléments en échec seront remis en file puis renvoyés. L’opération est exécutée par le serveur.</p>
            <div className="row">
              <button className="btn btn--primary" disabled={busy} onClick={retry}>{busy ? 'Relance…' : 'Confirmer'}</button>
              <button className="btn btn--ghost" disabled={busy} onClick={() => setConfirm(false)}>Annuler</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
