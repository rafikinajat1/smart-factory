import { ApiError, ERROR_MESSAGES } from './api.js'

export const SCENARIOS = [
  { id: 'normal',          label: 'Normal (45 °C / 0,10 g)' },
  { id: 'warning',         label: 'Avertissement (65 °C / 0,10 g)' },
  { id: 'critical',        label: 'Critique température (75 °C / 0,10 g)' },
  { id: 'vibration',       label: 'Critique vibration (45 °C / 0,55 g)' },
  { id: 'offline',         label: 'Hors ligne' },
  { id: 'vide',            label: 'Aucune donnée' },
  { id: 'erreur-reseau',   label: 'Erreur réseau' },
  { id: 'erreur-serveur',  label: 'Erreur serveur 500' },
  { id: 'session-expiree', label: 'Session expirée (401)' },
]

const THRESHOLDS = {
  temp_warning_c: 60,
  temp_critical_c: 70,
  vib_warning_g: 0.3,
  vib_critical_g: 0.5,
  offline_timeout_seconds: 30,
}

const SPEC = {
  normal:    { t: 45.2, v: 0.12, status: 'normal',   reason: 'Valeurs dans les limites.' },
  warning:   { t: 65.0, v: 0.10, status: 'warning',  reason: 'Température en avertissement (65.00 °C >= 60.00 °C)' },
  critical:  { t: 75.0, v: 0.10, status: 'critical', reason: 'Température critique (75.00 °C >= 70.00 °C)' },
  vibration: { t: 45.0, v: 0.55, status: 'critical', reason: 'Vibration critique (0.55 g >= 0.50 g)' },
  offline:   { t: 45.2, v: 0.12, status: 'offline',  reason: 'Aucune mesure valide depuis 94 s (délai 30 s).' },
}

const STEP_S = 5
const COUNT = 240
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
const delay = (ms = 120) => new Promise((r) => setTimeout(r, ms))
const wobble = (i, amp) => Math.sin(i * 1.7) * amp

export function createMockClient({ getRole = () => 'operator', onUnauthorized } = {}) {
  let scenario = 'normal'
  const acked = new Map()

  const spec = () => SPEC[scenario] || SPEC.normal
  const guard = async () => {
    await delay()
    if (scenario === 'erreur-reseau') throw new ApiError('network', 0, ERROR_MESSAGES.network)
    if (scenario === 'erreur-serveur') throw new ApiError('server', 500, ERROR_MESSAGES.server)
    if (scenario === 'session-expiree') {
      onUnauthorized?.()
      throw new ApiError('auth', 401, ERROR_MESSAGES.auth)
    }
  }

  const lastMeasuredMs = () => Date.now() - (scenario === 'offline' ? 94000 : 2000)

  function series() {
    const end = lastMeasuredMs()
    const s = spec()
    const out = []
    for (let k = 0; k < COUNT; k++) {
      const i = COUNT - 1 - k
      const ms = end - i * STEP_S * 1000
      let t = 45 + wobble(k, 0.8), v = 0.1 + Math.abs(wobble(k, 0.02)), status = 'normal'
      if (scenario !== 'normal' && k >= 140 && k < 180) { t = 61 + (k - 140) * 0.12; status = 'warning' }
      if (scenario !== 'normal' && k >= 180) { t = s.t + wobble(k, 0.3); v = s.v; status = s.status === 'offline' ? 'normal' : s.status }
      if (scenario === 'normal') { t = s.t + wobble(k, 0.8); v = s.v + Math.abs(wobble(k, 0.02)) }
      out.push({
        measurement_id: `demo-${String(k).padStart(4, '0')}`,
        machine_id: 'MP-01',
        measured_at: iso(ms),
        received_at: iso(ms),
        temperature_c: Math.round(t * 10) / 10,
        temperature_unit: 'C',
        vibration_rms_g: Math.round(v * 100) / 100,
        vibration_unit: 'g',
        vibration_method: 'rms',
        simulated: true,
        computed_status: status,
      })
    }
    return out
  }

  function machineSummary() {
    const s = spec()
    const empty = scenario === 'vide'
    const last = lastMeasuredMs()
    const stale = scenario === 'offline'
    return {
      machine_id: 'MP-01',
      name: 'Motopompe MP-01 (Machine X)',
      location: 'Maquette Smart Factory',
      status: empty ? 'offline' : s.status,
      data_quality: empty ? 'unknown' : stale ? 'stale' : 'ok',
      status_reason: empty ? 'Aucune mesure reçue pour le moment.' : s.reason,
      is_stale: stale || empty,
      seconds_since_last_measurement: empty ? null : stale ? 94 : 2.1,
      last_measurement_id: empty ? null : 'demo-0239',
      last_measured_at: empty ? null : iso(last),
      last_received_at: empty ? null : iso(last),
      last_temperature_c: empty ? null : s.t,
      last_vibration_rms_g: empty ? null : s.v,
      last_simulated: empty ? null : true,
      last_error_at: null,
      last_error_reason: null,
      active_alerts_count: empty || scenario === 'normal' ? 0 : 1,
      odoo_equipment_id: null,
      thresholds: THRESHOLDS,
    }
  }

  function allAlerts() {
    const now = Date.now()
    const base = (o) => ({
      machine_id: 'MP-01', resolved_at: null, resolution_reason: null, acknowledged_by: null, acknowledged_at: null,
      ack_note: null, trigger_measurement_id: null, trigger_temperature_c: null, trigger_vibration_rms_g: null,
      trigger_simulated: true, odoo_request_id: null, condition_status: 'active', ack_status: 'unacknowledged', ...o,
    })
    const list = [
      base({
        alert_id: 'demo-a-003', level: 'offline', reason: 'Aucune mesure valide depuis plus de 30 s.',
        started_at: iso(now - 26 * 3600e3), resolved_at: iso(now - 26 * 3600e3 + 240e3),
        resolution_reason: 'Mesures reçues de nouveau.', condition_status: 'resolved',
      }),
      base({
        alert_id: 'demo-a-002', level: 'warning', reason: 'Température en avertissement (62.40 °C >= 60.00 °C)',
        started_at: iso(now - 5 * 3600e3), resolved_at: iso(now - 5 * 3600e3 + 600e3),
        resolution_reason: 'Retour à la normale.', condition_status: 'resolved',
        trigger_measurement_id: 'demo-0101', trigger_temperature_c: 62.4, trigger_vibration_rms_g: 0.11,
      }),
      base({
        alert_id: 'demo-a-001', level: 'critical', reason: 'Température critique (74.10 °C >= 70.00 °C)',
        started_at: iso(now - 3 * 3600e3), resolved_at: iso(now - 3 * 3600e3 + 900e3),
        resolution_reason: 'Retour à la normale.', condition_status: 'resolved', ack_status: 'acknowledged',
        acknowledged_by: 'operator', acknowledged_at: iso(now - 3 * 3600e3 + 120e3), ack_note: 'Vu, contrôle prévu.',
        trigger_measurement_id: 'demo-0042', trigger_temperature_c: 74.1, trigger_vibration_rms_g: 0.1,
        odoo_request_id: 1042,
      }),
    ]
    const s = spec()
    if (scenario !== 'normal' && scenario !== 'vide') {
      list.unshift(base({
        alert_id: `demo-live-${scenario}`,
        level: s.status === 'offline' ? 'offline' : s.status,
        reason: s.reason,
        started_at: iso(now - 4 * 60e3),
        trigger_measurement_id: scenario === 'offline' ? null : 'demo-0200',
        trigger_temperature_c: scenario === 'offline' ? null : s.t,
        trigger_vibration_rms_g: scenario === 'offline' ? null : s.v,
      }))
    }
    return list.map((a) => {
      const k = acked.get(a.alert_id)
      return k ? { ...a, ack_status: 'acknowledged', acknowledged_by: k.by, acknowledged_at: k.at, ack_note: k.note } : a
    })
  }

  return {
    isDemo: true,
    scenarios: SCENARIOS,
    getScenario: () => scenario,
    setScenario: (id) => { scenario = id },

    async health() {
      await delay(60)
      return { status: 'ok', database: 'ok', mqtt_connected: true, odoo_enabled: false, odoo_pending_outbox: 0, timestamp_utc: iso(Date.now()) }
    },
    async login(username) {
      await delay(200)
      const role = ['viewer', 'operator', 'admin'].includes(username) ? username : 'viewer'
      return { access_token: 'demo-token-sans-valeur', token_type: 'bearer', expires_in_minutes: 480, username: username || 'demo', role }
    },
    async me() { await guard(); return { username: 'demo', role: getRole() } },
    async machines() { await guard(); return [machineSummary()] },
    async latest(machineId) {
      await guard()
      if (machineId !== 'MP-01') throw new ApiError('notfound', 404, ERROR_MESSAGES.notfound)
      const all = series()
      return { machine: machineSummary(), latest_measurement: scenario === 'vide' ? null : all[all.length - 1] }
    },
    async measurements(machineId, { from, to, simulated, limit = 100, offset = 0 } = {}) {
      await guard()
      if (machineId !== 'MP-01') throw new ApiError('notfound', 404, ERROR_MESSAGES.notfound)
      if (from && to && new Date(from) > new Date(to)) throw new ApiError('validation', 400, ERROR_MESSAGES.validation)
      let items = scenario === 'vide' ? [] : series().reverse()
      if (from) items = items.filter((m) => new Date(m.measured_at) >= new Date(from))
      if (to) items = items.filter((m) => new Date(m.measured_at) <= new Date(to))
      if (simulated === true || simulated === 'true') items = items.filter((m) => m.simulated)
      if (simulated === false || simulated === 'false') items = []
      return { machine_id: machineId, total: items.length, limit, offset, items: items.slice(offset, offset + limit) }
    },
    async alerts({ level, condition_status, ack_status, limit = 100, offset = 0 } = {}) {
      await guard()
      let items = allAlerts()
      if (level) items = items.filter((a) => a.level === level)
      if (condition_status) items = items.filter((a) => a.condition_status === condition_status)
      if (ack_status) items = items.filter((a) => a.ack_status === ack_status)
      return { total: items.length, limit, offset, items: items.slice(offset, offset + limit) }
    },
    async ingestionErrors({ limit = 50 } = {}) {
      await guard()
      if (getRole() === 'viewer') throw new ApiError('forbidden', 403, ERROR_MESSAGES.forbidden)
      const now = Date.now()
      const items = scenario === 'vide' ? [] : [
        { error_id: 3, received_at: iso(now - 8 * 60e3), topic: 'smartfactory/MP-01/telemetry', payload_preview: '{"temperature_c": 412.0, ...}', error_code: 'OUT_OF_RANGE', error_detail: 'Température hors plage physique (412.0 °C)', machine_id: 'MP-01', measurement_id: null },
        { error_id: 2, received_at: iso(now - 95 * 60e3), topic: 'smartfactory/MP-01/telemetry', payload_preview: '{"vibration_rms_g": "abc", ...}', error_code: 'INVALID_TYPE', error_detail: 'vibration_rms_g doit être numérique', machine_id: 'MP-01', measurement_id: null },
        { error_id: 1, received_at: iso(now - 5 * 3600e3), topic: 'smartfactory/MP-01/telemetry', payload_preview: null, error_code: 'MALFORMED_JSON', error_detail: 'JSON illisible', machine_id: null, measurement_id: null },
      ]
      return items.slice(0, limit)
    },
    async odooRetry() {
      await guard()
      if (getRole() !== 'admin') throw new ApiError('forbidden', 403, ERROR_MESSAGES.forbidden)
      await delay(300)
      return { reset: 0, processed: 0, sent: 0, failed: 0 }
    },
    async ack(alertId, note) {
      await guard()
      if (getRole() === 'viewer') throw new ApiError('forbidden', 403, ERROR_MESSAGES.forbidden)
      const found = allAlerts().find((a) => a.alert_id === alertId)
      if (!found) throw new ApiError('notfound', 404, ERROR_MESSAGES.notfound)
      acked.set(alertId, { by: getRole(), at: iso(Date.now()), note: note || null })
      return allAlerts().find((a) => a.alert_id === alertId)
    },
  }
}
