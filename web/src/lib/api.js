export class ApiError extends Error {
  constructor(kind, status, message) {
    super(message)
    this.name = 'ApiError'
    this.kind = kind
    this.status = status
  }
}

export const ERROR_MESSAGES = {
  credentials: 'Identifiant ou mot de passe incorrect.',
  auth: 'Session expirée ou invalide. Reconnectez-vous.',
  forbidden: 'Droits insuffisants : action non autorisée pour votre rôle.',
  notfound: 'Ressource introuvable (machine ou alerte inconnue).',
  validation: 'Requête refusée par le serveur : vérifiez les filtres saisis.',
  server: 'Le serveur rencontre un problème. Réessayez dans un instant.',
  network: 'Serveur injoignable. Vérifiez le réseau et l’adresse de l’API.',
  timeout: 'Le serveur met trop de temps à répondre.',
}

export const errorMessage = (err) =>
  err instanceof ApiError ? ERROR_MESSAGES[err.kind] || ERROR_MESSAGES.server : ERROR_MESSAGES.server

const qs = (query) => {
  if (!query) return ''
  const parts = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
  return parts.length ? `?${parts.join('&')}` : ''
}

export function createHttpClient({ baseUrl, getToken, onUnauthorized, timeoutMs = 10000 }) {
  const root = String(baseUrl || '').replace(/\/+$/, '') + '/api'

  async function request(path, { method = 'GET', query, body, auth = true } = {}) {
    const headers = { Accept: 'application/json' }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const token = auth ? getToken?.() : null
    if (token) headers.Authorization = `Bearer ${token}`

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let res
    try {
      res = await fetch(root + path + qs(query), {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      })
    } catch (e) {
      throw new ApiError(e?.name === 'AbortError' ? 'timeout' : 'network', 0, ERROR_MESSAGES.network)
    } finally {
      clearTimeout(timer)
    }

    if (res.ok) {
      try { return await res.json() } catch { throw new ApiError('server', res.status, ERROR_MESSAGES.server) }
    }
    if (res.status === 401) {
      if (path === '/auth/login') throw new ApiError('credentials', 401, ERROR_MESSAGES.credentials)
      onUnauthorized?.()
      throw new ApiError('auth', 401, ERROR_MESSAGES.auth)
    }
    if (res.status === 403) throw new ApiError('forbidden', 403, ERROR_MESSAGES.forbidden)
    if (res.status === 404) throw new ApiError('notfound', 404, ERROR_MESSAGES.notfound)
    if (res.status === 400 || res.status === 422) throw new ApiError('validation', res.status, ERROR_MESSAGES.validation)
    throw new ApiError('server', res.status, ERROR_MESSAGES.server)
  }

  return {
    isDemo: false,
    health: () => request('/health', { auth: false }),
    login: (username, password) => request('/auth/login', { method: 'POST', body: { username, password }, auth: false }),
    me: () => request('/auth/me'),
    machines: () => request('/machines'),
    latest: (machineId) => request(`/machines/${encodeURIComponent(machineId)}/latest`),
    measurements: (machineId, params) => request(`/machines/${encodeURIComponent(machineId)}/measurements`, { query: params }),
    alerts: (params) => request('/alerts', { query: params }),
    ingestionErrors: (params) => request('/ingestion-errors', { query: params }),
    odooRetry: () => request('/odoo/retry', { method: 'POST' }),
    ack: (alertId, note) =>
      request(`/alerts/${encodeURIComponent(alertId)}/ack`, { method: 'PATCH', body: note ? { note } : {} }),
  }
}
