import React from 'react'
import { ScrollView, View, Text, RefreshControl, StyleSheet } from 'react-native'
import { useApp } from '../context'
import { useAsync } from '../hooks'
import { REFRESH_MS } from '../lib/config'
import { Badge, SimTag, Tag, Chip, Card, Gauge, KV, Loading, Empty, ErrorBox, Button } from '../components/ui'
import { fmtDateTime, fmtDuration, fmtTime } from '../lib/format'
import { statusMeta, qualityLabel } from '../lib/status'
import { C, R, SHADOW } from '../theme'

export default function MachineScreen({ goTo }) {
  const { api, machineId, setMachineId, machines } = useApp()
  const { data, error, loading, reload, updatedAt } = useAsync(() => api.latest(machineId), [api, machineId], { intervalMs: REFRESH_MS })

  if (!data && loading) return <Loading label="Chargement de la télémétrie…" />
  if (!data) return <ScrollView contentContainerStyle={{ padding: 14 }}><ErrorBox error={error} onRetry={reload} /></ScrollView>

  const m = data.machine
  const meas = data.latest_measurement
  const th = m.thresholds
  const sm = statusMeta(m.status)
  const offline = m.status === 'offline'
  const temp = meas ? meas.temperature_c : m.last_temperature_c
  const vib = meas ? meas.vibration_rms_g : m.last_vibration_rms_g
  const simulated = meas ? meas.simulated : m.last_simulated
  const noData = temp == null && vib == null

  return (
    <ScrollView contentContainerStyle={{ padding: 14 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}>
      {machines && machines.length > 1 ? (
        <View style={st.machineBar}>
          {machines.map((item) => (
            <Chip key={item.machine_id} label={item.machine_id} on={item.machine_id === machineId} onPress={() => setMachineId(item.machine_id)} />
          ))}
        </View>
      ) : null}

      {error ? <ErrorBox error={error} onRetry={reload} /> : null}

      <View style={[st.plate, { borderLeftColor: sm.color }]} accessibilityLabel={`État : ${sm.label}`}>
        <View style={st.row}>
          <Tag text={m.machine_id} />
          <SimTag simulated={simulated} />
          <Tag tone={m.data_quality === 'ok' ? 'ok' : 'warn'} text={qualityLabel(m.data_quality)} />
        </View>
        <Text style={st.name}>{m.name}</Text>
        <Text style={st.muted}>{m.location}</Text>

        <View style={[st.state, { backgroundColor: sm.soft }]}>
          <View style={st.stateHead}>
            <Badge status={m.status} big />
            {m.odoo_equipment_id != null ? <Tag text={`Odoo #${m.odoo_equipment_id}`} /> : null}
          </View>
          <Text style={st.reason}>{m.status_reason}</Text>
        </View>
      </View>

      {noData ? (
        <Empty title="Aucune mesure reçue">
          <Button title="Actualiser" onPress={reload} />
        </Empty>
      ) : (
        <>
          <Gauge label="Température" value={temp} unit="°C" decimals={1} warning={th.temp_warning_c} critical={th.temp_critical_c} dim={offline} />
          <Gauge label="Vibration RMS" value={vib} unit="g" decimals={2} warning={th.vib_warning_g} critical={th.vib_critical_g} dim={offline} />
        </>
      )}

      <Card>
        <View style={st.cardHead}>
          <Text style={st.sectionTitle}>Télémétrie</Text>
          <Text style={st.syncText}>{REFRESH_MS / 1000} s · {updatedAt ? fmtTime(updatedAt.toISOString()) : '—'}</Text>
        </View>
        <View style={st.kvGrid}>
          <KV k="Mesurée le" v={fmtDateTime(m.last_measured_at)} style={st.kvCell} />
          <KV k="Ancienneté" v={fmtDuration(m.seconds_since_last_measurement)} style={st.kvCell} />
          <KV k="Origine" v={simulated == null ? '—' : simulated ? 'Simulateur' : 'Capteurs réels'} style={st.kvCell} />
          <KV k="Timeout" v={`${th.offline_timeout_seconds} s`} style={st.kvCell} />
        </View>
        <KV k="Identifiant de mesure" v={m.last_measurement_id || '—'} style={{ marginBottom: 0 }} />
        {m.last_error_at ? (
          <Text style={st.warnBox}>Rejet le {fmtDateTime(m.last_error_at)} : {m.last_error_reason || 'erreur d’ingestion'}</Text>
        ) : null}
      </Card>

      <Card style={[st.kpiCard, m.active_alerts_count > 0 && { borderColor: 'rgba(200, 40, 41, 0.35)' }]}>
        <View>
          <Text style={st.sectionTitle}>Alertes actives</Text>
          <Text style={[st.count, m.active_alerts_count > 0 && { color: C.crit }]}>{m.active_alerts_count}</Text>
        </View>
        <Button title="Consulter" onPress={() => goTo('alertes')} />
      </Card>
    </ScrollView>
  )
}

const st = StyleSheet.create({
  machineBar: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  plate: {
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.line,
    borderLeftWidth: 6,
    borderRadius: R,
    padding: 15,
    marginBottom: 12,
    gap: 5,
    ...SHADOW,
  },
  name: { fontSize: 19, fontWeight: '700', color: C.ink, marginTop: 2 },
  muted: { color: C.muted, fontSize: 13 },
  row: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' },
  state: { borderRadius: 8, padding: 12, gap: 6, marginTop: 8 },
  stateHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  reason: { fontWeight: '600', color: '#1E293B', fontSize: 14 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { color: C.ink2, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  syncText: { color: C.muted, fontSize: 11, fontVariant: ['tabular-nums'] },
  kvGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  kvCell: { width: '48%' },
  kpiCard: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  count: { fontSize: 34, fontWeight: '700', color: C.ink, marginTop: 2, fontVariant: ['tabular-nums'] },
  warnBox: { backgroundColor: '#FEF3C7', color: '#78350F', padding: 8, borderRadius: 6, marginTop: 10, fontSize: 12 },
})
