import { useState } from 'react'
import { useSession } from '../session.jsx'

const INITIAL_SESSIONS = [
  {
    id: 'MNT-101',
    machine_id: 'MP-01',
    risk_score: 78,
    recommended_date: '2026-12-09 09:00',
    reason: 'Tendance vibration RMS en hausse (+0.04 g/h)',
    status: 'suggested',
  },
  {
    id: 'MNT-100',
    machine_id: 'MP-01',
    risk_score: 52,
    recommended_date: '2026-12-05 14:00',
    reason: 'Contrôle préventif palier moteur (2 warning récents)',
    status: 'completed',
  },
]

const STATUS_LABELS = {
  suggested: { label: 'Suggérée', color: '#d97706', bg: '#fef3c7' },
  confirmed: { label: 'Confirmée', color: '#2563eb', bg: '#dbeafe' },
  completed: { label: 'Terminée', color: '#16a34a', bg: '#dcfce7' },
  cancelled: { label: 'Annulée', color: '#6b7280', bg: '#f3f4f6' },
}

export default function Maintenance() {
  const { session, machineId } = useSession()
  const [sessions, setSessions] = useState(INITIAL_SESSIONS)
  const canEdit = session?.role === 'operator' || session?.role === 'admin'

  const updateStatus = (id, nextStatus) => {
    setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, status: nextStatus } : s)))
  }

  const generateSession = () => {
    const nextId = `MNT-${102 + sessions.length}`
    setSessions((prev) => [
      {
        id: nextId,
        machine_id: machineId || 'MP-01',
        risk_score: 82,
        recommended_date: '2026-12-08 10:00',
        reason: 'Prédiction : dépassement seuil critique température estimé sous 36 h',
        status: 'suggested',
      },
      ...prev,
    ])
  }

  return (
    <div className="page">
      <div className="card" style={{ borderLeft: '4px solid #d97706', marginBottom: 16 }}>
        <strong>Maquette — Maintenance prédictive</strong>
        <p style={{ margin: '6px 0 0', opacity: 0.85 }}>
          Prototype d&apos;interface pour anticiper les pannes de <strong>{machineId}</strong> et planifier des séances préventives.
        </p>
      </div>

      <section className="card" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h2 style={{ margin: 0 }}>Analyse prédictive — {machineId}</h2>
            <p style={{ margin: '4px 0 0', opacity: 0.8 }}>
              Risque estimé : <strong style={{ color: '#dc2626' }}>78 / 100 (Élevé)</strong> · Délai avant panne estimé : <strong>~36 h</strong>
            </p>
            <p style={{ margin: '4px 0 0', fontSize: 14, opacity: 0.75 }}>
              Tendances : Température +1.8 °C/h · Vibration +0.04 g/h
            </p>
          </div>
          <button className="btn" disabled={!canEdit} onClick={generateSession}>
            Générer une séance préventive
          </button>
        </div>
        {!canEdit && (
          <p style={{ margin: '8px 0 0', fontSize: 13, opacity: 0.7 }}>
            Rôle <strong>{session?.role}</strong> : lecture seule (rôle operator ou admin requis pour planifier).
          </p>
        )}
      </section>

      <section className="card">
        <h3 style={{ marginTop: 0 }}>Séances de maintenance ({sessions.length})</h3>
        <div style={{ display: 'grid', gap: 12 }}>
          {sessions.map((item) => {
            const meta = STATUS_LABELS[item.status] || STATUS_LABELS.suggested
            return (
              <div
                key={item.id}
                style={{
                  border: '1px solid #e5e7eb',
                  borderRadius: 8,
                  padding: 12,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <strong>{item.id}</strong>
                    <span
                      style={{
                        background: meta.bg,
                        color: meta.color,
                        padding: '2px 8px',
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 600,
                      }}
                    >
                      {meta.label}
                    </span>
                    <span style={{ fontSize: 13, opacity: 0.75 }}>Risque {item.risk_score}%</span>
                  </div>
                  <div>{item.reason}</div>
                  <div style={{ fontSize: 13, opacity: 0.75, marginTop: 4 }}>
                    Date recommandée : {item.recommended_date}
                  </div>
                </div>

                {canEdit && (
                  <div style={{ display: 'flex', gap: 8 }}>
                    {item.status === 'suggested' && (
                      <button className="btn btn--sm" onClick={() => updateStatus(item.id, 'confirmed')}>
                        Confirmer
                      </button>
                    )}
                    {(item.status === 'suggested' || item.status === 'confirmed') && (
                      <>
                        <button className="btn btn--sm btn--ghost" onClick={() => updateStatus(item.id, 'completed')}>
                          Terminer
                        </button>
                        <button className="btn btn--sm btn--ghost" onClick={() => updateStatus(item.id, 'cancelled')}>
                          Annuler
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
