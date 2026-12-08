import React from 'react'
import { View, Text, StyleSheet } from 'react-native'
import { C } from '../theme'

const niceMax = (v) => {
  if (!(v > 0)) return 1
  const exp = Math.pow(10, Math.floor(Math.log10(v)))
  const f = v / exp
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * exp
}

/**
 * Histogramme sans dépendance (View uniquement).
 * series : [{ key, label, color }]   data : [{ label, values: { [key]: number|null } }]
 * mode : 'stacked' | 'grouped'
 */
export default function BarChart({ title, unit = '', series, data, mode = 'stacked', formatValue = (v) => String(v), integerAxis = false, height = 150 }) {
  const totals = data.map((d) =>
    mode === 'stacked'
      ? series.reduce((a, k) => a + (d.values[k.key] || 0), 0)
      : Math.max(0, ...series.map((k) => d.values[k.key] || 0)),
  )
  const max = Math.max(0, ...totals)
  const top = integerAxis ? Math.max(1, Math.ceil(max / 4)) * 4 : niceMax(max)
  const ticks = [4, 3, 2, 1, 0].map((i) => (top * i) / 4)
  const fmtTick = (t) => (integerAxis || Number.isInteger(t) ? String(Math.round(t * 100) / 100) : t.toFixed(1).replace('.', ','))
  const every = Math.max(1, Math.ceil(data.length / 6))
  const showValues = mode === 'grouped' && data.length <= 4
  const summary = `${title}${unit ? `, en ${unit}` : ''}. ${data.map((d, i) => `${d.label} : ${series.map((k) => `${k.label} ${d.values[k.key] == null ? 'aucune valeur' : formatValue(d.values[k.key])}`).join(', ')}`).join(' ; ')}`

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={summary}>
      {unit ? <Text style={s.unit}>{unit}</Text> : null}
      <View style={{ flexDirection: 'row' }}>
        <View style={{ height, justifyContent: 'space-between', paddingRight: 6, marginTop: -6 }}>
          {ticks.map((t) => <Text key={t} style={s.tick}>{fmtTick(t)}</Text>)}
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ height }}>
            {ticks.map((t, i) => <View key={t} style={[s.grid, { top: (i * height) / 4 }]} />)}
            <View style={s.cols}>
              {data.map((d, i) => (
                <View key={d.label + i} style={s.col}>
                  {mode === 'stacked' ? (
                    <View style={{ width: '70%', maxWidth: 26, minWidth: 2, justifyContent: 'flex-end' }}>
                      {[...series].reverse().map((k) => {
                        const v = d.values[k.key] || 0
                        return v ? <View key={k.key} style={{ height: Math.max(2, (v / top) * height), backgroundColor: k.color }} /> : null
                      })}
                    </View>
                  ) : (
                    <View style={s.group}>
                      {series.map((k) => {
                        const v = d.values[k.key]
                        const ok = typeof v === 'number' && v > 0
                        return (
                          <View key={k.key} style={{ alignItems: 'center', justifyContent: 'flex-end', flex: 1, maxWidth: 28 }}>
                            {showValues && ok ? <Text style={s.val}>{formatValue(v)}</Text> : null}
                            <View style={{ width: '100%', height: ok ? Math.max(2, (v / top) * height) : 0, backgroundColor: k.color, borderTopLeftRadius: 2, borderTopRightRadius: 2 }} />
                          </View>
                        )
                      })}
                    </View>
                  )}
                </View>
              ))}
            </View>
            {max === 0 ? <Text style={s.none}>Aucune donnée sur la période</Text> : null}
          </View>
          <View style={{ flexDirection: 'row', marginTop: 4 }}>
            {data.map((d, i) => (
              <View key={d.label + i} style={{ flex: 1, alignItems: 'center' }}>
                {i % every === 0 ? <Text style={s.xl} numberOfLines={1}>{d.label}</Text> : null}
              </View>
            ))}
          </View>
        </View>
      </View>
      <View style={s.legend}>
        {series.map((k) => (
          <View key={k.key} style={s.legItem}>
            <View style={[s.swatch, { backgroundColor: k.color }]} />
            <Text style={s.legText}>{k.label}</Text>
          </View>
        ))}
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  unit: { color: C.muted, fontSize: 11, fontWeight: '600', marginBottom: 6 },
  tick: { color: C.muted, fontSize: 10, textAlign: 'right', lineHeight: 12, minWidth: 22, fontVariant: ['tabular-nums'] },
  grid: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: C.line },
  cols: { flexDirection: 'row', height: '100%', alignItems: 'flex-end' },
  col: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' },
  group: { width: '90%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 2 },
  val: { color: C.ink2, fontSize: 10, fontWeight: '700', marginBottom: 2 },
  xl: { color: C.muted, fontSize: 10, width: 44, textAlign: 'center' },
  none: { position: 'absolute', left: 0, right: 0, top: '45%', textAlign: 'center', color: C.muted, fontSize: 12 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 10 },
  legItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  legText: { color: C.ink2, fontSize: 12 },
})
