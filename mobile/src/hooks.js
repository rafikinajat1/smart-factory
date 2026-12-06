import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'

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
    let timer = null
    const start = () => { if (intervalMs && !timer) timer = setInterval(run, intervalMs) }
    const stop = () => { if (timer) { clearInterval(timer); timer = null } }
    start()
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') { run(); start() } else stop()
    })
    return () => { stop(); sub.remove(); seq.current++ }
  }, [...deps, intervalMs, enabled])

  return { ...state, reload: run }
}
