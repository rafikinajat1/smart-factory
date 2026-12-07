import React, { useState } from 'react'
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native'
import { useApp } from '../context'
import { C } from '../theme'

const INITIAL_SESSIONS = [
  {
    id: 'MNT-101',
    risk_score: 78,
    recommended_date: '2026-12-09 09:00',
    reason: 'Tendance vibration RMS en hausse (+0.04 g/h)',
    status: 'suggested',
  },
  {
    id: 'MNT-100',
    risk_score: 52,
    recommended_date: '2026-12-05 14:00',
    reason: 'Contrôle préventif palier moteur (2 warning récents)',
    status: 'completed',
  },
]

const STATUS_META = {
  suggested: { label: 'Suggérée', color: '#b45309', bg: '#fef3c7' },
  confirmed: { label: 'Confirmée', color: '#1d4ed8', bg: '#dbeafe' },
  completed: { label: 'Terminée', color: '#15803d', bg: '#dcfce7' },
  cancelled: { label: 'Annulée', color: '#4b5563', bg: '#f3f4f6' },
}

export default function MaintenanceScreen() {
  const { session, machineId } = useApp()
  const [sessions, setSessions] = useState(INITIAL_SESSIONS)
  const canEdit = session?.role === 'operator' || session?.role === 'admin'

  const updateStatus = (id, status) => {
    setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, status } : s)))
  }

  const generateSession = () => {
    const nextId = `MNT-${102 + sessions.length}`
    setSessions((prev) => [
      {
        id: nextId,
        risk_score: 82,
        recommended_date: '2026-12-08 10:00',
        reason: 'Prédiction : dépassement seuil critique estimé sous 36 h',
        status: 'suggested',
      },
      ...prev,
    ])
  }

  return (
    <ScrollView style={st.container} contentContainerStyle={st.content}>
      <View style={st.banner}>
        <Text style={st.bannerTitle}>Maquette — Maintenance prédictive</Text>
        <Text style={st.bannerText}>
          Prototype pour anticiper les pannes de {machineId} et planifier des séances.
        </Text>
      </View>

      <View style={st.card}>
        <Text style={st.title}>Analyse prédictive — {machineId}</Text>
        <Text style={st.line}>
          Risque estimé : <Text style={st.risk}>78 / 100 (Élevé)</Text> · Délai : ~36 h
        </Text>
        <Text style={st.muted}>Tendances : Température +1.8 °C/h · Vibration +0.04 g/h</Text>

        <Pressable
          style={[st.btn, !canEdit && st.btnDisabled]}
          disabled={!canEdit}
          onPress={generateSession}
        >
          <Text style={st.btnText}>Générer une séance préventive</Text>
        </Pressable>

        {!canEdit ? (
          <Text style={st.muted}>Rôle {session?.role} : lecture seule.</Text>
        ) : null}
      </View>

      <View style={st.card}>
        <Text style={st.title}>Séances de maintenance ({sessions.length})</Text>
        {sessions.map((item) => {
          const meta = STATUS_META[item.status] || STATUS_META.suggested
          return (
            <View key={item.id} style={st.item}>
              <View style={st.row}>
                <Text style={st.itemId}>{item.id}</Text>
                <View style={[st.badge, { backgroundColor: meta.bg }]}>
                  <Text style={[st.badgeText, { color: meta.color }]}>{meta.label}</Text>
                </View>
                <Text style={st.muted}>Risque {item.risk_score}%</Text>
              </View>
              <Text style={st.reason}>{item.reason}</Text>
              <Text style={st.muted}>Date recommandée : {item.recommended_date}</Text>

              {canEdit ? (
                <View style={st.actions}>
                  {item.status === 'suggested' ? (
                    <Pressable style={st.smBtn} onPress={() => updateStatus(item.id, 'confirmed')}>
                      <Text style={st.smBtnText}>Confirmer</Text>
                    </Pressable>
                  ) : null}
                  {item.status === 'suggested' || item.status === 'confirmed' ? (
                    <>
                      <Pressable style={st.smBtnGhost} onPress={() => updateStatus(item.id, 'completed')}>
                        <Text style={st.smBtnGhostText}>Terminer</Text>
                      </Pressable>
                      <Pressable style={st.smBtnGhost} onPress={() => updateStatus(item.id, 'cancelled')}>
                        <Text style={st.smBtnGhostText}>Annuler</Text>
                      </Pressable>
                    </>
                  ) : null}
                </View>
              ) : null}
            </View>
          )
        })}
      </View>
    </ScrollView>
  )
}

const st = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.paper },
  content: { padding: 16, gap: 14 },
  banner: {
    backgroundColor: '#fef3c7',
    borderLeftWidth: 4,
    borderLeftColor: '#d97706',
    padding: 12,
    borderRadius: 8,
  },
  bannerTitle: { fontWeight: '700', color: '#92400e', marginBottom: 4 },
  bannerText: { color: '#78350f', fontSize: 13 },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    gap: 8,
  },
  title: { fontSize: 16, fontWeight: '700', color: C.ink || '#111827' },
  line: { fontSize: 14, color: '#1f2937' },
  risk: { fontWeight: '700', color: '#dc2626' },
  muted: { fontSize: 12, color: '#6b7280' },
  btn: {
    backgroundColor: C.accent || '#2563eb',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 4,
  },
  btnDisabled: { opacity: 0.45 },
  btnText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
  item: {
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
    paddingTop: 10,
    gap: 4,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemId: { fontWeight: '700', color: '#111827' },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  badgeText: { fontSize: 12, fontWeight: '600' },
  reason: { fontSize: 13, color: '#1f2937' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 6 },
  smBtn: { backgroundColor: C.accent || '#2563eb', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
  smBtnText: { color: '#ffffff', fontSize: 12, fontWeight: '600' },
  smBtnGhost: { borderWidth: 1, borderColor: '#d1d5db', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
  smBtnGhostText: { color: '#374151', fontSize: 12, fontWeight: '600' },
})
