import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FlatList, View, Text, StyleSheet } from 'react-native'
import { useApp } from '../context'
import { Badge, SimTag, Chip, TrendStrip, Loading, Empty, ErrorBox, Button } from '../components/ui'
import { fmtDateTime, fmtTemp, fmtVib } from '../lib/format'
import { C, R, SHADOW } from '../theme'

const PERIODS = [
  { id: '15m', label: '15 min', ms: 15 * 60e3 },
  { id: '1h', label: '1 h', ms: 3600e3 },
  { id: '6h', label: '6 h', ms: 6 * 3600e3 },
  { id: '24h', label: '24 h', ms: 24 * 3600e3 },
  { id: 'all', label: 'Tout', ms: 0 },
]
const PAGE = 50

export default function HistoryScreen() {
  const { api, machineId } = useApp()
  const [period, setPeriod] = useState('1h')
  const [origin, setOrigin] = useState('')
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [state, setState] = useState({ loading: true, error: null })
  const seq = useRef(0)

  const load = useCallback(async (offset) => {
    const id = ++seq.current
    setState({ loading: true, error: null })
    try {
      const p = PERIODS.find((x) => x.id === period)
      const from = p.ms ? new Date(Date.now() - p.ms).toISOString().replace(/\.\d{3}Z$/, 'Z') : undefined
      const r = await api.measurements(machineId, { from, simulated: origin || undefined, limit: PAGE, offset })
      if (id !== seq.current) return
      setTotal(r.total)
      setRows((prev) => (offset === 0 ? r.items : [...prev, ...r.items]))
      setState({ loading: false, error: null })
    } catch (error) {
      if (id === seq.current) setState({ loading: false, error })
    }
  }, [api, machineId, period, origin])

  useEffect(() => { setRows([]); load(0) }, [load])

  const asc = useMemo(() => [...rows].reverse(), [rows])

  const header = (
    <View style={{ gap: 10, marginBottom: 12 }}>
      <View style={st.filterCard}>
        <View style={st.chips}>
          {PERIODS.map((p) => <Chip key={p.id} label={p.label} on={period === p.id} onPress={() => setPeriod(p.id)} />)}
        </View>
        <View style={st.chips}>
          <Chip label="Toutes" on={origin === ''} onPress={() => setOrigin('')} />
          <Chip label="Simulées" on={origin === 'true'} onPress={() => setOrigin('true')} />
          <Chip label="Réelles" on={origin === 'false'} onPress={() => setOrigin('false')} />
        </View>
      </View>

      {asc.length > 1 ? (
        <View>
          <TrendStrip
            title="Température"
            unit="°C"
            decimals={1}
            values={asc.map((m) => m.temperature_c)}
            statuses={asc.map((m) => m.computed_status)}
          />
          <TrendStrip
            title="Vibration RMS"
            unit="g"
            decimals={2}
            values={asc.map((m) => m.vibration_rms_g)}
            statuses={asc.map((m) => m.computed_status)}
          />
        </View>
      ) : null}

      {rows.length > 0 ? <Text style={st.muted}>{rows.length} / {total} mesures</Text> : null}
      {state.error ? <ErrorBox error={state.error} onRetry={() => load(rows.length ? rows.length : 0)} /> : null}
    </View>
  )

  return (
    <FlatList
      data={rows}
      keyExtractor={(m) => m.measurement_id}
      contentContainerStyle={{ padding: 14 }}
      ListHeaderComponent={header}
      renderItem={({ item: m }) => (
        <View style={st.row} accessibilityLabel={`${fmtDateTime(m.measured_at)}, ${fmtTemp(m.temperature_c)}, ${fmtVib(m.vibration_rms_g)}`}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={st.date}>{fmtDateTime(m.measured_at)}</Text>
            <Text style={st.vals}>{fmtTemp(m.temperature_c)}  ·  {fmtVib(m.vibration_rms_g)}</Text>
            <SimTag simulated={m.simulated} />
          </View>
          <Badge status={m.computed_status} />
        </View>
      )}
      ListEmptyComponent={
        state.loading
          ? <Loading label="Chargement de l’historique…" />
          : state.error
            ? null
            : <Empty title="Aucune mesure sur cette période" />
      }
      ListFooterComponent={
        rows.length < total
          ? <Button title={state.loading ? 'Chargement…' : 'Charger plus'} onPress={() => load(rows.length)} disabled={state.loading} style={{ marginBottom: 24 }} />
          : <View style={{ height: 24 }} />
      }
    />
  )
}

const st = StyleSheet.create({
  filterCard: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: R, padding: 12, gap: 8, ...SHADOW },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  muted: { color: C.muted, fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R,
    padding: 13,
    marginBottom: 8,
    ...SHADOW,
  },
  date: { color: C.muted, fontSize: 12, fontVariant: ['tabular-nums'] },
  vals: { color: C.ink, fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
})
