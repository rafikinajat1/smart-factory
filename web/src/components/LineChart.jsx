import { useId, useState } from 'react'
import { useElementWidth } from '../hooks.js'
import { fmtNum, fmtDateTime, fmtUtc } from '../lib/format.js'
import { statusMeta } from '../lib/status.js'

export default function LineChart({ title, unit, decimals = 1, points, warning, critical, gapSeconds = 30 }) {
  const [ref, width] = useElementWidth()
  const [hover, setHover] = useState(null)
  const gradId = useId()
  const H = 236
  const M = { l: 50, r: 16, t: 18, b: 28 }
  const w = width
  const iw = w - M.l - M.r
  const ih = H - M.t - M.b

  if (!points.length) return <div ref={ref} className="chart chart--empty">—</div>

  const t0 = points[0].t.getTime()
  const t1 = points[points.length - 1].t.getTime()
  const vals = points.map((p) => p.v).concat([warning, critical].filter((x) => typeof x === 'number'))
  let lo = Math.min(...vals)
  let hi = Math.max(...vals)
  const pad = (hi - lo || 1) * 0.14
  lo -= pad
  hi += pad

  const x = (t) => M.l + (t1 === t0 ? iw / 2 : ((t - t0) / (t1 - t0)) * iw)
  const y = (v) => M.t + ih - ((v - lo) / (hi - lo)) * ih

  const segs = []
  let cur = []
  points.forEach((p, i) => {
    if (i > 0 && (p.t - points[i - 1].t) / 1000 > gapSeconds * 2) {
      segs.push(cur)
      cur = []
    }
    cur.push(p)
  })
  segs.push(cur)

  const ticks = Array.from({ length: 4 }, (_, i) => lo + ((hi - lo) * i) / 3)
  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - r.left
    let best = 0
    let d = Infinity
    points.forEach((p, i) => {
      const dd = Math.abs(x(p.t.getTime()) - px)
      if (dd < d) { d = dd; best = i }
    })
    setHover(best)
  }
  const hp = hover !== null ? points[hover] : null
  const baseline = M.t + ih

  return (
    <div ref={ref} className="chart">
      <svg width={w} height={H} role="img" aria-label={`${title}, ${points.length} mesures`} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.18" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {ticks.map((tv, i) => (
          <g key={i}>
            <line x1={M.l} x2={w - M.r} y1={y(tv)} y2={y(tv)} className="chart__grid" />
            <text x={M.l - 8} y={y(tv) + 4} textAnchor="end" className="chart__axis">{fmtNum(tv, decimals)}</text>
          </g>
        ))}

        {[['warning', warning], ['critical', critical]].map(([k, v]) => typeof v === 'number' && (
          <g key={k}>
            <line x1={M.l} x2={w - M.r} y1={y(v)} y2={y(v)} stroke={statusMeta(k).color} strokeDasharray="5 4" strokeWidth="1.3" opacity="0.85" />
            <text x={w - M.r - 4} y={y(v) - 5} textAnchor="end" className="chart__axis chart__axis--tag" fill={statusMeta(k).color}>
              {fmtNum(v, decimals)} {unit}
            </text>
          </g>
        ))}

        {segs.map((s, i) => {
          if (s.length <= 1) return null
          const pts = s.map((p) => `${x(p.t.getTime())},${y(p.v)}`).join(' ')
          const areaPts = `${x(s[0].t.getTime())},${baseline} ${pts} ${x(s[s.length - 1].t.getTime())},${baseline}`
          return (
            <g key={i}>
              <polygon fill={`url(#${gradId})`} points={areaPts} />
              <polyline fill="none" className="chart__line" points={pts} />
            </g>
          )
        })}

        {points.length <= 120 && points.map((p) => (
          <circle key={p.id} cx={x(p.t.getTime())} cy={y(p.v)} r="2.6" fill={statusMeta(p.status).color} />
        ))}

        <text x={M.l} y={H - 6} className="chart__axis">{fmtDateTime(points[0].t.toISOString())}</text>
        <text x={w - M.r} y={H - 6} textAnchor="end" className="chart__axis">{fmtDateTime(points[points.length - 1].t.toISOString())}</text>

        {hp && (
          <g>
            <line x1={x(hp.t.getTime())} x2={x(hp.t.getTime())} y1={M.t} y2={baseline} className="chart__cursor" />
            <circle cx={x(hp.t.getTime())} cy={y(hp.v)} r="5.5" fill={statusMeta(hp.status).color} stroke="var(--card)" strokeWidth="2.5" />
          </g>
        )}
      </svg>

      <div className="chart__readout" aria-live="off">
        {hp ? (
          <div className="chart__readout-pill">
            <strong>{fmtNum(hp.v, decimals)} {unit}</strong>
            <span className="chart__sep">·</span>
            <span style={{ color: statusMeta(hp.status).color, fontWeight: 600 }}>{statusMeta(hp.status).label}</span>
            <span className="chart__sep">·</span>
            <span title={fmtUtc(hp.t.toISOString())}>{fmtDateTime(hp.t.toISOString())}</span>
          </div>
        ) : (
          <span className="muted small">—</span>
        )}
      </div>
    </div>
  )
}
