import type { ConabRecord, Prediction, EfficiencyEntry, SeasonalTrend } from '@/types'
import { forecastSeries, type ForecastDiagnostics } from './ml'
import { formatNumberPtBr, formatPercentPtBr } from './format'

export interface AggregateRecord extends ConabRecord {
  recordCount: number
  cropCount: number
}

/**
 * Formas derivadas, como caroço de algodão, ficam fora de totais gerais
 * quando a forma canônica do mesmo grupo também está no recorte. Se a pessoa
 * selecionar só a forma derivada, ela continua analisável isoladamente.
 */
export function recordsForTotals(data: ConabRecord[]): ConabRecord[] {
  const canonicalGroups = new Set(
    data
      .filter(record => record.includeInTotals !== false && record.aggregationGroup)
      .map(record => record.aggregationGroup),
  )
  return data.filter(record =>
    record.includeInTotals !== false ||
    !record.aggregationGroup ||
    !canonicalGroups.has(record.aggregationGroup),
  )
}

export function weightedProductivity(data: ConabRecord[]): number {
  const withArea = data.filter(d => d.area > 0)
  const area = withArea.reduce((sum, d) => sum + d.area, 0)
  if (area <= 0) return 0
  // production: mil toneladas; area: mil hectares. Ratio x 1000 = kg/ha.
  return (withArea.reduce((sum, d) => sum + d.production, 0) / area) * 1000
}

function aggregateGroup(
  data: ConabRecord[],
  identity: Partial<ConabRecord>,
): AggregateRecord {
  const crops = new Set(data.map(d => d.crop))
  return {
    id: identity.id ?? data.map(d => d.id).join('+'),
    year: identity.year ?? data[0]?.year ?? 0,
    season: identity.season ?? String(identity.year ?? data[0]?.year ?? ''),
    state: identity.state ?? 'BR',
    region: identity.region ?? 'BRASIL',
    crop: identity.crop ?? (crops.size === 1 ? [...crops][0] : `${crops.size} culturas`),
    production: data.reduce((sum, d) => sum + d.production, 0),
    productivity: weightedProductivity(data),
    area: data.reduce((sum, d) => sum + d.area, 0),
    timestamp: data[0]?.timestamp ?? '',
    sourceId: identity.sourceId,
    productId: identity.productId ?? (new Set(data.map(d => d.productId)).size === 1 ? data[0]?.productId : undefined),
    category: identity.category ?? (new Set(data.map(d => d.category)).size === 1 ? data[0]?.category : undefined),
    aggregationGroup: identity.aggregationGroup,
    includeInTotals: identity.includeInTotals,
    recordCount: data.length,
    cropCount: crops.size,
  }
}

export function aggregateByYear(data: ConabRecord[]): AggregateRecord[] {
  const groups = new Map<number, ConabRecord[]>()
  recordsForTotals(data).forEach(record => groups.set(record.year, [...(groups.get(record.year) ?? []), record]))
  return [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .map(([year, records]) => aggregateGroup(records, { id: `ano-${year}`, year }))
}

export function aggregateByStateYear(data: ConabRecord[]): AggregateRecord[] {
  const groups = new Map<string, ConabRecord[]>()
  recordsForTotals(data).forEach(record => {
    const key = `${record.year}|${record.state}`
    groups.set(key, [...(groups.get(key) ?? []), record])
  })
  return [...groups.values()]
    .map(records => aggregateGroup(records, {
      id: `uf-${records[0].state}-${records[0].year}`,
      year: records[0].year,
      state: records[0].state,
      region: records[0].region,
    }))
    .sort((a, b) => a.year - b.year || a.state.localeCompare(b.state))
}

export function seriesFor(data: ConabRecord[], state?: string, crop?: string): AggregateRecord[] {
  return aggregateByYear(data.filter(record =>
    (!state || record.state === state) && (!crop || record.crop === crop),
  )).map(record => ({
    ...record,
    state: state ?? record.state,
    crop: crop ?? record.crop,
  }))
}

/**
 * Latest year with broad coverage. The snapshot can contain a partial next
 * season (for example only wheat in 2027); using it as the national reference
 * would silently compare a fragment with complete years.
 */
export function referenceYear(data: ConabRecord[]): number {
  const totals = recordsForTotals(data)
  if (totals.length === 0) return 0
  const byYear = new Map<number, ConabRecord[]>()
  totals.forEach(record => byYear.set(record.year, [...(byYear.get(record.year) ?? []), record]))
  const broadYears = [...byYear.entries()]
    .filter(([, records]) => records.length >= 50 && new Set(records.map(r => r.crop)).size >= 5)
    .map(([year]) => year)
  return broadYears.length > 0 ? Math.max(...broadYears) : Math.max(...byYear.keys())
}

export function summarizeRecords(input: ConabRecord[]) {
  const data = recordsForTotals(input)
  const stateTotals = new Map<string, number>()
  data.forEach(record => stateTotals.set(record.state, (stateTotals.get(record.state) ?? 0) + record.production))
  const leader = [...stateTotals.entries()].sort((a, b) => b[1] - a[1])[0]
  return {
    production: data.reduce((sum, d) => sum + d.production, 0),
    area: data.reduce((sum, d) => sum + d.area, 0),
    productivity: weightedProductivity(data),
    leaderState: leader?.[0] ?? 'N/A',
    leaderProduction: leader?.[1] ?? 0,
    recordCount: data.length,
    cropCount: new Set(data.map(d => d.crop)).size,
    stateCount: new Set(data.map(d => d.state)).size,
  }
}

/**
 * Previsão sobre a série anual agregada do recorte. Só o trecho final de
 * anos consecutivos entra: ano faltante ou produção zero não é pulado em
 * silêncio, porque isso fingiria uma série anual regular que não existe.
 * Série curta ou com zero volta vazia e diagnostics.reason explica.
 */
export const runPredictiveModelDetailed = (
  data: ConabRecord[],
  horizon: number = 3,
): { predictions: Prediction[]; diagnostics: ForecastDiagnostics } => {
  const annual = aggregateByYear(data)
  let start = annual.length - 1
  while (start > 0 && annual[start - 1].year === annual[start].year - 1) start -= 1
  const consecutive = annual.slice(start)
  const lastYear = consecutive[consecutive.length - 1]?.year ?? 0
  const { predictions, diagnostics } = forecastSeries(
    consecutive.map(d => d.production),
    horizon,
    lastYear,
  )
  const backtest = diagnostics.backtest
  return {
    diagnostics,
    predictions: predictions.map(pred => ({
      targetYear: pred.targetYear,
      predictedValue: pred.predictedValue,
      modelPredictions: pred.modelPredictions,
      lowerBound: pred.lowerBound,
      upperBound: pred.upperBound,
      growthRate: pred.growthRate,
      // Alias de compatibilidade: cobertura medida do intervalo, não
      // índice de ajuste. Ver Prediction.confidenceScore.
      confidenceScore: backtest?.intervalCoverage ?? 0,
      equations: pred.models,
      horizon: pred.horizon,
      modelLabel: diagnostics.chosenModel?.label,
      modelWeights: diagnostics.models.map(m => ({
        model: m.model,
        label: m.label,
        weight: m.weight,
        wape: m.wape,
      })),
      backtestMae: backtest?.mae,
      backtestWape: backtest?.wape,
      baselineWape: backtest?.baselineWape,
      skillVsNaive: backtest?.skillVsNaive,
      nominalCoverage: backtest?.nominalCoverage,
      intervalCoverage: backtest?.intervalCoverage ?? null,
      backtestOrigins: backtest?.origins,
    })),
  }
}

export const runPredictiveModel = (data: ConabRecord[], horizon: number = 3): Prediction[] =>
  runPredictiveModelDetailed(data, horizon).predictions

export const calculateEfficiencyMatrix = (
  data: ConabRecord[],
  year: number = referenceYear(data),
  crop?: string,
): EfficiencyEntry[] => {
  const selected = recordsForTotals(data.filter(d => d.year === year && (!crop || d.crop === crop)))
  const byState = aggregateByStateYear(selected)
  const nationalProductivity = weightedProductivity(selected)
  const previousByState = new Map(
    aggregateByStateYear(data.filter(d => d.year === year - 1 && (!crop || d.crop === crop)))
      .map(entry => [entry.state, entry]),
  )

  return byState
    .map(entry => {
      const history = seriesFor(data, entry.state, crop)
      const previous = previousByState.get(entry.state)
      return {
        state: entry.state,
        region: entry.region,
        year,
        crop: crop ?? 'Todas as culturas',
        avgProductivity: entry.productivity,
        totalProduction: entry.production,
        totalArea: entry.area,
        recordCount: entry.recordCount,
        cropCount: entry.cropCount,
        efficiencyIndex: nationalProductivity > 0 ? entry.productivity / nationalProductivity : 0,
        productivityChange: previous && previous.productivity > 0
          ? ((entry.productivity - previous.productivity) / previous.productivity) * 100
          : null,
        rank: 0,
        anomaliesDetected: detectAnomalies(history).length,
      }
    })
    .sort((a, b) => b.avgProductivity - a.avgProductivity)
    .map((item, index) => ({ ...item, rank: index + 1 }))
}

export const generateRegionalRecommendations = (
  state: string,
  data: ConabRecord[],
  crop?: string,
  year: number = referenceYear(data),
): string[] => {
  const entry = calculateEfficiencyMatrix(data, year, crop).find(item => item.state === state)
  if (!entry) return [`Sem registros de ${crop ?? 'culturas'} para ${state} em ${year}.`]
  const scope = crop ?? 'o conjunto de culturas do snapshot'
  const recommendations = [
    `${state} ocupa a posição ${entry.rank} em produtividade ponderada de ${scope} em ${year}, com índice ${formatNumberPtBr(entry.efficiencyIndex, 2)}x frente à média nacional ponderada.`,
  ]
  if (entry.productivityChange !== null) {
    recommendations.push(
      `A produtividade ponderada variou ${formatPercentPtBr(entry.productivityChange, 1, { signed: true })} em relação a ${year - 1}, no mesmo recorte.`,
    )
  }
  if (entry.anomaliesDetected > 0) {
    recommendations.push(
      `A série anual tem ${entry.anomaliesDetected} ponto(s) fora do intervalo interquartil dos resíduos da tendência. Confira safra, cobertura e revisão da fonte antes de interpretar como quebra estrutural.`,
    )
  } else {
    recommendations.push('Nenhum ponto da série anual ficou fora do intervalo interquartil dos resíduos da tendência.')
  }
  if (!crop) {
    recommendations.push('Como o recorte mistura culturas, a produtividade ponderada também reflete a composição da pauta de cada UF. Para comparar eficiência agronômica, selecione uma cultura.')
  }
  return recommendations
}

export const analyzeSeasonalTrends = (data: ConabRecord[]): SeasonalTrend => {
  const annual = aggregateByYear(data).filter(d => d.production > 0)
  const changes: number[] = []
  for (let i = 1; i < annual.length; i += 1) {
    if (annual[i].year === annual[i - 1].year + 1 && annual[i - 1].production > 0) {
      changes.push(((annual[i].production - annual[i - 1].production) / annual[i - 1].production) * 100)
    }
  }
  const volatility = changes.length > 0
    ? Math.sqrt(changes.reduce((sum, change) => sum + change * change, 0) / changes.length)
    : 0
  const first = annual[0]
  const last = annual[annual.length - 1]
  const span = first && last ? last.year - first.year : 0
  const cagr = first && last && span > 0 && first.production > 0
    ? (Math.pow(last.production / first.production, 1 / span) - 1) * 100
    : 0
  const signChanges = changes.slice(1).filter((change, i) => Math.sign(change) !== Math.sign(changes[i])).length
  return {
    volatility,
    cagr,
    observations: annual.length,
    changes: changes.length,
    trendDirection: cagr > 0.5 ? 'Crescente' : cagr < -0.5 ? 'Decrescente' : 'Estável',
    isCyclic: changes.length >= 6 && signChanges / Math.max(changes.length - 1, 1) >= 0.6,
  }
}

export const detectAnomalies = (data: ConabRecord[]): AggregateRecord[] => {
  const annual = aggregateByYear(data).filter(d => d.production > 0)
  if (annual.length < 8) return []
  const x = annual.map(d => d.year)
  const y = annual.map(d => d.production)
  const meanX = x.reduce((a, b) => a + b, 0) / x.length
  const meanY = y.reduce((a, b) => a + b, 0) / y.length
  const denominator = x.reduce((sum, value) => sum + (value - meanX) ** 2, 0)
  const slope = denominator > 0
    ? x.reduce((sum, value, i) => sum + (value - meanX) * (y[i] - meanY), 0) / denominator
    : 0
  const intercept = meanY - slope * meanX
  const residuals = annual.map(d => d.production - (slope * d.year + intercept))
  const sorted = [...residuals].sort((a, b) => a - b)
  const quantile = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))]
  const q1 = quantile(0.25)
  const q3 = quantile(0.75)
  const iqr = q3 - q1
  if (iqr <= 0) return []
  return annual.filter((_, i) => residuals[i] < q1 - 1.5 * iqr || residuals[i] > q3 + 1.5 * iqr)
}
