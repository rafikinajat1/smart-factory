import { useCallback, useEffect, useRef, useState } from 'react'

export function useAsync(fn, deps, { intervalMs = 0, enabled = true } = {}) {
  const [state, setState] = useState({ data: null, error: null, loading: enabled, updatedAt: null })
  const seq = useRef(0)
  const fnRef = useRef(fn)
  fnRef.current = fn

  const run = useCallback(async () => {
    const id = ++seq.current
    setState((s) => ({ ...s, loading: true }))
    try {
      const data = await fnRef.current()
      if (id === seq.current) setState({ data, error: null, loading: false, updatedAt: new Date() })
    } catch (error) {
      if (id === seq.current) setState((s) => ({ ...s, error, loading: false }))
    }
  }, [])

  useEffect(() => {
    if (!enabled) return undefined
    run()
    if (!intervalMs) return () => { seq.current++ }
    const t = setInterval(() => { if (document.visibilityState !== 'hidden') run() }, intervalMs)
    return () => { clearInterval(t); seq.current++ }
  }, [...deps, intervalMs, enabled])

  return { ...state, reload: run }
}

export function useElementWidth() {
  const ref = useRef(null)
  const [w, setW] = useState(640)
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const update = () => setW(Math.max(280, Math.floor(el.getBoundingClientRect().width)))
    update()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}
