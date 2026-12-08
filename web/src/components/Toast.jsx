import { createContext, useCallback, useContext, useRef, useState } from 'react'

const Ctx = createContext({ push: () => {} })
export const useToast = () => useContext(Ctx)

export function ToastProvider({ children }) {
  const [items, setItems] = useState([])
  const id = useRef(0)

  const push = useCallback((message, kind = 'info') => {
    const key = ++id.current
    setItems((l) => [...l, { key, message, kind }])
    setTimeout(() => setItems((l) => l.filter((t) => t.key !== key)), 4500)
  }, [])

  return (
    <Ctx.Provider value={{ push }}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((t) => (
          <div key={t.key} className={`toast toast--${t.kind}`} role={t.kind === 'error' ? 'alert' : 'status'}>
            {t.message}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}
