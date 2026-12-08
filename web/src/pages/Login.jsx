import { useState } from 'react'
import { useSession } from '../session.jsx'
import { errorMessage } from '../lib/api.js'
import { ENABLE_DEMO } from '../lib/config.js'
import { useTheme } from '../theme.jsx'
import Icon from '../components/Icons.jsx'

export default function Login() {
  const { login, loginDemo, notice } = useSession()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [demoRole, setDemoRole] = useState('operator')
  const [show, setShow] = useState(false)
  const { theme, toggle } = useTheme()

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try { await login(username.trim(), password) }
    catch (err) { setError(errorMessage(err)); setPassword('') }
    finally { setBusy(false) }
  }

  return (
    <main className="login">
      <aside className="login__hero" aria-hidden="true">
        <div className="login__hero-brand">
          <div className="brand__icon">
            <svg width="22" height="22" viewBox="0 0 32 32">
              <path d="M4 20h6l4-11 5 16 4-11h5" stroke="currentColor" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <span className="brand__name">Smart Factory</span>
        </div>
        <h2>Supervision industrielle en temps réel</h2>
        <p>Températures, vibrations, alertes et maintenance de vos équipements dans une seule interface.</p>
      </aside>
      <section className="login__panel">
        <button type="button" className="icon-btn login__theme" onClick={toggle} aria-label={theme === 'dark' ? 'Passer au thème clair' : 'Passer au thème sombre'}>
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
        </button>
        <div className="login__brand">
          <div className="login__logo" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 32 32">
              <path d="M4 20h6l4-11 5 16 4-11h5" stroke="currentColor" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div>
            <h1>Smart Factory</h1>
            <p className="login__sub">Supervision industrielle · MP-01</p>
          </div>
        </div>

        {notice && <div className="notice" role="status">{notice}</div>}

        <form onSubmit={submit} className="form" aria-label="Connexion">
          <label>
            <span>Identifiant</span>
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required autoFocus />
          </label>
          <label>
            <span>Mot de passe</span>
            <span className="field">
              <input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
              <button type="button" className="field__toggle" onClick={() => setShow((v) => !v)} aria-label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} aria-pressed={show}>
                <Icon name={show ? 'eyeOff' : 'eye'} size={18} />
              </button>
            </span>
          </label>
          {error && <div className="errorbox errorbox--compact" role="alert"><p>{error}</p></div>}
          <button className="btn btn--primary btn--full" disabled={busy || !username || !password}>
            {busy ? 'Connexion…' : 'Se connecter'}
          </button>
        </form>

        {ENABLE_DEMO && (
          <div className="demo">
            <span className="demo__title">Accès démonstration</span>
            <div className="demo__row">
              <select value={demoRole} onChange={(e) => setDemoRole(e.target.value)} aria-label="Rôle de démonstration">
                <option value="viewer">Viewer (lecture seule)</option>
                <option value="operator">Opérateur</option>
                <option value="admin">Administrateur</option>
              </select>
              <button className="btn" type="button" onClick={() => loginDemo(demoRole)}>Ouvrir</button>
            </div>
          </div>
        )}
      </section>
    </main>
  )
}
