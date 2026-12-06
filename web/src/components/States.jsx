import { errorMessage } from '../lib/api.js'

export const Loading = ({ label = 'Chargement…' }) => (
  <div className="state" role="status" aria-live="polite">
    <span className="spinner" aria-hidden="true" />
    <span>{label}</span>
  </div>
)

export const Empty = ({ title, hint, action }) => (
  <div className="state state--empty">
    <strong>{title}</strong>
    {hint && <p>{hint}</p>}
    {action}
  </div>
)

export function ErrorBox({ error, onRetry, compact = false }) {
  if (!error) return null
  const title = error.kind === 'forbidden'
    ? 'Action refusée (403)'
    : error.kind === 'network' || error.kind === 'timeout'
      ? 'Connexion impossible'
      : 'Erreur'

  return (
    <div className={`errorbox ${compact ? 'errorbox--compact' : ''}`} role="alert" data-kind={error.kind}>
      <div>
        <strong>{title}</strong>
        <p>{errorMessage(error)}</p>
      </div>
      {onRetry && <button className="btn btn--ghost btn--sm" onClick={onRetry}>Réessayer</button>}
    </div>
  )
}

export function Pagination({ total, limit, offset, onChange, disabled }) {
  if (!total) return null
  const from = offset + 1
  const to = Math.min(offset + limit, total)
  return (
    <nav className="pager" aria-label="Pagination">
      <span>{from}–{to} sur {total}</span>
      <div className="pager__actions">
        <button className="btn btn--ghost btn--sm" disabled={disabled || offset <= 0} onClick={() => onChange(Math.max(0, offset - limit))}>
          Précédent
        </button>
        <button className="btn btn--ghost btn--sm" disabled={disabled || offset + limit >= total} onClick={() => onChange(offset + limit)}>
          Suivant
        </button>
      </div>
    </nav>
  )
}
