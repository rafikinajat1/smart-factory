import React, { useMemo, useState } from 'react'
import { ScrollView, View, Text, StyleSheet } from 'react-native'
import { useApp } from '../context'
import { useAsync } from '../hooks'
import { Card, Chip, Loading, Empty, ErrorBox, Button } from '../components/ui'
import BarChart from '../components/BarChart'
import { computeMaintenanceKpis, fmtPct, fmtSpan, RANGES } from '../lib/kpi'
import { LEVEL_LABEL } from '../lib/status'
import { fmtTime } from '../lib/format'
import { C, R, SHADOW } from '../theme'

const ALERTS_LIMIT = 500
const SHORT = { '7': '7 j', '30': '30 j', '90': '90 j', all: 'Tout' }
const LEVEL_SERIES = [
  { key: 'warning', label: LEVEL_LABEL.warning, color: C.warn },
  { key: 'critical', label: LEVEL_LABEL.critical, color: C.crit },
  { key: 'offline', label: LEVEL_LABEL.offline, color: C.off },
]
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`

function Kpi({ label, value, hint, tone }) {
  const color = { ok: C.ok, warn: C.warn, crit: C.crit }[tone] || C.lineStrong
  return (
    <View style={[st.kpi, { borderLeftColor: color }]} accessible accessibilityLabel={`${label} : ${value}. ${hint || ''}`}>
      <Text style={st.kpiLabel}>{label}</Text>
      <Text style={st.kpiValue} adjustsFontSizeToFit numberOfLines={1}>{value}</Text>
      {hint ? <Text style={st.kpiHint}>{hint}</Text> : null}
    </View>
  )
}

export default function KpiScreen() {
  const { api, machineId } = useApp()
  const [rangeId, setRangeId] = useState('30')
  const range = RANGES.find((r) => r.id === rangeId) || RANGES[1]

  const { data, error, loading, reload, updatedAt } = useAsync(
    () => api.alerts({ machine_id: machineId, limit: ALERTS_LIMIT }),
    [api, machineId],
    { intervalMs: 30000 },
  )
  const items = data?.items
  const kpi = useMemo(
    () => (items ? computeMaintenanceKpis(items, { now: Date.now(), days: range.days }) : null),
    [items, range.days, updatedAt],
  )

  const levelRows = kpi?.byLevel || []
  const reactivity = levelRows.map((r) => ({
    label: LEVEL_LABEL[r.level],
    values: { mttr: r.mttrMs === null ? null : r.mttrMs / 60000, mtta: r.mttaMs === null ? null : r.mttaMs / 60000 },
  }))
  const hasReactivity = reactivity.some((r) => r.values.mttr || r.values.mtta)
  const min = (v) => `${v.toFixed(1).replace('.', ',')} min`

  return (
    <ScrollView contentContainerStyle={{ padding: 14 }}>
      <Card>
        <View style={st.chips}>
          {RANGES.map((r) => <Chip key={r.id} label={SHORT[r.id]} on={rangeId === r.id} onPress={() => setRangeId(r.id)} />)}
        </View>
        <View style={st.sync}>
          <Text style={st.syncText}>Actualisé à {updatedAt ? fmtTime(updatedAt.toISOString()) : '—'}</Text>
          <Button title="Actualiser" kind="ghost" onPress={reload} disabled={loading} style={{ minHeight: 40 }} />
        </View>
      </Card>

      {error ? <ErrorBox error={error} onRetry={reload} /> : null}
      {!data && loading ? <Loading label="Calcul des indicateurs…" /> : null}
      {data && kpi && kpi.total === 0 && !error ? (
        <Empty title="Aucune alerte sur la période" hint="Les indicateurs de maintenance sont calculés à partir de l’historique des alertes." />
      ) : null}

      {kpi && kpi.total > 0 ? (
        <>
          {data.total > items.length ? (
            <View style={st.notice}><Text style={st.noticeText}>Calcul basé sur les {items.length} alertes retournées sur {data.total} au total.</Text></View>
          ) : null}

          <View style={st.kpis}>
            <Kpi label="Disponibilité" value={fmtPct(kpi.availability, 2)} hint={`Arrêt cumulé : ${fmtSpan(kpi.downtimeMs)}`} tone={kpi.availability !== null && kpi.availability < 0.95 ? 'warn' : 'ok'} />
            <Kpi label="MTBF" value={fmtSpan(kpi.mtbfMs)} hint={`${plural(kpi.incidents, 'incident', 'incidents')} (critique / hors ligne)`} />
            <Kpi label="MTTR" value={fmtSpan(kpi.mttrMs)} hint={plural(kpi.resolved, 'alerte résolue', 'alertes résolues')} />
            <Kpi label="MTTA" value={fmtSpan(kpi.mttaMs)} hint={plural(kpi.acked, 'alerte acquittée', 'alertes acquittées')} />
            <Kpi label="Résolution" value={fmtPct(kpi.resolutionRate, 0)} hint={`${kpi.resolved} / ${kpi.total} alertes`} />
            <Kpi label="Acquittement" value={fmtPct(kpi.ackRate, 0)} hint={kpi.activeUnacked ? plural(kpi.activeUnacked, 'active non acquittée', 'actives non acquittées') : 'Aucune alerte active en attente'} tone={kpi.activeUnacked ? 'crit' : undefined} />
          </View>

          <Card>
            <Text style={st.h}>Alertes par jour</Text>
            <BarChart title="Alertes par jour et par niveau" unit="alertes" series={LEVEL_SERIES} data={kpi.daily} mode="stacked" integerAxis />
          </Card>

          <Card>
            <Text style={st.h}>Répartition par niveau</Text>
            <BarChart
              title="Nombre d’alertes par niveau"
              unit="alertes"
              series={[{ key: 'count', label: 'Alertes', color: C.accent }]}
              data={levelRows.map((r) => ({ label: LEVEL_LABEL[r.level], values: { count: r.count } }))}
              mode="grouped"
              integerAxis
            />
          </Card>

          <Card>
            <Text style={st.h}>Réactivité par niveau</Text>
            {hasReactivity ? (
              <BarChart
                title="Délais moyens de résolution et d’acquittement par niveau"
                unit="min"
                series={[
                  { key: 'mttr', label: 'MTTR (résolution)', color: C.accent },
                  { key: 'mtta', label: 'MTTA (acquittement)', color: '#7C3AED' },
                ]}
                data={reactivity}
                mode="grouped"
                formatValue={min}
              />
            ) : (
              <Text style={st.muted}>Aucune alerte résolue ou acquittée sur la période.</Text>
            )}
          </Card>

          <Card>
            <Text style={st.h}>Formules de calcul</Text>
            <Text style={st.formula}><Text style={st.b}>Disponibilité</Text> = 1 − arrêt cumulé / durée de la période (alertes critique et hors ligne, chevauchements fusionnés).</Text>
            <Text style={st.formula}><Text style={st.b}>MTBF</Text> = (durée de la période − arrêt cumulé) / nombre d’incidents.</Text>
            <Text style={st.formula}><Text style={st.b}>MTTR</Text> = moyenne de (résolution − début) des alertes résolues.</Text>
            <Text style={st.formula}><Text style={st.b}>MTTA</Text> = moyenne de (acquittement − début) des alertes acquittées.</Text>
          </Card>
        </>
      ) : null}
    </ScrollView>
  )
}

const st = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sync: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, gap: 8 },
  syncText: { color: C.muted, fontSize: 12 },
  notice: { backgroundColor: '#FEF3C7', borderColor: C.warn, borderWidth: 1, borderRadius: 8, padding: 10, marginBottom: 12 },
  noticeText: { color: '#78350F', fontSize: 13 },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  kpi: {
    flexGrow: 1, flexBasis: '46%', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderLeftWidth: 4,
    borderRadius: R, padding: 12, minHeight: 92, ...SHADOW,
  },
  kpiLabel: { color: C.muted, fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  kpiValue: { color: C.ink, fontSize: 24, fontWeight: '700', marginTop: 2, fontVariant: ['tabular-nums'] },
  kpiHint: { color: C.muted, fontSize: 12, marginTop: 2 },
  h: { color: C.ink2, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 },
  muted: { color: C.muted, fontSize: 13 },
  formula: { color: C.ink2, fontSize: 13, marginBottom: 6 },
  b: { fontWeight: '700' },
})
