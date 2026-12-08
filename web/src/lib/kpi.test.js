import { describe, it, expect } from 'vitest'
import { computeMaintenanceKpis, fmtPct, fmtSpan } from './kpi.js'

const NOW = Date.parse('2026-12-08T12:00:00Z')
const at = (minAgo) => new Date(NOW - minAgo * 60000).toISOString()
const alert = (o) => ({ level: 'warning', condition_status: 'active', ack_status: 'unacknowledged', resolved_at: null, acknowledged_at: null, ...o })

describe('KPI de maintenance', () => {
  it('MTTR, MTTA, taux et MTBF sur un jeu connu', () => {
    const alerts = [
      alert({ alert_id: 'a', level: 'critical', started_at: at(600), resolved_at: at(580), condition_status: 'resolved', ack_status: 'acknowledged', acknowledged_at: at(595) }),
      alert({ alert_id: 'b', level: 'offline', started_at: at(300), resolved_at: at(280), condition_status: 'resolved' }),
      alert({ alert_id: 'c', level: 'warning', started_at: at(60) }),
    ]
    const k = computeMaintenanceKpis(alerts, { now: NOW, days: 1 })
    expect(k.total).toBe(3)
    expect(k.resolved).toBe(2)
    expect(k.mttrMs).toBe(20 * 60000)
    expect(k.mttaMs).toBe(5 * 60000)
    expect(k.active).toBe(1)
    expect(k.activeUnacked).toBe(1)
    expect(k.incidents).toBe(2)
    expect(k.downtimeMs).toBe(40 * 60000)
    expect(k.availability).toBeCloseTo(1 - 40 / 1440, 6)
    expect(k.mtbfMs).toBeCloseTo((1440 - 40) * 60000 / 2, 0)
    expect(k.ackRate).toBeCloseTo(1 / 3)
    expect(k.byLevel.find((l) => l.level === 'critical').count).toBe(1)
  })
  it('fusionne les arrêts qui se chevauchent', () => {
    const alerts = [
      alert({ level: 'critical', started_at: at(100), resolved_at: at(60), condition_status: 'resolved' }),
      alert({ level: 'offline', started_at: at(80), resolved_at: at(40), condition_status: 'resolved' }),
    ]
    expect(computeMaintenanceKpis(alerts, { now: NOW, days: 1 }).downtimeMs).toBe(60 * 60000)
  })
  it('aucune alerte : pas de valeur inventée', () => {
    const k = computeMaintenanceKpis([], { now: NOW, days: 7 })
    expect(k.total).toBe(0)
    expect(k.mttrMs).toBeNull()
    expect(k.mtbfMs).toBeNull()
    expect(k.ackRate).toBeNull()
  })
  it('ignore les alertes hors période', () => {
    const k = computeMaintenanceKpis([alert({ started_at: at(60 * 24 * 10) })], { now: NOW, days: 7 })
    expect(k.total).toBe(0)
  })
  it('formatage', () => {
    expect(fmtPct(0.9567)).toBe('95,7 %')
    expect(fmtPct(null)).toBe('—')
    expect(fmtSpan(20 * 60000)).toBe('20 min 00 s')
    expect(fmtSpan(null)).toBe('—')
  })
})
