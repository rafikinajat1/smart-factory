export const STATUS = {
  normal:   { label: 'Normal',        color: 'var(--ok)', soft: 'var(--ok-soft)', glyph: '●' },
  warning:  { label: 'Avertissement', color: 'var(--warn)', soft: 'var(--warn-soft)', glyph: '▲' },
  critical: { label: 'Critique',      color: 'var(--crit)', soft: 'var(--crit-soft)', glyph: '■' },
  offline:  { label: 'Hors ligne',    color: 'var(--off)', soft: 'var(--off-soft)', glyph: '○' },
}

export const UNKNOWN_STATUS = { label: 'Inconnu', color: 'var(--off)', soft: 'var(--off-soft)', glyph: '?' }
export const statusMeta = (s) => STATUS[s] || UNKNOWN_STATUS

export const DATA_QUALITY = {
  ok:      { label: 'Données à jour' },
  stale:   { label: 'Données périmées' },
  invalid: { label: 'Données invalides' },
  unknown: { label: 'Qualité inconnue' },
}

export const qualityLabel = (q) => (DATA_QUALITY[q] || DATA_QUALITY.unknown).label

export const CONDITION = {
  active:   'Active',
  resolved: 'Résolue',
}

export const ACK = {
  unacknowledged: 'Non acquittée',
  acknowledged:   'Acquittée (vue)',
}

export const LEVEL_LABEL = {
  warning: 'Avertissement',
  critical: 'Critique',
  offline: 'Hors ligne',
}
