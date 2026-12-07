import React from 'react'
import { View, Text, Pressable, ActivityIndicator, StyleSheet } from 'react-native'
import { C, R, SHADOW } from '../theme'
import { statusMeta, LEVEL_LABEL, CONDITION, ACK } from '../lib/status'
import { errorMessage } from '../lib/api'
import { fmtNum } from '../lib/format'

export function Button({ title, onPress, kind = 'default', disabled, style }) {
  const primary = kind === 'primary'
  const ghost = kind === 'ghost'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        s.btn,
        primary && s.btnPrimary,
        ghost && s.btnGhost,
        disabled && { opacity: 0.45 },
        pressed && { opacity: 0.85 },
        style,
      ]}
    >
      <Text style={[s.btnText, primary && { color: '#fff' }, ghost && { color: C.ink2 }]}>{title}</Text>
    </Pressable>
  )
}

export function Chip({ label, on, onPress }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      onPress={onPress}
      style={[s.chip, on && s.chipOn]}
    >
      <Text style={[s.chipText, on && { color: '#fff', fontWeight: '600' }]}>{label}</Text>
    </Pressable>
  )
}

export function Badge({ status, level, big }) {
  const key = level || status
  const m = statusMeta(key)
  const label = level ? LEVEL_LABEL[level] || level : m.label
  return (
    <View
      style={[
        s.badge,
        { backgroundColor: m.soft, borderColor: m.color },
        big && { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 8 },
      ]}
      accessibilityLabel={label}
    >
      <Text style={{ color: m.color, fontSize: big ? 16 : 12 }}>{m.glyph} </Text>
      <Text style={[s.badgeText, big && { fontSize: 18 }]}>{label}</Text>
    </View>
  )
}

export function Tag({ text, tone }) {
  const t = {
    sim: ['#92400E', '#FEF3C7', '#B45309'],
    ok: [C.ok, '#E6F4EE', C.ok],
    warn: ['#92400E', '#FEF3C7', C.warn],
    active: [C.crit, '#FEE2E2', C.crit],
    ack: [C.accent, C.accentSoft, C.accent],
    plain: [C.ink2, C.surface, C.lineStrong],
  }[tone || 'plain']
  return (
    <View style={[s.tag, { backgroundColor: t[1], borderColor: t[2] }]}>
      <Text style={{ color: t[0], fontSize: 11, fontWeight: '600' }}>{text}</Text>
    </View>
  )
}

export const SimTag = ({ simulated }) => (simulated == null ? null : <Tag tone={simulated ? 'sim' : 'ok'} text={simulated ? 'Simulée' : 'Réelle'} />)
export const ConditionTag = ({ value }) => <Tag tone={value === 'active' ? 'active' : 'plain'} text={CONDITION[value] || value} />
export const AckTag = ({ value }) => <Tag tone={value === 'acknowledged' ? 'ack' : 'plain'} text={ACK[value] || value} />

export const Card = ({ children, style }) => <View style={[s.card, style]}>{children}</View>

export function Loading({ label = 'Chargement…' }) {
  return (
    <View style={s.state} accessibilityLiveRegion="polite">
      <ActivityIndicator color={C.accent} />
      <Text style={s.muted}>{label}</Text>
    </View>
  )
}

export function Empty({ title, hint, children }) {
  return (
    <View style={[s.state, s.empty]}>
      <Text style={s.emptyTitle}>{title}</Text>
      {hint ? <Text style={[s.muted, { textAlign: 'center' }]}>{hint}</Text> : null}
      {children}
    </View>
  )
}

export function ErrorBox({ error, onRetry }) {
  if (!error) return null
  const title = error.kind === 'forbidden'
    ? 'Action refusée (403)'
    : error.kind === 'network' || error.kind === 'timeout'
      ? 'Connexion impossible'
      : 'Erreur'
  return (
    <View style={s.error} accessibilityRole="alert">
      <Text style={s.errorTitle}>{title}</Text>
      <Text style={s.errorText}>{errorMessage(error)}</Text>
      {onRetry ? <Button title="Réessayer" kind="ghost" onPress={onRetry} style={{ marginTop: 4 }} /> : null}
    </View>
  )
}

export function Gauge({ label, value, unit, decimals, warning, critical, dim }) {
  const max = critical * 1.4
  const pctNum = (v) => Math.max(0, Math.min(100, (v / max) * 100))
  const pct = (v) => `${pctNum(v)}%`
  const has = typeof value === 'number' && Number.isFinite(value)

  return (
    <Card style={dim && { opacity: 0.6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <Text style={s.gaugeLabel}>{label}</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Text style={[s.thText, { color: C.warn }]}>W {fmtNum(warning, decimals)}</Text>
          <Text style={[s.thText, { color: C.crit }]}>C {fmtNum(critical, decimals)}</Text>
        </View>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
        <Text style={s.big} accessibilityLabel={`${label} : ${has ? fmtNum(value, decimals) : 'aucune valeur'} ${unit}`}>
          {has ? fmtNum(value, decimals) : '—'}
        </Text>
        <Text style={s.unit}>{unit}</Text>
      </View>

      <View style={s.track}>
        <View style={[s.zone, { left: pct(warning), width: `${pctNum(critical) - pctNum(warning)}%`, backgroundColor: C.warn }]} />
        <View style={[s.zone, { left: pct(critical), width: `${100 - pctNum(critical)}%`, backgroundColor: C.crit }]} />
        {has ? <View style={[s.fill, { width: pct(value) }]} /> : null}
        <View style={[s.tick, { left: pct(warning), backgroundColor: C.warn }]} />
        <View style={[s.tick, { left: pct(critical), backgroundColor: C.crit }]} />
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
        <Text style={s.scaleText}>0 {unit}</Text>
        <Text style={s.scaleText}>{fmtNum(max, decimals)} {unit}</Text>
      </View>
    </Card>
  )
}

export function TrendStrip({ title, unit, decimals, values, statuses }) {
  if (!values || !values.length) return null
  const slice = values.slice(-28)
  const stSlice = statuses.slice(-28)
  const min = Math.min(...slice)
  const max = Math.max(...slice)
  const span = max - min || 1
  const last = slice[slice.length - 1]

  return (
    <Card style={{ paddingVertical: 12, marginBottom: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 }}>
        <Text style={s.gaugeLabel}>{title}</Text>
        <Text style={{ color: C.ink, fontWeight: '700', fontSize: 15, fontVariant: ['tabular-nums'] }}>
          {fmtNum(last, decimals)} {unit}
        </Text>
      </View>
      <View style={s.trendRow}>
        {slice.map((v, idx) => {
          const h = Math.max(6, Math.round(((v - min) / span) * 34) + 6)
          const color = statusMeta(stSlice[idx]).color
          return <View key={idx} style={[s.trendBar, { height: h, backgroundColor: color }]} />
        })}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
        <Text style={s.scaleText}>Min {fmtNum(min, decimals)} {unit}</Text>
        <Text style={s.scaleText}>Max {fmtNum(max, decimals)} {unit}</Text>
      </View>
    </Card>
  )
}

export function KV({ k, v, style }) {
  return (
    <View style={[{ marginBottom: 10 }, style]}>
      <Text style={s.k}>{k}</Text>
      <Text style={s.v}>{v}</Text>
    </View>
  )
}

export const s = StyleSheet.create({
  btn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.lineStrong,
    backgroundColor: C.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPrimary: { backgroundColor: C.accent, borderColor: C.accent },
  btnGhost: { backgroundColor: 'transparent', borderColor: C.line },
  btnText: { color: C.ink, fontWeight: '600', fontSize: 15 },
  chip: {
    minHeight: 34,
    paddingHorizontal: 13,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.lineStrong,
    backgroundColor: C.surface,
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: C.ink, borderColor: C.ink },
  chipText: { color: C.ink2, fontSize: 13, fontWeight: '500' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 6,
    paddingVertical: 3,
    paddingHorizontal: 8,
  },
  badgeText: { color: '#0F172A', fontWeight: '700', fontSize: 12 },
  tag: { borderWidth: 1, borderRadius: 5, paddingVertical: 2, paddingHorizontal: 7 },
  card: {
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: R,
    padding: 15,
    marginBottom: 12,
    ...SHADOW,
  },
  state: { padding: 26, alignItems: 'center', gap: 8 },
  empty: {
    backgroundColor: C.card,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: C.lineStrong,
    borderRadius: R,
    marginBottom: 12,
  },
  emptyTitle: { fontWeight: '700', color: C.ink2, fontSize: 15 },
  muted: { color: C.muted, fontSize: 13 },
  error: {
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: 'rgba(200, 40, 41, 0.4)',
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
    gap: 5,
  },
  errorTitle: { color: '#7F1D1D', fontWeight: '700', fontSize: 14 },
  errorText: { color: '#7F1D1D', fontSize: 13 },
  gaugeLabel: { color: C.ink2, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  thText: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  big: { fontSize: 38, fontWeight: '700', color: C.ink, fontVariant: ['tabular-nums'], letterSpacing: -0.5 },
  unit: { fontSize: 16, fontWeight: '500', color: C.muted },
  track: {
    height: 10,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.line,
    marginTop: 10,
    borderRadius: 999,
    overflow: 'hidden',
  },
  zone: { position: 'absolute', top: 0, bottom: 0, opacity: 0.18 },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: C.ink, borderRadius: 999 },
  tick: { position: 'absolute', top: 0, bottom: 0, width: 2.5 },
  scaleText: { fontSize: 11, color: C.muted, fontVariant: ['tabular-nums'] },
  trendRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 42 },
  trendBar: { flex: 1, borderRadius: 2, opacity: 0.9 },
  k: { color: C.muted, fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 2 },
  v: { color: C.ink, fontSize: 14, fontWeight: '500', fontVariant: ['tabular-nums'] },
})
