export const STATUS = {
  normal:   { label: 'Normal',        color: '#158052', soft: '#E6F4EE', glyph: '●' },
  warning:  { label: 'Avertissement', color: '#C27803', soft: '#FEF3C7', glyph: '▲' },
  critical: { label: 'Critique',      color: '#C82829', soft: '#FEE2E2', glyph: '■' },
  offline:  { label: 'Hors ligne',    color: '#52606D', soft: '#E2E8F0', glyph: '○' },
}

export const UNKNOWN_STATUS = { label: 'Inconnu', color: '#52606D', soft: '#E2E8F0', glyph: '?' }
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
