import React, { useState } from 'react'
import { View, Text, TextInput, ScrollView, KeyboardAvoidingView, Platform, StyleSheet } from 'react-native'
import { useApp } from '../context'
import { Button, Chip, ErrorBox } from '../components/ui'
import { normalizeApiUrl, isLoopback, isInsecure } from '../lib/url'
import { C, R, SHADOW } from '../theme'

export default function LoginScreen() {
  const { apiUrl, login, loginDemo, notice } = useApp()
  const [url, setUrl] = useState(apiUrl || '')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [demoRole, setDemoRole] = useState('operator')

  const clean = normalizeApiUrl(url)
  const loop = clean && isLoopback(clean) && Platform.OS !== 'web'

  async function submit() {
    setBusy(true)
    setError(null)
    try { await login(clean, username.trim(), password) }
    catch (e) { setError(e); setPassword('') }
    finally { setBusy(false) }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.header }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={st.wrap} keyboardShouldPersistTaps="handled">
        <View style={st.panel}>
          <View style={st.brandRow}>
            <View style={st.logoBadge}>
              <View style={st.logoInner} />
            </View>
            <View>
              <Text style={st.title}>Smart Factory</Text>
              <Text style={st.sub}>Supervision industrielle · MP-01</Text>
            </View>
          </View>

          {notice ? <View style={st.notice} accessibilityLiveRegion="polite"><Text style={st.noticeText}>{notice}</Text></View> : null}

          <Text style={st.label}>Serveur API</Text>
          <TextInput
            style={st.input}
            value={url}
            onChangeText={setUrl}
            placeholder="http://192.168.1.20:8000"
            placeholderTextColor={C.muted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            accessibilityLabel="Adresse du serveur"
          />
          {loop ? <Text style={st.warn}>Hôte local inaccessible depuis un appareil mobile.</Text> : null}
          {clean && isInsecure(clean) && !loop ? <Text style={st.hint}>Connexion HTTP non chiffrée</Text> : null}

          <Text style={st.label}>Identifiant</Text>
          <TextInput
            style={st.input}
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="username"
            accessibilityLabel="Identifiant"
          />

          <Text style={st.label}>Mot de passe</Text>
          <TextInput
            style={st.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            textContentType="password"
            accessibilityLabel="Mot de passe"
            onSubmitEditing={submit}
          />

          {error ? <View style={{ marginTop: 12 }}><ErrorBox error={error} /></View> : null}

          <Button
            kind="primary"
            title={busy ? 'Connexion…' : 'Se connecter'}
            onPress={submit}
            disabled={busy || !clean || !username || !password}
            style={{ marginTop: 16 }}
          />

          <View style={st.demo}>
            <Text style={st.demoTitle}>ACCÈS DÉMONSTRATION</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
              <Chip label="Viewer" on={demoRole === 'viewer'} onPress={() => setDemoRole('viewer')} />
              <Chip label="Operator" on={demoRole === 'operator'} onPress={() => setDemoRole('operator')} />
            </View>
            <Button title="Ouvrir la démonstration" onPress={() => loginDemo(demoRole)} />
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const st = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', padding: 18 },
  panel: { backgroundColor: C.card, borderRadius: 14, padding: 22, ...SHADOW },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  logoBadge: { width: 42, height: 42, borderRadius: 10, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  logoInner: { width: 16, height: 16, borderRadius: 4, borderWidth: 2.5, borderColor: '#fff' },
  title: { fontSize: 22, fontWeight: '700', color: C.ink, letterSpacing: -0.3 },
  sub: { color: C.muted, fontSize: 13, marginTop: 1 },
  label: { color: C.ink2, fontSize: 12, fontWeight: '600', marginTop: 12, marginBottom: 5 },
  input: {
    borderWidth: 1,
    borderColor: C.lineStrong,
    borderRadius: 8,
    paddingHorizontal: 12,
    minHeight: 44,
    fontSize: 15,
    color: C.ink,
    backgroundColor: C.surface,
  },
  warn: { color: '#92400E', backgroundColor: '#FEF3C7', padding: 8, borderRadius: 6, marginTop: 6, fontSize: 12, fontWeight: '500' },
  hint: { color: C.muted, marginTop: 5, fontSize: 12 },
  notice: { backgroundColor: C.accentSoft, borderWidth: 1, borderColor: 'rgba(2,132,199,0.35)', padding: 10, borderRadius: 8, marginBottom: 8 },
  noticeText: { color: C.ink, fontSize: 13 },
  demo: { borderTopWidth: 1, borderTopColor: C.line, marginTop: 20, paddingTop: 16 },
  demoTitle: { color: C.muted, fontSize: 11, fontWeight: '700', letterSpacing: 0.6, marginBottom: 8 },
})
