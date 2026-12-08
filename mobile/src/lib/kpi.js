// KPI de maintenance calculés côté interface à partir de GET /api/alerts.
// Aucun niveau d'alerte n'est recalculé : on utilise `level` tel que fourni par le backend.

const DAY_MS = 86400e3
export const LEVELS = ['warning', 'critical', 'offline']
// Un « incident » = alerte critique ou hors ligne (indisponibilité de la machine ou des données).
const INCIDENT_LEVELS = ['critical', 'offline']

export const RANGES = [
  { id: '7', label: '7 derniers jours', days: 7 },
  { id: '30', label: '30 derniers jours', days: 30 },
  { id: '90', label: '90 derniers jours', days: 90 },
  { id: 'all', label: 'Toute la période', days: null },
]

const ts = (iso) => {
  const v = iso ? new Date(iso).getTime() : NaN
  return Number.isFinite(v) ? v : null
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

const pad = (n) => String(n).padStart(2, '0')
const dayKey = (ms) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function mergedDuration(intervals) {
  const sorted = intervals.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0])
  let total = 0
  let curStart = null
  let curEnd = null
  for (const [a, b] of sorted) {
    if (curEnd === null || a > curEnd) {
      if (curEnd !== null) total += curEnd - curStart
      curStart = a
      curEnd = b
    } else if (b > curEnd) {
      curEnd = b
    }
  }
  if (curEnd !== null) total += curEnd - curStart
  return total
}

export function computeMaintenanceKpis(alerts, { now = Date.now(), days = null } = {}) {
  const list = (alerts || []).filter((a) => ts(a.started_at) !== null && ts(a.started_at) <= now)
  const earliest = list.length ? Math.min(...list.map((a) => ts(a.started_at))) : now
  const start = days ? now - days * DAY_MS : earliest
  const inWindow = list.filter((a) => ts(a.started_at) >= start)
  const windowMs = Math.max(now - start, 1)

  const resolved = inWindow.filter((a) => a.condition_status === 'resolved' && ts(a.resolved_at) !== null)
  const acked = inWindow.filter((a) => a.ack_status === 'acknowledged' && ts(a.acknowledged_at) !== null)
  const active = inWindow.filter((a) => a.condition_status === 'active')

  const repair = (a) => ts(a.resolved_at) - ts(a.started_at)
  const ackDelay = (a) => ts(a.acknowledged_at) - ts(a.started_at)

  const incidents = inWindow.filter((a) => INCIDENT_LEVELS.includes(a.level))
  const downtimeMs = mergedDuration(
    incidents.map((a) => {
      const a0 = Math.max(ts(a.started_at), start)
      const a1 = Math.min(a.condition_status === 'resolved' && ts(a.resolved_at) !== null ? ts(a.resolved_at) : now, now)
      return [a0, a1]
    }),
  )

  // Séries journalières (jour local) pour le graphique d'évolution.
  const first = new Date(start)
  first.setHours(0, 0, 0, 0)
  const buckets = new Map()
  for (let d = first.getTime(), n = 0; d <= now && n < 120; d += DAY_MS, n++) {
    const k = dayKey(d)
    if (!buckets.has(k)) buckets.set(k, { key: k, label: `${pad(new Date(d).getDate())}/${pad(new Date(d).getMonth() + 1)}`, values: { warning: 0, critical: 0, offline: 0 } })
  }
  inWindow.forEach((a) => {
    const b = buckets.get(dayKey(ts(a.started_at)))
    if (b && LEVELS.includes(a.level)) b.values[a.level] += 1
  })

  const byLevel = LEVELS.map((level) => {
    const items = inWindow.filter((a) => a.level === level)
    return {
      level,
      count: items.length,
      mttrMs: mean(items.filter((a) => resolved.includes(a)).map(repair)),
      mttaMs: mean(items.filter((a) => acked.includes(a)).map(ackDelay)),
    }
  })

  const total = inWindow.length
  return {
    total,
    active: active.length,
    activeUnacked: active.filter((a) => a.ack_status !== 'acknowledged').length,
    resolved: resolved.length,
    acked: acked.length,
    incidents: incidents.length,
    windowMs,
    downtimeMs,
    mttrMs: mean(resolved.map(repair)),
    mttaMs: mean(acked.map(ackDelay)),
    mtbfMs: incidents.length ? Math.max(windowMs - downtimeMs, 0) / incidents.length : null,
    availability: total || days ? 1 - Math.min(downtimeMs / windowMs, 1) : null,
    ackRate: total ? acked.length / total : null,
    resolutionRate: total ? resolved.length / total : null,
    daily: [...buckets.values()],
    byLevel,
  }
}

export const fmtPct = (v, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : `${(v * 100).toFixed(d).replace('.', ',')} %`)

export function fmtSpan(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) return '—'
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} min ${pad(s % 60)} s`
  const h = Math.floor(m / 60)
  if (h < 48) return `${h} h ${pad(m % 60)} min`
  const d = Math.floor(h / 24)
  return `${d} j ${pad(h % 24)} h`
}
