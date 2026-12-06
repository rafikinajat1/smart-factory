import { fmtNum } from '../lib/format.js'
import { statusMeta } from '../lib/status.js'

export default function Gauge({ label, value, unit, decimals, warning, critical, dim }) {
  const max = critical * 1.4
  const pctNum = (v) => Math.max(0, Math.min(100, (v / max) * 100))
  const pct = (v) => `${pctNum(v)}%`
  const has = typeof value === 'number' && Number.isFinite(value)
  const warnColor = statusMeta('warning').color
  const critColor = statusMeta('critical').color

  return (
    <div className={`gauge ${dim ? 'gauge--dim' : ''}`}>
      <div className="gauge__head">
        <span className="gauge__label">{label}</span>
        <div className="gauge__thresholds">
          <span className="gauge__th" style={{ color: warnColor }}>W {fmtNum(warning, decimals)}</span>
          <span className="gauge__th" style={{ color: critColor }}>C {fmtNum(critical, decimals)}</span>
        </div>
      </div>

      <div className="gauge__value-row" data-testid={`value-${unit}`}>
        <span className="gauge__value">
          {has ? fmtNum(value, decimals) : '—'}
        </span>
        <span className="gauge__unit">{unit}</span>
      </div>

      <div className="gauge__track" role="img" aria-label={`${label} : ${has ? fmtNum(value, decimals) : 'aucune valeur'} ${unit}`}>
        <div className="gauge__zone gauge__zone--warn" style={{ left: pct(warning), width: `${pctNum(critical) - pctNum(warning)}%` }} />
        <div className="gauge__zone gauge__zone--crit" style={{ left: pct(critical), width: `${100 - pctNum(critical)}%` }} />
        {has && <div className="gauge__fill" style={{ width: pct(value) }} />}
        <i className="gauge__tick" style={{ left: pct(warning), '--c': warnColor }} />
        <i className="gauge__tick" style={{ left: pct(critical), '--c': critColor }} />
      </div>

      <div className="gauge__scale">
        <span>0 {unit}</span>
        <span>{fmtNum(max, decimals)} {unit}</span>
      </div>
    </div>
  )
}
