import test from 'node:test'
import assert from 'node:assert/strict'
import { fmtNum, fmtTemp, fmtVib, fmtDuration, fmtDateTime } from './format.js'
import { statusMeta, STATUS } from './status.js'
import { createMockClient } from './mock.js'
import { createHttpClient } from './api.js'
import { normalizeApiUrl, isLoopback, isInsecure } from './url.js'

test('formats', () => {
  assert.equal(fmtTemp(75), '75,0 °C')
  assert.equal(fmtVib(0.1), '0,10 g')
  assert.equal(fmtNum(null), '—')
  assert.equal(fmtDuration(94), '1 min 34 s')
  assert.match(fmtDateTime('2026-12-06T12:00:00Z'), /^\d\d\/\d\d\/2026 \d\d:\d\d:\d\d$/)
})

test('offline n’est jamais présenté comme normal', () => {
  assert.notEqual(statusMeta('offline').color, STATUS.normal.color)
  assert.equal(statusMeta('x').label, 'Inconnu')
})

test('adresse du serveur', () => {
  assert.equal(normalizeApiUrl('192.168.1.20:8000/'), 'http://192.168.1.20:8000')
  assert.equal(normalizeApiUrl('https://api.exemple.ma/api'), 'https://api.exemple.ma')
  assert.equal(normalizeApiUrl('  '), '')
  assert.ok(isLoopback('http://localhost:8000'))
  assert.ok(!isLoopback('http://192.168.1.20:8000'))
  assert.ok(isInsecure('http://x'))
  assert.ok(!isInsecure('https://x'))
})

test('mock : scénarios, 403 viewer, erreurs', async () => {
  const api = createMockClient({ getRole: () => 'viewer' })
  api.setScenario('offline')
  const l = await api.latest('MP-01')
  assert.equal(l.machine.status, 'offline')
  assert.equal(l.machine.data_quality, 'stale')
  api.setScenario('critical')
  const a = await api.alerts({ condition_status: 'active' })
  assert.equal(a.items[0].level, 'critical')
  await assert.rejects(api.ack(a.items[0].alert_id), { kind: 'forbidden' })
  api.setScenario('erreur-reseau')
  await assert.rejects(api.machines(), { kind: 'network' })
})

test('client HTTP : 401 métier déconnecte, 401 login non', async () => {
  let out = 0
  globalThis.fetch = async () => ({ ok: false, status: 401, json: async () => ({}) })
  const c = createHttpClient({ baseUrl: 'http://x', getToken: () => 't', onUnauthorized: () => out++ })
  await assert.rejects(c.machines(), { kind: 'auth' })
  assert.equal(out, 1)
  await assert.rejects(c.login('a', 'b'), { kind: 'credentials' })
  assert.equal(out, 1)
})

import { computeMaintenanceKpis, fmtPct, fmtSpan } from './kpi.js'

test('KPI de maintenance : MTTR, MTTA, disponibilité, MTBF', () => {
  const NOW = Date.parse('2026-12-08T12:00:00Z')
  const at = (m) => new Date(NOW - m * 60000).toISOString()
  const base = { condition_status: 'active', ack_status: 'unacknowledged', resolved_at: null, acknowledged_at: null }
  const k = computeMaintenanceKpis([
    { ...base, level: 'critical', started_at: at(600), resolved_at: at(580), condition_status: 'resolved', ack_status: 'acknowledged', acknowledged_at: at(595) },
    { ...base, level: 'offline', started_at: at(300), resolved_at: at(280), condition_status: 'resolved' },
    { ...base, level: 'warning', started_at: at(60) },
  ], { now: NOW, days: 1 })
  assert.equal(k.total, 3)
  assert.equal(k.mttrMs, 20 * 60000)
  assert.equal(k.mttaMs, 5 * 60000)
  assert.equal(k.downtimeMs, 40 * 60000)
  assert.ok(Math.abs(k.availability - (1 - 40 / 1440)) < 1e-9)
  assert.equal(k.activeUnacked, 1)
  const none = computeMaintenanceKpis([], { now: NOW, days: 7 })
  assert.equal(none.mttrMs, null)
  assert.equal(none.mtbfMs, null)
  assert.equal(fmtPct(0.9567), '95,7 %')
  assert.equal(fmtSpan(null), '—')
})

test('KPI sur les alertes du mock (scénario normal)', async () => {
  const api = createMockClient({ getRole: () => 'viewer' })
  const r = await api.alerts({ limit: 500 })
  const k = computeMaintenanceKpis(r.items, { now: Date.now(), days: 30 })
  assert.equal(k.total, 3)
  assert.equal(k.resolved, 3)
  assert.ok(k.availability > 0.99 && k.availability < 1)
})
