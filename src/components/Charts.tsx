import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import type { ConabRecord } from '@/types'
import {
  aggregateByStateYear,
  aggregateByYear,
  referenceYear,
  runPredictiveModel,
} from '@/lib/analytics'
import {
  formatNumberPtBr,
  formatPercentPtBr,
  variationArrow,
  variationTone,
} from '@/lib/format'

/**
 * Gráficos em SVG próprio, sem biblioteca de gráficos.
 * - viewBox fixo + largura 100%: o navegador escala, sem medir o DOM.
 * - Tooltip nativo via <title> em cada ponto/barra/bolha e title nas
 *   células do heatmap; números principais também visíveis como rótulo.
 * - Sem animação: render é só o desenho final.
 */

const SERIES_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
]

const REGION_COLORS: Record<string, string> = {
  NORTE: 'var(--chart-1)',
  NORDESTE: 'var(--chart-5)',
  'CENTRO-OESTE': 'var(--chart-2)',
  SUDESTE: 'var(--chart-4)',
  SUL: 'var(--chart-3)',
}

const MODEL_LINE_STYLES: Record<string, { color: string; shortLabel: string }> = {
  naive: { color: 'var(--chart-4)', shortLabel: 'Naive' },
  mean3: { color: 'var(--chart-2)', shortLabel: 'Média 3a' },
  drift: { color: 'var(--chart-3)', shortLabel: 'Drift' },
  holt: { color: 'var(--chart-1)', shortLabel: 'Holt' },
  'log-linear': { color: 'var(--chart-5)', shortLabel: 'Log-linear' },
}

const UP_COLOR = 'var(--primary)'
const DOWN_COLOR = 'var(--destructive)'
const NEUTRAL_COLOR = 'var(--muted-foreground)'

function useChartWidth(initial = 760) {
  const ref = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(initial)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const update = () => setWidth(Math.max(320, Math.min(980, Math.floor(element.getBoundingClientRect().width))))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return [ref, width] as const
}

function toneColor(value: number): string {
  const tone = variationTone(value)
  if (tone === 'up') return UP_COLOR
  if (tone === 'down') return DOWN_COLOR
  return NEUTRAL_COLOR
}

function variationText(value: number): string {
  return `${variationArrow(value)} ${formatPercentPtBr(value, 1, { signed: true })}`
}

/** Ticks "redondos" de 0 até cobrir max (passos 1/2/2,5/5/10 × 10^n). */
function niceTicks(max: number, count = 5): { ticks: number[]; top: number; step: number } {
  if (!(max > 0)) return { ticks: [0], top: 1, step: 1 }
  const raw = max / count
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const normalized = raw / magnitude
  const step =
    (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10) *
    magnitude
  const top = Math.ceil(max / step) * step
  const ticks: number[] = []
  for (let value = 0; value <= top + step / 1000; value += step) {
    ticks.push(Math.round(value * 1000) / 1000)
  }
  return { ticks, top, step }
}

/** Ticks redondos dentro de [min, max], para eixos que não começam em zero. */
function rangeTicks(min: number, max: number, count = 5) {
  if (!(max > min)) return { ticks: [min], bottom: min, top: min + 1, step: 1 }
  const { step } = niceTicks(max - min, count)
  const bottom = Math.floor(min / step) * step
  const top = Math.ceil(max / step) * step
  const ticks: number[] = []
  for (let value = bottom; value <= top + step / 1000; value += step) {
    ticks.push(Math.round(value * 1000) / 1000)
  }
  return { ticks, bottom, top, step }
}

function tickFormatter(step: number): (value: number) => string {
  const digits = step >= 1 ? 0 : step >= 0.1 ? 1 : 2
  return (value) => formatNumberPtBr(value, digits)
}

/** Escolhe no máximo maxTicks anos, sempre incluindo o último. */
function pickYearTicks(years: number[], maxTicks = 8): number[] {
  if (years.length <= maxTicks) return years
  const stride = Math.ceil(years.length / maxTicks)
  const picked = years.filter((_, index) => index % stride === 0)
  const last = years[years.length - 1]
  if (picked[picked.length - 1] !== last) {
    if (last - picked[picked.length - 1] < stride / 2) picked.pop()
    picked.push(last)
  }
  return picked
}

/** Largura estimada do maior rótulo de tick, para a margem esquerda. */
function labelMargin(labels: string[], extra = 14): number {
  const longest = labels.reduce((max, label) => Math.max(max, label.length), 0)
  return Math.max(44, longest * 7 + extra)
}

interface Pt {
  x: number
  y: number
}

function linePath(points: Pt[]): string {
  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)},${point.y.toFixed(1)}`)
    .join(' ')
}

/* ------------------------------------------------------------------ */
/* Casca comum                                                         */
/* ------------------------------------------------------------------ */

interface LegendItem {
  color: string
  label: string
  detail?: string
  variation?: number
  dashed?: boolean
  line?: boolean
  opacity?: number
}

function Legend({ items }: { items: LegendItem[] }) {
  if (items.length === 0) return null
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 px-6 pb-1 text-xs">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={item.line
              ? 'inline-block h-0.5 w-4 shrink-0 rounded-full'
              : 'inline-block h-2.5 w-2.5 shrink-0 rounded-full'}
            style={{
              backgroundColor: item.dashed ? 'transparent' : item.color,
              border: item.dashed ? `2px dashed ${item.color}` : undefined,
              opacity: item.opacity,
            }}
          />
          <span className="font-semibold text-foreground">{item.label}</span>
          {item.detail && <span className="numeric text-muted-foreground">{item.detail}</span>}
          {item.variation !== undefined && Number.isFinite(item.variation) && (
            <span className="numeric font-semibold" style={{ color: toneColor(item.variation) }}>
              {variationText(item.variation)}
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}

function ChartShell({
  title,
  subtitle,
  legend,
  children,
}: {
  title: string
  subtitle?: string
  legend?: LegendItem[]
  children: ComponentChildren
}) {
  return (
    <section className="flex w-full flex-col rounded-lg border border-border/50 bg-card/50 text-card-foreground shadow-sm">
      <header className="px-6 pb-1 pt-5">
        <h3 className="text-lg font-bold leading-tight">{title}</h3>
        {subtitle && <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>}
      </header>
      {legend && <Legend items={legend} />}
      <div className="px-3 pb-3">{children}</div>
    </section>
  )
}

function EmptyState({ title, subtitle, message }: { title: string; subtitle?: string; message: string }) {
  return (
    <ChartShell title={title} subtitle={subtitle}>
      <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
        {message}
      </div>
    </ChartShell>
  )
}

/** Grade horizontal + rótulos do eixo Y + título do eixo Y (com unidade). */
function YAxis({
  ticks,
  format,
  y,
  left,
  right,
  title,
}: {
  ticks: number[]
  format: (value: number) => string
  y: (value: number) => number
  left: number
  right: number
  title: string
}) {
  const midY = (y(ticks[0]) + y(ticks[ticks.length - 1])) / 2
  return (
    <g>
      {ticks.map((tick) => (
        <g key={tick}>
          <line
            x1={left}
            x2={right}
            y1={y(tick)}
            y2={y(tick)}
            stroke="var(--border)"
            stroke-width="1"
            stroke-dasharray={tick === ticks[0] ? undefined : '3 3'}
          />
          <text
            x={left - 6}
            y={y(tick)}
            text-anchor="end"
            dominant-baseline="middle"
            font-size="11"
            fill="var(--muted-foreground)"
          >
            {format(tick)}
          </text>
        </g>
      ))}
      <text
        x={16}
        y={midY}
        text-anchor="middle"
        font-size="11"
        fill="var(--muted-foreground)"
        transform={`rotate(-90 16 ${midY})`}
      >
        {title}
      </text>
    </g>
  )
}

/** Rótulos do eixo X (anos) + título do eixo X, sem sobreposição nas bordas. */
function XYearAxis({
  years,
  x,
  baseY,
  title = 'Ano',
}: {
  years: number[]
  x: (year: number) => number
  baseY: number
  title?: string
}) {
  const visible = years.filter((year, index) => {
    if (index === 0 || index === years.length - 1) return true
    return x(year) - x(years[index - 1]) >= 52 && x(years[index + 1]) - x(year) >= 52
  })
  return (
    <g>
      {visible.map((year, index) => (
        <text
          key={year}
          x={x(year)}
          y={baseY + 16}
          text-anchor={index === 0 ? 'start' : index === visible.length - 1 ? 'end' : 'middle'}
          font-size="11"
          fill="var(--muted-foreground)"
        >
          {year}
        </text>
      ))}
      <text
        x={(x(years[0]) + x(years[years.length - 1])) / 2}
        y={baseY + 34}
        text-anchor="middle"
        font-size="11"
        fill="var(--muted-foreground)"
      >
        {title}
      </text>
    </g>
  )
}

/* ------------------------------------------------------------------ */
/* Evolução da produção (linhas por UF; barras se um ano só)           */
/* ------------------------------------------------------------------ */

interface TimeSeriesChartProps {
  data: ConabRecord[]
  selectedState?: string
  selectedYear?: number
  metric?: 'production' | 'productivity'
}

export function TimeSeriesChart({ data, selectedState, selectedYear, metric = 'production' }: TimeSeriesChartProps) {
  const model = useMemo(() => {
    const ref = referenceYear(data)
    const scoped = selectedYear
      ? data.filter((d) => d.year === selectedYear)
      : data.filter((d) => d.year <= ref)
    const aggregated = aggregateByStateYear(scoped)
    const yearForRanking = selectedYear ?? ref
    const rankedStates = aggregateByStateYear(data.filter((d) => d.year === yearForRanking))
      .sort((a, b) => b.production - a.production)
      .map((d) => d.state)
    const states = selectedState ? [selectedState] : rankedStates.slice(0, 5)
    const series = states
      .map((state, index) => {
        const points = aggregated
          .filter((d) => d.state === state)
          .sort((a, b) => a.year - b.year)
          .map((d) => ({ year: d.year, value: metric === 'productivity' ? d.productivity : d.production }))
          .filter((point) => point.value > 0)
        return { state, color: SERIES_COLORS[index % SERIES_COLORS.length], points }
      })
      .filter((s) => s.points.length > 0)
    const years = Array.from(new Set(series.flatMap((s) => s.points.map((p) => p.year)))).sort(
      (a, b) => a - b,
    )
    return { series, years }
  }, [data, selectedState, selectedYear, metric])

  const [chartRef, width] = useChartWidth()
  const isProductivity = metric === 'productivity'
  const unit = isProductivity ? 'kg/ha' : 'mil t'
  const title = isProductivity ? 'Evolução da Produtividade' : 'Evolução da Produção'
  const subtitle = isProductivity
    ? 'Produtividade ponderada pela área (kg/ha). Anos sem área ou produção informada ficam fora da linha.'
    : selectedYear
      ? `Produção em ${selectedYear}, culturas somadas (mil toneladas)`
      : 'Culturas somadas por UF (mil toneladas)'

  if (model.series.length === 0 || model.years.length === 0) {
    return (
      <EmptyState
        title={title}
        subtitle={subtitle}
        message={isProductivity ? 'Sem dados de produtividade para o recorte selecionado.' : 'Sem dados de produção para o recorte selecionado.'}
      />
    )
  }

  const { series, years } = model
  const maxValue = Math.max(...series.flatMap((s) => s.points.map((p) => p.value)))
  const { ticks, top, step } = niceTicks(maxValue)
  const formatTick = tickFormatter(step)

  const height = Math.max(300, Math.min(420, Math.round(width * 0.44)))
  const left = labelMargin(ticks.map(formatTick), 26)
  const right = width - (years.length > 1 ? 48 : 16)
  const plotTop = 14
  const baseY = height - 44
  const y = (value: number) => baseY - (value / top) * (baseY - plotTop)
  const firstYear = years[0]
  const lastYear = years[years.length - 1]
  const x = (year: number) =>
    years.length === 1
      ? (left + right) / 2
      : left + ((year - firstYear) / (lastYear - firstYear)) * (right - left)

  const endLabelY = new Map<string, number>()
  series
    .map((s) => ({ state: s.state, y: y(s.points[s.points.length - 1].value) }))
    .sort((a, b) => a.y - b.y)
    .forEach((item, index, items) => {
      const previous = index > 0 ? endLabelY.get(items[index - 1].state)! : plotTop
      endLabelY.set(item.state, Math.min(baseY - 8, Math.max(item.y, previous + 17)))
    })

  const legend: LegendItem[] = series.map((s) => {
    const last = s.points[s.points.length - 1]
    const first = s.points.find((point) => point.year >= last.year - 10) ?? s.points[0]
    return {
      color: s.color,
      label: s.state,
      detail: `${formatNumberPtBr(last.value)} ${unit} em ${last.year}`,
      variation:
        s.points.length > 1 && first.value > 0
          ? ((last.value - first.value) / first.value) * 100
          : undefined,
    }
  })

  const peak = series
    .flatMap((s) => s.points.map((p) => ({ state: s.state, ...p })))
    .sort((a, b) => b.value - a.value)[0]
  const ariaLabel =
    years.length === 1
      ? `${isProductivity ? 'Produtividade' : 'Produção'} em ${firstYear} por UF, em ${unit}: ${series
          .map((s) => `${s.state} ${formatNumberPtBr(s.points[0].value)}`)
          .join(', ')}.`
      : `Evolução da ${isProductivity ? 'produtividade' : 'produção'} em ${unit} de ${firstYear} a ${lastYear}, UFs ${series
          .map((s) => s.state)
          .join(', ')}. Maior valor: ${peak.state} em ${peak.year}, ${formatNumberPtBr(peak.value)} ${unit}.`

  return (
    <ChartShell title={title} subtitle={subtitle} legend={legend}>
      <svg
        ref={chartRef}
        viewBox={`0 0 ${width} ${height}`}
        className="block h-auto w-full"
        role="img"
        aria-label={ariaLabel}
        preserveAspectRatio="xMidYMid meet"
      >
        <YAxis
          ticks={ticks}
          format={formatTick}
          y={y}
          left={left}
          right={right}
          title={isProductivity ? 'Produtividade (kg/ha)' : 'Produção (mil t)'}
        />
        {years.length === 1 ? (
          <g>
            {series.map((s, index) => {
              const value = s.points[0].value
              const slot = (right - left) / series.length
              const barWidth = Math.min(72, slot * 0.6)
              const barX = left + slot * index + (slot - barWidth) / 2
              return (
                <g key={s.state}>
                  <rect
                    x={barX}
                    y={y(value)}
                    width={barWidth}
                    height={Math.max(0, baseY - y(value))}
                    rx="4"
                    fill={s.color}
                    fill-opacity="0.85"
                  >
                    <title>{`${s.state} em ${firstYear}: ${formatNumberPtBr(value)} ${unit}`}</title>
                  </rect>
                  <text
                    x={barX + barWidth / 2}
                    y={y(value) - 6}
                    text-anchor="middle"
                    font-size="11"
                    font-weight="600"
                    fill="var(--foreground)"
                  >
                    {formatNumberPtBr(value)}
                  </text>
                  <text
                    x={barX + barWidth / 2}
                    y={baseY + 16}
                    text-anchor="middle"
                    font-size="11"
                    font-weight="600"
                    fill="var(--foreground)"
                  >
                    {s.state}
                  </text>
                </g>
              )
            })}
            <text
              x={(left + right) / 2}
              y={baseY + 34}
              text-anchor="middle"
              font-size="11"
              fill="var(--muted-foreground)"
            >
              UF
            </text>
          </g>
        ) : (
          <g>
            {series.map((s) => {
              // Quebra a linha onde falta ano, para não inventar trecho.
              const segments: Pt[][] = []
              let current: Pt[] = []
              s.points.forEach((point, index) => {
                if (index > 0 && point.year - s.points[index - 1].year > 1 && current.length > 0) {
                  segments.push(current)
                  current = []
                }
                current.push({ x: x(point.year), y: y(point.value) })
              })
              if (current.length > 0) segments.push(current)
              const last = s.points[s.points.length - 1]
              return (
                <g key={s.state}>
                  {segments
                    .filter((segment) => segment.length > 1)
                    .map((segment, index) => (
                      <path
                        key={index}
                        d={linePath(segment)}
                        fill="none"
                        stroke={s.color}
                        stroke-width="2.5"
                        stroke-linejoin="round"
                        stroke-linecap="round"
                      />
                    ))}
                  {s.points.map((point) => (
                    <circle
                      key={point.year}
                      cx={x(point.year)}
                      cy={y(point.value)}
                      r="3"
                      fill="var(--card)"
                      stroke={s.color}
                      stroke-width="2"
                    >
                      <title>{`${s.state} em ${point.year}: ${formatNumberPtBr(point.value)} ${unit}`}</title>
                    </circle>
                  ))}
                  <text
                    x={x(last.year) + 8}
                    y={endLabelY.get(s.state) ?? y(last.value)}
                    dominant-baseline="middle"
                    font-size="11"
                    font-weight="700"
                    fill={s.color}
                  >
                    {s.state}
                  </text>
                </g>
              )
            })}
            <XYearAxis years={pickYearTicks(years)} x={x} baseY={baseY} />
          </g>
        )}
      </svg>
    </ChartShell>
  )
}

/* ------------------------------------------------------------------ */
/* Matriz de eficiência (heatmap em tabela, todos os anos)             */
/* ------------------------------------------------------------------ */

interface EfficiencyHeatmapProps {
  data: ConabRecord[]
  /** Mantido por compatibilidade; a matriz agora é uma tabela única com rolagem horizontal. */
  columns?: 1 | 2
}

export function EfficiencyHeatmap({ data }: EfficiencyHeatmapProps) {
  const model = useMemo(() => {
    const ref = referenceYear(data)
    const aggregated = aggregateByStateYear(data.filter((d) => d.year <= ref))
    const states = Array.from(new Set(aggregated.map((d) => d.state))).sort()
    // Todos os anos do recorte, do mais recente ao mais antigo: o recente
    // fica visível sem rolar, e a rolagem horizontal leva aos anos antigos.
    const years = Array.from(new Set(aggregated.map((d) => d.year))).sort((a, b) => b - a)
    const byStateYear = new Map(
      aggregated.map((d) => [`${d.state}|${d.year}`, d.productivity]),
    )
    const values = aggregated.map((d) => d.productivity).filter((v) => v > 0).sort((a, b) => a - b)
    // Escala pelo percentil 95: um ano/UF extremo não apaga o resto.
    const scaleMax = values.length > 0 ? values[Math.floor(values.length * 0.95)] : 1
    return { ref, states, years, byStateYear, scaleMax: Math.max(scaleMax, 1) }
  }, [data])

  const title = 'Matriz de Eficiência (kg/ha)'
  if (model.states.length === 0 || model.years.length === 0) {
    return (
      <EmptyState
        title={title}
        message="Sem dados de produtividade para o recorte selecionado."
      />
    )
  }

  const { ref, states, years, byStateYear, scaleMax } = model
  const cellStyle = (value: number | undefined) => {
    if (!value || value <= 0) return { color: 'var(--muted-foreground)' }
    const intensity = Math.sqrt(Math.min(value / scaleMax, 1))
    return {
      backgroundColor: `oklch(0.62 ${0.05 + 0.12 * intensity} 163 / ${0.18 + intensity * 0.82})`,
      color: intensity > 0.55 ? 'oklch(0.98 0.01 160)' : 'var(--foreground)',
    }
  }

  return (
    <section className="w-full min-w-0 max-w-full overflow-hidden rounded-lg border border-border/50 bg-card/50 text-card-foreground shadow-sm">
      <header className="px-6 pb-2 pt-5">
        <h3 className="text-lg font-bold leading-tight">{title}</h3>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Produtividade ponderada pela área, culturas somadas por UF e ano. {states.length} UFs e
          todos os {years.length} anos do recorte, do mais recente ({years[0]}) ao mais antigo (
          {years[years.length - 1]}). Role horizontalmente para ver os anos anteriores. Ano de
          referência: {ref}.
        </p>
        <div className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
          <span>Menor</span>
          <span
            aria-hidden="true"
            className="h-2.5 w-28 rounded"
            style={{
              background:
                'linear-gradient(to right, oklch(0.62 0.05 163 / 0.18), oklch(0.62 0.17 163 / 1))',
            }}
          />
          <span>Maior (escala até {formatNumberPtBr(scaleMax)} kg/ha)</span>
        </div>
      </header>
      <div className="max-h-[520px] overflow-auto px-3 pb-4 [scrollbar-gutter:stable]" tabIndex={0} aria-label="Matriz rolável de produtividade por UF e ano">
        <table className="w-full min-w-max border-separate [border-spacing:3px]">
          <caption className="sr-only">
            Produtividade em quilogramas por hectare por UF e ano, do ano mais recente ao mais
            antigo.
          </caption>
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky left-0 top-0 z-20 bg-card px-2 py-2 text-left text-xs font-bold text-foreground"
              >
                UF
              </th>
              {years.map((year) => (
                <th
                  key={year}
                  scope="col"
                  className={`sticky top-0 z-10 min-w-16 bg-card px-1.5 py-2 text-center numeric text-xs ${
                    year === ref ? 'font-bold text-primary' : 'font-normal text-muted-foreground'
                  }`}
                  title={year === ref ? `${year} (ano de referência)` : String(year)}
                >
                  {year}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {states.map((state) => (
              <tr key={state}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 bg-card px-2 text-left text-sm font-bold text-foreground"
                >
                  {state}
                </th>
                {years.map((year) => {
                  const value = byStateYear.get(`${state}|${year}`)
                  return (
                    <td
                      key={year}
                      className="h-8 min-w-16 rounded px-1.5 text-center numeric text-[11px] font-semibold"
                      style={cellStyle(value)}
                      title={
                        value && value > 0
                          ? `${state} em ${year}: ${formatNumberPtBr(value)} kg/ha ponderados`
                          : `${state} em ${year}: sem registro no recorte`
                      }
                    >
                      {value && value > 0 ? formatNumberPtBr(value) : '–'}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Produção por UF (barras horizontais + variação anual)               */
/* ------------------------------------------------------------------ */

interface RegionalBarChartProps {
  data: ConabRecord[]
  selectedYear?: number
}

export function RegionalBarChart({ data, selectedYear: propYear }: RegionalBarChartProps) {
  const selectedYear = propYear ?? referenceYear(data)
  const model = useMemo(() => {
    const current = aggregateByStateYear(data.filter((d) => d.year === selectedYear))
      .sort((a, b) => b.production - a.production)
      .slice(0, 10)
    const previousYear = data
      .map((d) => d.year)
      .filter((year) => year < selectedYear)
      .sort((a, b) => b - a)[0]
    const previous = new Map(
      previousYear
        ? aggregateByStateYear(data.filter((d) => d.year === previousYear)).map((d) => [
            d.state,
            d.production,
          ])
        : [],
    )
    return {
      previousYear,
      rows: current.map((row) => {
        const before = previous.get(row.state)
        return {
          ...row,
          variation:
            before && before > 0 ? ((row.production - before) / before) * 100 : undefined,
        }
      }),
    }
  }, [data, selectedYear])

  const [chartRef, width] = useChartWidth()
  const title = `Produção Total por UF (${selectedYear || 'sem ano'})`
  if (model.rows.length === 0) {
    return (
      <EmptyState
        title={title}
        message="Sem dados de produção para o ano e o recorte selecionados."
      />
    )
  }

  const { rows, previousYear } = model
  const maxValue = Math.max(...rows.map((row) => row.production))
  const { ticks, top, step } = niceTicks(maxValue, 4)
  const formatTick = tickFormatter(step)

  const rowHeight = width < 560 ? 34 : 30
  const plotTop = 8
  const baseY = plotTop + rows.length * rowHeight
  const height = baseY + 44
  const left = 44
  // Espaço à direita para o rótulo "valor mil t ↑ +x,x%" da maior barra.
  const right = width - 210
  const x = (value: number) => left + (value / top) * (right - left)

  const ariaLabel = `Produção total por UF em ${selectedYear}, em mil toneladas: ${rows
    .map((row) => `${row.state} ${formatNumberPtBr(row.production)}`)
    .join(', ')}.`

  return (
    <ChartShell
      title={title}
      subtitle={
        previousYear
          ? `Top ${rows.length} UFs, culturas somadas. Variação contra ${previousYear}.`
          : `Top ${rows.length} UFs, culturas somadas.`
      }

    >
      <svg
        ref={chartRef}
        viewBox={`0 0 ${width} ${height}`}
        className="block h-auto w-full"
        role="img"
        aria-label={ariaLabel}
        preserveAspectRatio="xMidYMid meet"
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={x(tick)}
              x2={x(tick)}
              y1={plotTop}
              y2={baseY}
              stroke="var(--border)"
              stroke-width="1"
              stroke-dasharray={tick === 0 ? undefined : '3 3'}
            />
            <text
              x={x(tick)}
              y={baseY + 16}
              text-anchor="middle"
              font-size="11"
              fill="var(--muted-foreground)"
            >
              {formatTick(tick)}
            </text>
          </g>
        ))}
        <text
          x={(left + right) / 2}
          y={baseY + 34}
          text-anchor="middle"
          font-size="11"
          fill="var(--muted-foreground)"
        >
          Produção (mil t)
        </text>
        {rows.map((row, index) => {
          const barY = plotTop + index * rowHeight + 4
          const barHeight = rowHeight - 9
          const barEnd = x(row.production)
          return (
            <g key={row.state}>
              <text
                x={left - 8}
                y={barY + barHeight / 2}
                text-anchor="end"
                dominant-baseline="middle"
                font-size="12"
                font-weight="700"
                fill="var(--foreground)"
              >
                {row.state}
              </text>
              <rect
                x={left}
                y={barY}
                width={Math.max(2, barEnd - left)}
                height={barHeight}
                rx="4"
                fill="var(--primary)"
                fill-opacity={String(1 - index * 0.055)}
              >
                <title>
                  {`${row.state} em ${selectedYear}: ${formatNumberPtBr(row.production)} mil t, ` +
                    `${formatNumberPtBr(row.area)} mil ha, ${formatNumberPtBr(row.productivity)} kg/ha` +
                    (row.variation !== undefined && previousYear
                      ? `, variação de ${variationText(row.variation)} contra ${previousYear}`
                      : '')}
                </title>
              </rect>
              <text
                x={barEnd + 8}
                y={barY + barHeight / 2}
                dominant-baseline="middle"
                font-size="11"
                fill="var(--foreground)"
              >
                <tspan font-weight="600">{formatNumberPtBr(row.production)} mil t</tspan>
                {row.variation !== undefined && (
                  <tspan dx="8" font-weight="700" fill={toneColor(row.variation)}>
                    {variationText(row.variation)}
                  </tspan>
                )}
              </text>
            </g>
          )
        })}
      </svg>
    </ChartShell>
  )
}

/* ------------------------------------------------------------------ */
/* Área x produtividade (bolhas por UF)                                */
/* ------------------------------------------------------------------ */

interface ProductivityScatterProps {
  data: ConabRecord[]
}

export function ProductivityScatter({ data }: ProductivityScatterProps) {
  const scatterYear = useMemo(() => referenceYear(data), [data])
  const points = useMemo(
    () =>
      aggregateByStateYear(data.filter((d) => d.year === scatterYear))
        .filter((d) => d.area > 0 && d.productivity > 0)
        .map((d) => ({
          state: d.state,
          region: d.region,
          area: d.area,
          productivity: d.productivity,
          production: d.production,
        })),
    [data, scatterYear],
  )

  const [chartRef, width] = useChartWidth()
  const title = `Área x Produtividade Ponderada (${scatterYear || 'sem ano'})`
  const subtitle =
    'Uma bolha por UF no ano de referência do recorte. Eixo de área em escala logarítmica para separar UFs pequenas e grandes. Tamanho da bolha: produção total.'
  if (points.length === 0) {
    return (
      <EmptyState
        title={title}
        subtitle={subtitle}
        message="Sem dados de área e produtividade para o recorte selecionado."
      />
    )
  }

  const maxArea = Math.max(...points.map((p) => p.area))
  const minArea = Math.min(...points.map((p) => p.area))
  const maxProduction = Math.max(...points.map((p) => p.production))
  const logMin = Math.floor(Math.log10(Math.max(minArea, 0.1)))
  const logMax = Math.log10(Math.max(maxArea, 1)) + 0.12
  const xTicks = Array.from({ length: Math.floor(logMax) - logMin + 1 }, (_, i) => 10 ** (logMin + i))
  const xScale = { ticks: xTicks, top: 10 ** logMax, step: 1 }
  const yScale = rangeTicks(
    Math.min(...points.map((p) => p.productivity)),
    Math.max(...points.map((p) => p.productivity)),
    5,
  )
  const formatX = (value: number) => formatNumberPtBr(value, value < 1 ? 1 : 0)
  const formatY = tickFormatter(yScale.step)

  const height = Math.max(320, Math.min(430, Math.round(width * 0.48)))
  const left = labelMargin(yScale.ticks.map(formatY), 26)
  const right = width - 24
  const plotTop = 16
  const baseY = height - 48
  const x = (value: number) =>
    left + ((Math.log10(Math.max(value, 10 ** logMin)) - logMin) / Math.max(logMax - logMin, 1)) * (right - left)
  const y = (value: number) =>
    baseY - ((value - yScale.bottom) / (yScale.top - yScale.bottom)) * (baseY - plotTop)
  const radius = (production: number) =>
    5 + 13 * Math.sqrt(Math.max(production, 0) / Math.max(maxProduction, 1))

  const regions = Array.from(new Set(points.map((p) => p.region))).sort()
  const legend: LegendItem[] = regions.map((region) => ({
    color: REGION_COLORS[region] ?? 'var(--primary)',
    label: region,
  }))

  const largestArea = [...points].sort((a, b) => b.area - a.area)[0]
  const bestProductivity = [...points].sort((a, b) => b.productivity - a.productivity)[0]
  const ariaLabel =
    `Área plantada em mil hectares contra produtividade em quilogramas por hectare, ` +
    `${points.length} UFs em ${scatterYear}. Maior área: ${largestArea.state}, ` +
    `${formatNumberPtBr(largestArea.area)} mil hectares. Maior produtividade: ` +
    `${bestProductivity.state}, ${formatNumberPtBr(bestProductivity.productivity)} quilogramas por hectare.`

  return (
    <ChartShell title={title} subtitle={subtitle} legend={legend}>
      <svg
        ref={chartRef}
        viewBox={`0 0 ${width} ${height}`}
        className="block h-auto w-full"
        role="img"
        aria-label={ariaLabel}
        preserveAspectRatio="xMidYMid meet"
      >
        <YAxis
          ticks={yScale.ticks}
          format={formatY}
          y={y}
          left={left}
          right={right}
          title="Produtividade (kg/ha)"
        />
        {xScale.ticks.map((tick, index) => {
          const previous = xScale.ticks[index - 1]
          const next = xScale.ticks[index + 1]
          const labelVisible =
            index === 0 ||
            index === xScale.ticks.length - 1 ||
            ((previous === undefined || x(tick) - x(previous) >= 76) &&
              (next === undefined || x(next) - x(tick) >= 76))
          return (
            <g key={tick}>
              <line
                x1={x(tick)}
                x2={x(tick)}
                y1={plotTop}
                y2={baseY}
                stroke="var(--border)"
                stroke-width="1"
                stroke-dasharray={tick === 0 ? undefined : '3 3'}
              />
              {labelVisible && (
                <text
                  x={x(tick)}
                  y={baseY + 16}
                  text-anchor={index === 0 ? 'start' : index === xScale.ticks.length - 1 ? 'end' : 'middle'}
                  font-size="11"
                  fill="var(--muted-foreground)"
                >
                  {formatX(tick)}
                </text>
              )}
            </g>
          )
        })}
        <text
          x={(left + right) / 2}
          y={baseY + 36}
          text-anchor="middle"
          font-size="11"
          fill="var(--muted-foreground)"
        >
          Área plantada (mil ha, escala logarítmica)
        </text>
        {[...points]
          .sort((a, b) => b.production - a.production)
          .map((point) => {
            const cx = x(point.area)
            const cy = y(point.productivity)
            const r = radius(point.production)
            const color = REGION_COLORS[point.region] ?? 'var(--primary)'
            return (
              <g key={point.state}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill={color}
                  fill-opacity="0.55"
                  stroke={color}
                  stroke-width="1.5"
                >
                  <title>
                    {`${point.state} (${point.region}) em ${scatterYear}: ` +
                      `${formatNumberPtBr(point.area)} mil ha, ` +
                      `${formatNumberPtBr(point.productivity)} kg/ha, ` +
                      `${formatNumberPtBr(point.production)} mil t`}
                  </title>
                </circle>
                <text
                  x={cx}
                  y={r >= 10 ? cy : cy - r - 4}
                  text-anchor="middle"
                  dominant-baseline="middle"
                  font-size="10"
                  font-weight="700"
                  fill={r >= 10 ? 'oklch(0.98 0.01 160)' : 'var(--foreground)'}
                  pointer-events="none"
                >
                  {point.state}
                </text>
              </g>
            )
          })}
      </svg>
    </ChartShell>
  )
}

/* ------------------------------------------------------------------ */
/* Modelo preditivo (real + projeção + faixa do ensemble)              */
/* ------------------------------------------------------------------ */

interface PredictionChartProps {
  data: ConabRecord[]
  selectedState?: string
  showPredictions?: boolean
  horizon?: number
}

export function PredictionChart({
  data,
  selectedState = 'MG',
  showPredictions = true,
  horizon = 4,
}: PredictionChartProps) {
  const stateInData = useMemo(() => data.some((d) => d.state === selectedState), [data, selectedState])
  const stateData = useMemo(
    () => (stateInData ? data.filter((d) => d.state === selectedState) : data),
    [data, selectedState, stateInData],
  )
  const annual = useMemo(
    () => aggregateByYear(stateData).filter((d) => d.production > 0),
    [stateData],
  )
  const predictions = useMemo(() => runPredictiveModel(stateData, horizon), [stateData, horizon])

  const [chartRef, width] = useChartWidth()
  if (!showPredictions) return null

  const title = `Modelo Preditivo: ${selectedState}`
  if (annual.length === 0) {
    return (
      <EmptyState
        title={title}
        message="Sem série histórica de produção para projetar neste recorte."
      />
    )
  }

  const lastReal = annual[annual.length - 1]
  const years = [
    ...annual.map((d) => d.year),
    ...predictions.map((p) => p.targetYear),
  ].sort((a, b) => a - b)
  const firstYear = years[0]
  const lastYear = years[years.length - 1]
  const maxValue = Math.max(
    ...annual.map((d) => d.production),
    ...predictions.map((p) => p.upperBound),
    ...predictions.flatMap((p) => p.modelPredictions?.map((m) => m.value) ?? []),
  )
  const { ticks, top, step } = niceTicks(maxValue)
  const formatTick = tickFormatter(step)

  const height = Math.max(320, Math.min(430, Math.round(width * 0.46)))
  const left = labelMargin(ticks.map(formatTick), 26)
  const right = width - 150
  const plotTop = 40
  const baseY = height - 44
  const x = (year: number) =>
    lastYear === firstYear
      ? (left + right) / 2
      : left + ((year - firstYear) / (lastYear - firstYear)) * (right - left)
  const y = (value: number) => baseY - (value / top) * (baseY - plotTop)

  const realPoints: Pt[] = annual.map((d) => ({ x: x(d.year), y: y(d.production) }))
  const projectedPoints: Pt[] = [
    { x: x(lastReal.year), y: y(lastReal.production) },
    ...predictions.map((p) => ({ x: x(p.targetYear), y: y(p.predictedValue) })),
  ]
  const bandPoints: Pt[] =
    predictions.length > 0
      ? [
          { x: x(lastReal.year), y: y(lastReal.production) },
          ...predictions.map((p) => ({ x: x(p.targetYear), y: y(p.upperBound) })),
          ...[...predictions].reverse().map((p) => ({ x: x(p.targetYear), y: y(p.lowerBound) })),
        ]
      : []

  const modelSeries = (predictions[0]?.modelPredictions ?? []).map((model) => ({
    ...model,
    style: MODEL_LINE_STYLES[model.model] ?? {
      color: 'var(--muted-foreground)',
      shortLabel: model.label,
    },
    points: predictions.flatMap((prediction) => {
      const value = prediction.modelPredictions?.find((m) => m.model === model.model)?.value
      return value === undefined
        ? []
        : [{ year: prediction.targetYear, value, x: x(prediction.targetYear), y: y(value) }]
    }),
  }))
  const showModelLegend = width >= 620
  const legend: LegendItem[] = [
    { color: 'var(--primary)', label: 'Real', detail: `até ${lastReal.year}` },
    ...(predictions.length > 0
      ? [
          { color: 'var(--accent)', label: 'Predição', dashed: true },
          { color: 'var(--accent)', label: 'Faixa do ensemble' },
          ...(showModelLegend
            ? modelSeries.map((model) => ({
                color: model.style.color,
                label: model.style.shortLabel,
                detail: formatPercentPtBr(model.weight * 100, 0),
                line: true,
                opacity: 0.55,
              }))
            : modelSeries.length > 0
              ? [{
                  color: 'var(--muted-foreground)',
                  label: 'Linhas dos modelos',
                  detail: 'pesos no método',
                  line: true,
                  opacity: 0.55,
                }]
              : []),
        ]
      : []),
  ]

  const ariaLabel =
    `Produção real de ${selectedState} em mil toneladas de ${firstYear} a ${lastReal.year}, ` +
    `último valor ${formatNumberPtBr(lastReal.production)} em ${lastReal.year}` +
    (predictions.length > 0
      ? `, com projeção até ${lastYear}: ${predictions
          .map((p) => `${p.targetYear} ${formatNumberPtBr(p.predictedValue)}`)
          .join(', ')} mil toneladas. Linhas individuais dos modelos em menor destaque: ${modelSeries
          .map((model) => {
            const lastPoint = model.points[model.points.length - 1]
            return `${model.label}, peso ${formatPercentPtBr(model.weight * 100, 0)}, ${lastPoint ? `${formatNumberPtBr(lastPoint.value)} mil toneladas em ${lastPoint.year}` : 'sem valor final'}`
          })
          .join('; ')}.`
      : ', sem projeção por série insuficiente.')

  return (
    <ChartShell
      title={title}
      subtitle={
        stateInData
          ? 'Produção anual (mil toneladas), projeção do ensemble e linhas dos modelos.'
          : `${selectedState} sem registros neste recorte; série agregada do recorte inteiro.`
      }
      legend={legend}

    >
      <div>
        <svg
          ref={chartRef}
          viewBox={`0 0 ${width} ${height}`}
          className="block h-auto w-full"
          role="img"
          aria-label={ariaLabel}
          preserveAspectRatio="xMidYMid meet"
        >
          <YAxis
            ticks={ticks}
            format={formatTick}
            y={y}
            left={left}
            right={right}
            title="Produção (mil t)"
          />
          {bandPoints.length > 2 && (
            <polygon
              points={bandPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
              fill="var(--accent)"
              fill-opacity="0.16"
              stroke="none"
            >
              <title>Faixa entre os limites inferior e superior do ensemble</title>
            </polygon>
          )}
          {modelSeries.map((model) => (
            <g key={model.model} opacity={Math.min(0.62, 0.36 + model.weight * 0.4)}>
              <path
                d={linePath(model.points)}
                fill="none"
                stroke={model.style.color}
                stroke-width="1.25"
                stroke-linejoin="round"
                stroke-linecap="round"
              >
                <title>
                  {`${model.label}, peso ${formatPercentPtBr(model.weight * 100, 0)} no ensemble`}
                </title>
              </path>
              {model.points.map((point) => (
                <circle
                  key={point.year}
                  cx={point.x}
                  cy={point.y}
                  r="1.8"
                  fill={model.style.color}
                >
                  <title>
                    {`${model.label} em ${point.year}: ${formatNumberPtBr(point.value)} mil t, peso ${formatPercentPtBr(model.weight * 100, 0)}`}
                  </title>
                </circle>
              ))}
            </g>
          ))}
          <path
            d={linePath(realPoints)}
            fill="none"
            stroke="var(--primary)"
            stroke-width="3"
            stroke-linejoin="round"
            stroke-linecap="round"
          />
          {predictions.length > 0 && (
            <path
              d={linePath(projectedPoints)}
              fill="none"
              stroke="var(--accent)"
              stroke-width="2.5"
              stroke-dasharray="6 5"
              stroke-linejoin="round"
              stroke-linecap="round"
            />
          )}
          {annual.map((d) => (
            <circle
              key={d.year}
              cx={x(d.year)}
              cy={y(d.production)}
              r="3.5"
              fill="var(--card)"
              stroke="var(--primary)"
              stroke-width="2"
            >
              <title>{`Real em ${d.year}: ${formatNumberPtBr(d.production)} mil t`}</title>
            </circle>
          ))}
          <text
            x={x(lastReal.year) - (predictions.length > 0 ? 8 : 0)}
            y={y(lastReal.production) - 10}
            text-anchor={predictions.length > 0 ? 'end' : 'middle'}
            font-size="11"
            font-weight="700"
            fill="var(--foreground)"
          >
            {formatNumberPtBr(lastReal.production)}
          </text>
          {predictions.map((prediction, index) => {
            const previousValue =
              index === 0 ? lastReal.production : predictions[index - 1].predictedValue
            const variation =
              previousValue > 0
                ? ((prediction.predictedValue - previousValue) / previousValue) * 100
                : 0
            const showLabel = index === 0 || index === predictions.length - 1
            const anchor = index === predictions.length - 1 && predictions.length > 1 ? 'end' : 'start'
            return (
              <g key={prediction.targetYear}>
                <circle
                  cx={x(prediction.targetYear)}
                  cy={y(prediction.predictedValue)}
                  r="4"
                  fill="var(--accent)"
                  stroke="var(--card)"
                  stroke-width="1.5"
                >
                  <title>
                    {`Predição para ${prediction.targetYear}: ${formatNumberPtBr(prediction.predictedValue)} mil t ` +
                      `(faixa ${formatNumberPtBr(prediction.lowerBound)} a ${formatNumberPtBr(prediction.upperBound)} mil t, ` +
                      `${variationText(variation)} contra o ano anterior)`}
                  </title>
                </circle>
                {showLabel && (
                  <text
                    x={x(prediction.targetYear) + (anchor === 'end' ? 6 : 8)}
                    y={y(prediction.predictedValue) - (index === 0 ? 16 : 48)}
                    text-anchor={anchor}
                    font-size="11"
                    fill="var(--foreground)"
                  >
                    <tspan font-weight="700">{formatNumberPtBr(prediction.predictedValue)}</tspan>
                    <tspan dx="5" font-weight="700" fill={toneColor(variation)}>
                      {variationText(variation)}
                    </tspan>
                  </text>
                )}
              </g>
            )
          })}
          <XYearAxis years={pickYearTicks(years)} x={x} baseY={baseY} />
        </svg>
      </div>
    </ChartShell>
  )
}
