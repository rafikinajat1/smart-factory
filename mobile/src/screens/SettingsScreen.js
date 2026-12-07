import React from 'react'
import { ScrollView, View, Text, StyleSheet } from 'react-native'
import { useApp } from '../context'
import { Card, Button, Chip, KV } from '../components/ui'
import { fmtDateTime } from '../lib/format'
import { C } from '../theme'

export default function SettingsScreen() {
  const { session, apiUrl, logout, api, scenario, setScenario } = useApp()

  return (
    <ScrollView contentContainerStyle={{ padding: 14 }}>
      <Card>
        <Text style={st.sectionTitle}>Session</Text>
        <KV k="Utilisateur" v={session.username} />
        <KV k="Rôle" v={session.role.toUpperCase()} />
        <KV k="Serveur" v={api.isDemo ? 'Mode démonstration' : apiUrl} />
        <KV k="Expiration" v={fmtDateTime(new Date(session.expiresAt).toISOString())} style={{ marginBottom: 14 }} />
        <Button title="Se déconnecter" onPress={() => logout()} />
      </Card>

      <Card>
        <Text style={st.sectionTitle}>Alertes & Synchronisation</Text>
        <KV k="Actualisation télémétrie" v="5 s" />
        <KV k="Actualisation alertes" v="10 s" />
        <KV k="Notifications push" v="Désactivées" style={{ marginBottom: 0 }} />
      </Card>

      {api.isDemo ? (
        <Card>
          <Text style={st.sectionTitle}>Scénario</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {api.scenarios.map((s) => (
              <Chip key={s.id} label={s.label} on={scenario === s.id} onPress={() => setScenario(s.id)} />
            ))}
          </View>
        </Card>
      ) : null}
    </ScrollView>
  )
}

const st = StyleSheet.create({
  sectionTitle: {
    color: C.ink2,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 12,
  },
})
