import React, { useCallback, useEffect, useRef, useState } from 'react'
import { FlatList, View, Text, Pressable, Modal, TextInput, ScrollView, KeyboardAvoidingView, Platform, StyleSheet } from 'react-native'
import { useApp } from '../context'
import { Badge, ConditionTag, AckTag, SimTag, Tag, Chip, KV, Loading, Empty, ErrorBox, Button } from '../components/ui'
import { errorMessage } from '../lib/api'
import { fmtDateTime, fmtTemp, fmtVib } from '../lib/format'
import { statusMeta } from '../lib/status'
import { C, R, SHADOW } from '../theme'

const PAGE = 25
const CAN_ACK = ['operator', 'admin']

export default function AlertsScreen() {
  const { api, session, machineId } = useApp()
  const [cond, setCond] = useState('active')
  const [level, setLevel] = useState('')
  const [ackFilter, setAckFilter] = useState('')
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [state, setState] = useState({ loading: true, error: null })
  const [openId, setOpenId] = useState(null)
  const seq = useRef(0)

  const load = useCallback(async (offset = 0, silent = false) => {
    const id = ++seq.current
    if (!silent) setState((s) => ({ ...s, loading: true, error: null }))
    try {
      const r = await api.alerts({
        machine_id: machineId,
        condition_status: cond || undefined,
        level: level || undefined,
        ack_status: ackFilter || undefined,
        limit: PAGE,
        offset,
      })
      if (id !== seq.current) return
      setTotal(r.total)
      setRows((prev) => (offset === 0 ? r.items : [...prev, ...r.items]))
      setState({ loading: false, error: null })
    } catch (error) {
      if (id === seq.current) setState({ loading: false, error })
    }
  }, [api, machineId, cond, level, ackFilter])

  useEffect(() => { setRows([]); load(0) }, [load])
  useEffect(() => { const t = setInterval(() => load(0, true), 10000); return () => clearInterval(t) }, [load])

  const selected = rows.find((a) => a.alert_id === openId)

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={rows}
        keyExtractor={(a) => a.alert_id}
        contentContainerStyle={{ padding: 14 }}
        refreshing={state.loading && rows.length > 0}
        onRefresh={() => load(0)}
        ListHeaderComponent={
          <View style={{ gap: 10, marginBottom: 12 }}>
            <View style={st.filterCard}>
              <View style={st.chips}>
                <Chip label="Actives" on={cond === 'active'} onPress={() => setCond('active')} />
                <Chip label="Résolues" on={cond === 'resolved'} onPress={() => setCond('resolved')} />
                <Chip label="Toutes" on={cond === ''} onPress={() => setCond('')} />
              </View>
              <View style={st.chips}>
                <Chip label="Tous niveaux" on={level === ''} onPress={() => setLevel('')} />
                <Chip label="Critique" on={level === 'critical'} onPress={() => setLevel('critical')} />
                <Chip label="Avert." on={level === 'warning'} onPress={() => setLevel('warning')} />
                <Chip label="Hors ligne" on={level === 'offline'} onPress={() => setLevel('offline')} />
              </View>
              <View style={st.chips}>
                <Chip label="Tout acquittement" on={ackFilter === ''} onPress={() => setAckFilter('')} />
                <Chip label="Non acquittées" on={ackFilter === 'unacknowledged'} onPress={() => setAckFilter('unacknowledged')} />
                <Chip label="Acquittées" on={ackFilter === 'acknowledged'} onPress={() => setAckFilter('acknowledged')} />
              </View>
            </View>
            {state.error ? <ErrorBox error={state.error} onRetry={() => load(0)} /> : null}
          </View>
        }
        renderItem={({ item: a }) => (
          <Pressable
            onPress={() => setOpenId(a.alert_id)}
            accessibilityRole="button"
            accessibilityLabel={`Alerte ${a.level}, ${a.reason}`}
            style={[st.item, { borderLeftColor: statusMeta(a.level).color }, a.condition_status === 'resolved' && { opacity: 0.75 }]}
          >
            <View style={st.tags}>
              <Badge level={a.level} />
              <ConditionTag value={a.condition_status} />
              <AckTag value={a.ack_status} />
              {a.odoo_request_id != null ? <Tag text={`Odoo #${a.odoo_request_id}`} /> : null}
            </View>
            <Text style={st.reason}>{a.reason}</Text>
            <Text style={st.muted}>
              Début {fmtDateTime(a.started_at)}{a.resolved_at ? ` · Résolue ${fmtDateTime(a.resolved_at)}` : ''}
            </Text>
          </Pressable>
        )}
        ListEmptyComponent={
          state.loading
            ? <Loading label="Chargement des alertes…" />
            : state.error
              ? null
              : <Empty title={cond === 'active' ? 'Aucune alerte active' : 'Aucune alerte'} />
        }
        ListFooterComponent={
          rows.length < total
            ? <Button title="Charger plus" onPress={() => load(rows.length)} disabled={state.loading} style={{ marginBottom: 24 }} />
            : <View style={{ height: 24 }} />
        }
      />

      {selected ? (
        <AlertModal
          alert={selected}
          role={session.role}
          canAck={CAN_ACK.includes(session.role)}
          onClose={() => setOpenId(null)}
          onAck={async (note) => { await api.ack(selected.alert_id, note); await load(0, true) }}
        />
      ) : null}
    </View>
  )
}

function AlertModal({ alert: a, canAck, role, onClose, onAck }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)

  async function submit() {
    setBusy(true)
    setErr(null)
    try { await onAck(note.trim() || undefined) }
    catch (e) { setErr(errorMessage(e)) }
    finally { setBusy(false) }
  }

  return (
    <Modal visible animationType="slide" onRequestClose={onClose} transparent>
      <View style={st.backdrop}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView style={st.sheet} keyboardShouldPersistTaps="handled">
            <View style={st.tags}>
              <Badge level={a.level} />
              <ConditionTag value={a.condition_status} />
              <AckTag value={a.ack_status} />
            </View>

            <Text style={[st.reason, { fontSize: 17, marginVertical: 12 }]}>{a.reason}</Text>

            <KV k="Identifiant" v={a.alert_id} />
            <KV k="Début" v={fmtDateTime(a.started_at)} />
            <KV k="Résolution" v={a.resolved_at ? fmtDateTime(a.resolved_at) : 'Condition active'} />
            {a.resolution_reason ? <KV k="Motif de résolution" v={a.resolution_reason} /> : null}
            {a.trigger_measurement_id ? (
              <View style={{ marginBottom: 10 }}>
                <KV k="Mesure déclenchante" v={a.trigger_measurement_id} />
                <KV k="Valeurs" v={`${fmtTemp(a.trigger_temperature_c)} · ${fmtVib(a.trigger_vibration_rms_g)}`} />
                <View style={{ alignSelf: 'flex-start' }}><SimTag simulated={a.trigger_simulated} /></View>
              </View>
            ) : null}
            {a.ack_status === 'acknowledged' ? (
              <KV k="Acquittée par" v={`${a.acknowledged_by || '—'} · ${fmtDateTime(a.acknowledged_at)}${a.ack_note ? `\n${a.ack_note}` : ''}`} />
            ) : null}
            {a.odoo_request_id != null ? <KV k="Demande Odoo" v={`n° ${a.odoo_request_id}`} /> : null}

            {a.ack_status === 'unacknowledged' ? (
              canAck ? (
                <View style={st.ackBox}>
                  <Text style={st.ackLabel}>Note (facultative)</Text>
                  <TextInput
                    style={st.input}
                    value={note}
                    onChangeText={setNote}
                    maxLength={500}
                    multiline
                    placeholder="Commentaire d’intervention…"
                    placeholderTextColor={C.muted}
                  />
                  {err ? <View style={st.err}><Text style={{ color: '#7F1D1D', fontSize: 13 }}>{err}</Text></View> : null}
                  <Button kind="primary" title={busy ? 'Acquittement…' : 'Acquitter l’alerte'} onPress={submit} disabled={busy} />
                </View>
              ) : (
                <Text style={[st.muted, st.ro]}>Rôle « {role} » : accès en lecture seule.</Text>
              )
            ) : null}

            <Button title="Fermer" kind="ghost" onPress={onClose} style={{ marginTop: 12, marginBottom: 24 }} />
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  )
}

const st = StyleSheet.create({
  filterCard: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: R, padding: 12, gap: 8, ...SHADOW },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  muted: { color: C.muted, fontSize: 12 },
  item: {
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.line,
    borderLeftWidth: 5,
    borderRadius: R,
    padding: 13,
    marginBottom: 8,
    gap: 6,
    ...SHADOW,
  },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  reason: { fontWeight: '600', color: C.ink, fontSize: 15 },
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.62)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: C.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 20, maxHeight: '90%' },
  ackBox: { marginTop: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: C.line, gap: 8 },
  ackLabel: { color: C.ink2, fontSize: 12, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderColor: C.lineStrong,
    borderRadius: 8,
    padding: 10,
    minHeight: 64,
    fontSize: 14,
    color: C.ink,
    backgroundColor: C.surface,
    textAlignVertical: 'top',
  },
  err: { backgroundColor: '#FEE2E2', borderWidth: 1, borderColor: 'rgba(200,40,41,0.4)', borderRadius: 8, padding: 10 },
  ro: { backgroundColor: C.accentSoft, color: C.ink, padding: 10, borderRadius: 8, marginTop: 8 },
})
