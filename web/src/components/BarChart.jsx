import { useElementWidth } from '../hooks.js'

const niceMax = (v) => {
  if (!(v > 0)) return 1
  const exp = Math.pow(10, Math.floor(Math.log10(v)))
  const f = v / exp
  const n = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10
  return n * exp
}

/**
 * Histogramme SVG sans dépendance.
 * series : [{ key, label, cls }]   data : [{ label, values: { [key]: number|null } }]
 * mode : 'stacked' | 'grouped'
 */
export default function BarChart({ title, unit = '', series, data, mode = 'stacked', formatValue = (v) => String(v), height = 230, integerAxis = false }) {
  const [ref, width] = useElementWidth()
  const M = { l: 46, r: 12, t: 26, b: 30 }
  const iw = width - M.l - M.r
  const ih = height - M.t - M.b

  const totals = data.map((d) =>
    mode === 'stacked'
      ? series.reduce((s, k) => s + (d.values[k.key] || 0), 0)
      : Math.max(0, ...series.map((k) => d.values[k.key] || 0)),
  )
  const max = Math.max(0, ...totals)
  const hasData = max > 0
  let top = niceMax(max)
  if (integerAxis) top = Math.max(1, Math.ceil(max / 4)) * 4
  const ticks = Array.from({ length: 5 }, (_, i) => (top * i) / 4)
  const y = (v) => M.t + ih - (v / top) * ih
  const slot = data.length ? iw / data.length : iw
  const barW = Math.max(3, Math.min(40, slot * (mode === 'grouped' ? 0.8 : 0.6)))
  const labelEvery = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor(iw / 48))))

  return (
    <div ref={ref} className="chart bar-chart">
      <svg width={width} height={height} role="img" aria-label={`${title}${unit ? ` (${unit})` : ''}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line className="chart__grid" x1={M.l} x2={width - M.r} y1={y(t)} y2={y(t)} />
            <text className="chart__axis" x={M.l - 8} y={y(t) + 4} textAnchor="end">
              {integerAxis ? Math.round(t) : Number.isInteger(t) ? t : t.toFixed(1).replace('.', ',')}
            </text>
          </g>
        ))}
        {unit && <text className="chart__axis chart__axis--tag" x={4} y={12}>{unit}</text>}

        {data.map((d, i) => {
          const cx = M.l + slot * i + slot / 2
          let acc = 0
          return (
            <g key={d.label + i}>
              {mode === 'stacked' &&
                series.map((k) => {
                  const v = d.values[k.key] || 0
                  if (!v) return null
                  const y1 = y(acc + v)
                  const h = y(acc) - y1
                  acc += v
                  return (
                    <rect key={k.key} className={`bar ${k.cls}`} x={cx - barW / 2} y={y1} width={barW} height={Math.max(h, 1)} rx="2">
                      <title>{`${d.label} — ${k.label} : ${formatValue(v)}`}</title>
                    </rect>
                  )
                })}
              {mode === 'grouped' &&
                series.map((k, j) => {
                  const v = d.values[k.key]
                  if (v === null || v === undefined || !(v > 0)) return null
                  const w = barW / series.length
                  const x0 = cx - barW / 2 + j * w
                  return (
                    <rect key={k.key} className={`bar ${k.cls}`} x={x0} y={y(v)} width={Math.max(w - 2, 2)} height={Math.max(y(0) - y(v), 1)} rx="2">
                      <title>{`${d.label} — ${k.label} : ${formatValue(v)}`}</title>
                    </rect>
                  )
                })}
              {i % labelEvery === 0 && (
                <text className="chart__axis" x={cx} y={height - 8} textAnchor="middle">{d.label}</text>
              )}
            </g>
          )
        })}
        {!hasData && (
          <text className="chart__axis" x={M.l + iw / 2} y={M.t + ih / 2} textAnchor="middle">Aucune donnée sur la période</text>
        )}
      </svg>
      <ul className="legend" aria-label="Légende">
        {series.map((k) => (
          <li key={k.key}><span className={`legend__swatch ${k.cls}`} aria-hidden="true" />{k.label}</li>
        ))}
      </ul>
    </div>
  )
}
