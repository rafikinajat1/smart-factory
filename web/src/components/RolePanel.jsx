import { useState } from 'react'
import { useSession } from '../session.jsx'
import { useAsync } from '../hooks.js'
import { LevelBadge } from './Badges.jsx'
import { useToast } from './Toast.jsx'
import Icon from './Icons.jsx'
import { errorMessage } from '../lib/api.js'
import { atLeast, roleLabel, ROLE_TASKS } from '../lib/roles.js'
import { fmtTime } from '../lib/format.js'

export default function RolePanel({ goTo }) {
  const { api, session, machineId } = useSession()
  const toast = useToast()
  const role = session.role
  const canAck = atLeast(role, 'operator')
  const [busyId, setBusyId] = useState(null)

  const todo = useAsync(
    () => api.alerts({ machine_id: machineId, condition_status: 'active', ack_status: 'unacknowledged', limit: 5 }),
    [api, machineId, role],
    { intervalMs: 10000, enabled: canAck },
  )
  const items = todo.data?.items || []

  async function ack(a) {
    setBusyId(a.alert_id)
    try {
      await api.ack(a.alert_id)
      toast.push('Alerte acquittée.', 'success')
      await todo.reload()
    } catch (e) {
      toast.push(errorMessage(e), 'error')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className={`role-panel role-panel--${role}`} aria-label={`Espace ${roleLabel(role)}`}>
      <div className="role-panel__intro">
        <span className="role-panel__icon"><Icon name={role === 'admin' ? 'settings' : role === 'operator' ? 'wrench' : 'eye'} /></span>
        <div>
          <h2>Espace {roleLabel(role)}</h2>
          <ul className="role-panel__tasks">
            {(ROLE_TASKS[role] || []).map((t) => <li key={t}>{t}</li>)}
          </ul>
        </div>
      </div>

      <div className="role-panel__work">
        {!canAck && (
          <>
            <p className="muted small">Accès en lecture seule. Les actions de traitement sont réservées aux rôles autorisés par le serveur.</p>
            <div className="row">
              <button className="btn btn--sm" onClick={() => goTo('alertes')}>Voir les alertes</button>
              <button className="btn btn--ghost btn--sm" onClick={() => goTo('historique')}>Consulter l’historique</button>
            </div>
          </>
        )}

        {canAck && (
          <>
            <div className="card__head">
              <h3>À traiter maintenant</h3>
              <button className="btn btn--ghost btn--sm" onClick={() => goTo('alertes')}>Toutes les alertes</button>
            </div>
            {!todo.data && todo.loading && <div className="skeleton skeleton--sm" />}
            {!todo.data && todo.error && <p className="muted small">File de travail indisponible pour le moment.</p>}
            {todo.data && items.length === 0 && <p className="role-panel__ok"><Icon name="alert" size={16} /> Aucune alerte active en attente d’acquittement.</p>}
            {items.length > 0 && (
              <ul className="mini-list mini-list--ack">
                {items.map((a) => (
                  <li key={a.alert_id}>
                    <span className="mini-list__time">{fmtTime(a.started_at)}</span>
                    <span className="mini-list__text">{a.reason}</span>
                    <span className="mini-list__tags">
                      <LevelBadge level={a.level} />
                      <button className="btn btn--primary btn--sm" disabled={busyId === a.alert_id} onClick={() => ack(a)}>
                        {busyId === a.alert_id ? '…' : 'Acquitter'}
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <div className="row">
              <button className="btn btn--ghost btn--sm" onClick={() => goTo('operations')}>
                {role === 'admin' ? 'Opérations et système' : 'Diagnostic d’ingestion'}
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
