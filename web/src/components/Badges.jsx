import { statusMeta, LEVEL_LABEL, CONDITION, ACK } from '../lib/status.js'

export function StatusBadge({ status, big = false }) {
  const m = statusMeta(status)
  return (
    <span className={`badge ${big ? 'badge--big' : ''}`} style={{ '--c': m.color, '--s': m.soft }} data-status={status}>
      <span aria-hidden="true" className="badge__glyph">{m.glyph}</span>
      {m.label}
    </span>
  )
}

export function LevelBadge({ level }) {
  const m = statusMeta(level)
  return (
    <span className="badge" style={{ '--c': m.color, '--s': m.soft }} data-level={level}>
      <span aria-hidden="true" className="badge__glyph">{m.glyph}</span>
      {LEVEL_LABEL[level] || level}
    </span>
  )
}

export function SimBadge({ simulated }) {
  if (simulated === null || simulated === undefined) return null
  return simulated
    ? <span className="tag tag--sim">Simulée</span>
    : <span className="tag tag--real">Réelle</span>
}

export const ConditionTag = ({ value }) => (
  <span className={`tag tag--${value}`}>{CONDITION[value] || value}</span>
)

export const AckTag = ({ value }) => (
  <span className={`tag tag--${value}`}>{ACK[value] || value}</span>
)
