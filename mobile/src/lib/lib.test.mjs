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
