const env = import.meta.env || {}
export const API_URL = env.VITE_API_URL || 'http://127.0.0.1:8000'
export const MACHINE_ID = 'MP-01'
export const REFRESH_MS = Math.max(2, Number(env.VITE_REFRESH_SECONDS) || 5) * 1000
export const ENABLE_DEMO = String(env.VITE_ENABLE_DEMO ?? 'true') !== 'false'
