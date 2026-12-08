import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react'
import { SessionProvider } from './session.jsx'
import App from './App.jsx'
import { createMockClient } from './lib/mock.js'

function seed(role = 'operator') {
  sessionStorage.setItem('sf.session', JSON.stringify({ token: 'demo', username: `demo-${role}`, role, expiresAt: Date.now() + 3600e3, demo: true }))
}
function mount(scenario = 'normal', role = 'operator') {
  seed(role)
  window.location.hash = ''
  const api = createMockClient({ getRole: () => role })
  api.setScenario(scenario)
  render(<SessionProvider initialApi={api}><App /></SessionProvider>)
  return api
}
beforeEach(() => { sessionStorage.clear() })
afterEach(() => cleanup())

describe('Vue machine', () => {
  it('normal : affiche état, valeurs, unités et marqueur simulée', async () => {
    mount('normal')
    await waitFor(() => expect(document.querySelector('.plate')).toBeTruthy())
    expect(document.querySelector('.plate').dataset.status).toBe('normal')
    expect(screen.getAllByText('Simulée').length).toBeGreaterThan(0)
    expect(screen.getByTestId('value-°C').textContent).toContain('°C')
    expect(screen.getByTestId('value-g').textContent).toContain('g')
  })
  it('critique : affiche Critique et la raison fournie par l’API', async () => {
    mount('critical')
    await waitFor(() => expect(document.querySelector('.plate')?.dataset.status).toBe('critical'))
    expect(screen.getAllByText(/Température critique/).length).toBeGreaterThan(0)
  })
  it('offline : n’est PAS présenté comme normal', async () => {
    mount('offline')
    await waitFor(() => expect(document.querySelector('.plate')?.dataset.status).toBe('offline'))
    expect(screen.getAllByText('Hors ligne').length).toBeGreaterThan(0)
    expect(screen.getByText(/Données périmées/)).toBeTruthy()
    expect(screen.queryByText('Normal')).toBeNull()
  })
  it('aucune donnée : message vide', async () => {
    mount('vide')
    await waitFor(() => expect(screen.getByText('Aucune mesure reçue')).toBeTruthy())
  })
  it('serveur injoignable : message d’erreur et bouton Réessayer', async () => {
    mount('erreur-reseau')
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('injoignable'))
    expect(screen.getByText('Réessayer')).toBeTruthy()
  })
  it('session expirée (401) : retour à la connexion avec message', async () => {
    seed('operator')
    render(<SessionProvider><App /></SessionProvider>)
    await waitFor(() => expect(document.querySelector('.plate')).toBeTruthy())
    fireEvent.change(screen.getByLabelText('Scénario'), { target: { value: 'session-expiree' } })
    await waitFor(() => expect(screen.getByLabelText('Connexion')).toBeTruthy(), { timeout: 3000 })
    expect(screen.getByText(/session a expiré|Session expirée/i)).toBeTruthy()
    expect(sessionStorage.getItem('sf.session')).toBeNull()
  })
})

describe('Alertes', () => {
  async function openAlerts() {
    fireEvent.click(screen.getByRole('link', { name: /Alertes/ }))
    await waitFor(() => expect(document.querySelector('.alerts')).toBeTruthy())
  }
  it('liste l’alerte active avec niveau, état et acquittement', async () => {
    mount('critical')
    await waitFor(() => screen.getByRole('link', { name: /Alertes/ }))
    await openAlerts()
    const li = document.querySelector('[data-alert-id="demo-live-critical"]')
    expect(li).toBeTruthy()
    expect(within(li).getByText('Critique')).toBeTruthy()
    expect(within(li).getByText('Active')).toBeTruthy()
    expect(within(li).getByText('Non acquittée')).toBeTruthy()
  })
  it('opérateur : acquitter ne résout pas l’alerte', async () => {
    mount('critical')
    await waitFor(() => screen.getByRole('link', { name: /Alertes/ }))
    await openAlerts()
    fireEvent.click(within(document.querySelector('[data-alert-id="demo-live-critical"]')).getByText('Détails'))
    fireEvent.click(await screen.findByText('Acquitter l’alerte'))
    await waitFor(() => {
      const li = document.querySelector('[data-alert-id="demo-live-critical"]')
      expect(within(li).getByText('Acquittée (vue)')).toBeTruthy()
      expect(within(li).getByText('Active')).toBeTruthy()
    })
  })
  it('viewer : pas de bouton d’acquittement, lecture seule', async () => {
    mount('critical', 'viewer')
    await waitFor(() => screen.getByRole('link', { name: /Alertes/ }))
    await openAlerts()
    fireEvent.click(within(document.querySelector('[data-alert-id="demo-live-critical"]')).getByText('Détails'))
    await screen.findByText(/lecture seule/)
    expect(screen.queryByText('Acquitter l’alerte')).toBeNull()
  })
  it('affiche la demande Odoo seulement si l’API la fournit', async () => {
    mount('normal')
    await waitFor(() => screen.getByRole('link', { name: /Alertes/ }))
    fireEvent.click(screen.getByRole('link', { name: /Alertes/ }))
    await screen.findByText('Aucune alerte active')
    fireEvent.change(screen.getByLabelText('État de la condition'), { target: { value: 'resolved' } })
    await waitFor(() => expect(document.querySelector('[data-alert-id="demo-a-001"]')).toBeTruthy())
    fireEvent.click(within(document.querySelector('[data-alert-id="demo-a-001"]')).getByText('Détails'))
    expect(await screen.findByText(/n° 1042/)).toBeTruthy()
    fireEvent.click(screen.getByText('Fermer'))
    fireEvent.click(within(document.querySelector('[data-alert-id="demo-a-002"]')).getByText('Détails'))
    await screen.findByText('Détail de l’alerte', { selector: '[role=dialog]' }).catch(() => {})
    expect(screen.queryByText('Demande Odoo')).toBeNull()
  })
})

describe('Historique', () => {
  it('affiche mesures, pagination et distingue le total', async () => {
    mount('warning')
    await waitFor(() => screen.getByRole('link', { name: /Historique/ }))
    fireEvent.click(screen.getByRole('link', { name: /Historique/ }))
    await waitFor(() => expect(document.querySelector('.table tbody tr')).toBeTruthy())
    expect(document.querySelectorAll('.table tbody tr').length).toBe(100)
    expect(screen.getByRole('navigation', { name: 'Pagination' }).textContent).toContain('1–100 sur 240')
    fireEvent.click(screen.getByText('Suivant'))
    await waitFor(() => expect(screen.getByRole('navigation', { name: 'Pagination' }).textContent).toContain('101–200 sur 240'))
  })
})

describe('Connexion', () => {
  it('sans session : écran de connexion, aucun jeton lu depuis le code', () => {
    render(<SessionProvider><App /></SessionProvider>)
    expect(screen.getByLabelText('Connexion')).toBeTruthy()
    expect(sessionStorage.getItem('sf.session')).toBeNull()
  })
  it('identifiants refusés : message sans détail technique', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 401, json: async () => ({ detail: 'Invalid' }) })))
    render(<SessionProvider><App /></SessionProvider>)
    fireEvent.change(screen.getByLabelText('Identifiant'), { target: { value: 'operator' } })
    fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'mauvais' } })
    fireEvent.click(screen.getByText('Se connecter'))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('incorrect'))
    expect(sessionStorage.getItem('sf.session')).toBeNull()
    vi.unstubAllGlobals()
  })
})

describe('KPI maintenance', () => {
  it('affiche les indicateurs et les graphiques à partir des alertes', async () => {
    mount('normal')
    window.location.hash = 'kpi'
    await waitFor(() => expect(screen.getByLabelText('Indicateurs clés')).toBeTruthy())
    expect(screen.getByTestId('kpi-MTTR')).toBeTruthy()
    expect(screen.getByTestId('kpi-Disponibilité').textContent).toMatch(/%/)
    expect(document.querySelectorAll('.bar-chart svg').length).toBe(3)
  })
  it('erreur réseau : message et bouton Réessayer', async () => {
    mount('erreur-reseau')
    window.location.hash = 'kpi'
    await waitFor(() => expect(screen.getAllByRole('alert').length).toBeGreaterThan(0))
    expect(screen.getAllByText('Réessayer').length).toBeGreaterThan(0)
  })
})
