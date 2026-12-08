const LABELS = { viewer: 'Viewer', operator: 'Opérateur', admin: 'Administrateur' }
const DESCRIPTIONS = {
  viewer: 'Lecture seule : machines, mesures, alertes et historique.',
  operator: 'Lecture et acquittement des alertes (droits fournis par le serveur).',
  admin: 'Droits opérateur et fonctions d’administration (droits fournis par le serveur).',
}

export const roleLabel = (role) => LABELS[role] || (role ? String(role) : '—')
export const roleDescription = (role) => DESCRIPTIONS[role] || 'Les droits sont définis et contrôlés par le serveur.'
export const initials = (name) => {
  const parts = String(name || '?').replace(/^demo-/, '').split(/[\s._-]+/).filter(Boolean)
  return (parts[0]?.[0] || '?').toUpperCase() + (parts[1]?.[0] || '').toUpperCase()
}

// Hiérarchie documentée dans docs/api.md (viewer < operator < admin).
// Sert UNIQUEMENT à adapter l'affichage : le serveur reste seul juge (403 géré partout).
const RANK = { viewer: 1, operator: 2, admin: 3 }
export const atLeast = (role, min) => (RANK[role] || 0) >= RANK[min]

export const ROLE_TASKS = {
  viewer: [
    'Consulter l’état de la machine et les mesures',
    'Suivre les alertes et leur historique',
    'Analyser les KPI de maintenance',
  ],
  operator: [
    'Prendre en charge et acquitter les alertes actives',
    'Contrôler les rejets d’ingestion (données invalides)',
    'Suivre la maintenance préventive',
  ],
  admin: [
    'Superviser l’état des services (base, MQTT, Odoo)',
    'Relancer la synchronisation Odoo',
    'Toutes les tâches opérateur',
  ],
}
