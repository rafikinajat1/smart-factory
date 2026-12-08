import { useSession } from '../session.jsx'
import { useTheme } from '../theme.jsx'
import { API_URL } from '../lib/config.js'
import { roleLabel, roleDescription } from '../lib/roles.js'
import { fmtDateTime } from '../lib/format.js'

export default function Settings() {
  const { session, api } = useSession()
  const { theme, setTheme } = useTheme()
  const expires = session?.expiresAt ? new Date(session.expiresAt).toISOString() : null

  return (
    <div className="stack">
      <section className="card">
        <div className="card__head"><h3>Apparence</h3></div>
        <div className="chips" role="radiogroup" aria-label="Thème">
          {[['light', 'Clair'], ['dark', 'Sombre']].map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={theme === id}
              className={theme === id ? 'chip chip--on' : 'chip'}
              onClick={() => setTheme(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="muted small">Le choix est conservé sur cet appareil.</p>
      </section>

      <section className="card">
        <div className="card__head"><h3>Session</h3></div>
        <dl className="dl">
          <div><dt>Utilisateur</dt><dd>{session?.username}</dd></div>
          <div><dt>Rôle (renvoyé par l’API)</dt><dd>{roleLabel(session?.role)} <code>{session?.role}</code></dd></div>
          <div><dt>Session valide jusqu’au</dt><dd>{fmtDateTime(expires)}</dd></div>
          <div><dt>Source des données</dt><dd>{api.isDemo ? 'Mode démonstration (données fictives)' : API_URL}</dd></div>
        </dl>
        <p className="muted small">{roleDescription(session?.role)}</p>
      </section>
    </div>
  )
}
