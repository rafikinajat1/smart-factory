import { describe, it, expect, vi, afterEach } from 'vitest'
import { createHttpClient, ApiError } from './api.js'

const client = (over = {}) => createHttpClient({ baseUrl: 'http://x:8000/', getToken: () => 'tok', onUnauthorized: over.onUnauthorized })
const resp = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body })
afterEach(() => vi.unstubAllGlobals())

describe('client HTTP', () => {
  it('envoie le jeton Bearer et construit /api + query', async () => {
    const f = vi.fn(async () => resp(200, { items: [] }))
    vi.stubGlobal('fetch', f)
    await client().measurements('MP-01', { limit: 50, offset: 0, from: '2026-12-06T10:00:00Z', simulated: undefined })
    const [url, opts] = f.mock.calls[0]
    expect(url).toBe('http://x:8000/api/machines/MP-01/measurements?limit=50&offset=0&from=2026-12-06T10%3A00%3A00Z')
    expect(opts.headers.Authorization).toBe('Bearer tok')
  })
  it('401 sur une route métier : déconnexion', async () => {
    const onUnauthorized = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async () => resp(401, {})))
    await expect(client({ onUnauthorized }).machines()).rejects.toMatchObject({ kind: 'auth' })
    expect(onUnauthorized).toHaveBeenCalled()
  })
  it('401 au login : identifiants incorrects, pas de déconnexion', async () => {
    const onUnauthorized = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async () => resp(401, {})))
    await expect(client({ onUnauthorized }).login('a', 'b')).rejects.toMatchObject({ kind: 'credentials' })
    expect(onUnauthorized).not.toHaveBeenCalled()
  })
  it.each([[403, 'forbidden'], [404, 'notfound'], [400, 'validation'], [500, 'server'], [503, 'server']])('statut %i -> %s', async (st, kind) => {
    vi.stubGlobal('fetch', vi.fn(async () => resp(st, { detail: 'secret interne' })))
    const e = await client().alerts().catch((x) => x)
    expect(e).toBeInstanceOf(ApiError)
    expect(e.kind).toBe(kind)
    expect(e.message).not.toContain('secret interne')
  })
  it('réseau coupé : erreur réseau', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    await expect(client().machines()).rejects.toMatchObject({ kind: 'network' })
  })
  it('l’acquittement envoie PATCH avec la note', async () => {
    const f = vi.fn(async () => resp(200, {}))
    vi.stubGlobal('fetch', f)
    await client().ack('a-1', 'vu')
    expect(f.mock.calls[0][1].method).toBe('PATCH')
    expect(f.mock.calls[0][0]).toContain('/api/alerts/a-1/ack')
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ note: 'vu' })
  })
})
