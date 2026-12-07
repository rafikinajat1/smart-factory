export function normalizeApiUrl(raw) {
  let u = String(raw || '').trim()
  if (!u) return ''
  if (!/^https?:\/\//i.test(u)) u = `http://${u}`
  return u.replace(/\/+$/, '').replace(/\/api$/i, '')
}

export const isLoopback = (u) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(u)
export const isInsecure = (u) => /^http:\/\//i.test(u)
