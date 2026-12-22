import { describe, expect, it } from 'vitest'
import {
  ensemblePredict,
  forecastSeries,
  rollingOriginBacktest,
  MIN_FORECAST_OBSERVATIONS,
  NOMINAL_INTERVAL_COVERAGE,
} from './ml'

const trending = Array.from({ length: 40 }, (_, i) =>
  100 * 1.05 ** i + Math.sin(i * 1.7) * 3,
)

/** Gerador determinístico para a série sintética de cobertura. */
const syntheticSeries = (n: number) => {
  let seed = 42
  const random = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed / 2147483648
  }
  const series: number[] = []
  let logLevel = Math.log(1000)
  for (let i = 0; i < n; i += 1) {
    logLevel += 0.02 + (random() - 0.5) * 0.3
    series.push(Math.exp(logLevel))
  }
  return series
}

describe('forecastSeries', () => {
  it('handles long historical series', () => {
    const series = Array.from({ length: 80 }, (_, i) => 100 + i * 2 + (i % 2 ? 8 : -8))
    const predictions = ensemblePredict(series, 3, 2026)
    expect(predictions).toHaveLength(3)
    expect(predictions[0].targetYear).toBe(2027)
    expect(Number.isFinite(predictions[0].predictedValue)).toBe(true)
    expect(predictions[0]).not.toHaveProperty('confidenceScore')
  })

  it('retorna insuficiência explícita para série curta', () => {
    const short = Array.from({ length: MIN_FORECAST_OBSERVATIONS - 1 }, (_, i) => 100 + i)
    const { predictions, diagnostics } = forecastSeries(short, 3, 2026)
    expect(predictions).toEqual([])
    expect(diagnostics.status).toBe('insufficient-data')
    expect(diagnostics.reason).toContain('Série curta')
    expect(ensemblePredict([1, 2], 3, 2026)).toEqual([])
  })

  it('retorna insuficiência explícita para série com zero ou negativo', () => {
    const withZero = [...trending.slice(0, 11), 0]
    const zeroResult = forecastSeries(withZero, 3, 2026)
    expect(zeroResult.predictions).toEqual([])
    expect(zeroResult.diagnostics.status).toBe('insufficient-data')
    expect(zeroResult.diagnostics.reason).toContain('zero')

    const withNegative = [...trending.slice(0, 11), -5]
    expect(forecastSeries(withNegative, 3, 2026).predictions).toEqual([])
    const withNaN = [...trending.slice(0, 11), Number.NaN]
    expect(forecastSeries(withNaN, 3, 2026).predictions).toEqual([])
  })

  it('não explode em série com salto isolado no último ano', () => {
    const jumped = [...Array.from({ length: 15 }, () => 100), 1000]
    const { predictions } = forecastSeries(jumped, 3, 2026)
    expect(predictions).toHaveLength(3)
    predictions.forEach(pred => {
      expect(Number.isFinite(pred.predictedValue)).toBe(true)
      expect(pred.predictedValue).toBeGreaterThan(0)
      expect(pred.predictedValue).toBeLessThanOrEqual(1600)
      expect(pred.lowerBound).toBeGreaterThanOrEqual(0)
      expect(pred.lowerBound).toBeLessThanOrEqual(pred.predictedValue)
      expect(pred.upperBound).toBeGreaterThanOrEqual(pred.predictedValue)
    })
  })

  it('limita a extrapolação de série exponencial íngreme', () => {
    const steep = Array.from({ length: 20 }, (_, i) => 100 * 1.5 ** i)
    const last = steep[steep.length - 1]
    const { predictions } = forecastSeries(steep, 3, 2026)
    expect(predictions[0].predictedValue).toBeLessThanOrEqual(last * 1.35)
    expect(predictions[2].predictedValue).toBeLessThanOrEqual(last * 1.9)
  })

  it('reporta comparação com o baseline naive e pesos que somam 1', () => {
    const { predictions, diagnostics } = forecastSeries(trending, 3, 2026)
    expect(diagnostics.status).toBe('ok')
    expect(diagnostics.backtest).not.toBeNull()
    const backtest = diagnostics.backtest!
    expect(backtest.origins).toBeGreaterThan(10)
    expect(backtest.baselineWape).toBeGreaterThan(0)
    expect(backtest.wape).toBeLessThan(backtest.baselineWape)
    expect(backtest.skillVsNaive).toBeGreaterThan(0)
    expect(backtest.nominalCoverage).toBe(NOMINAL_INTERVAL_COVERAGE)
    const weightSum = diagnostics.models.reduce((s, m) => s + m.weight, 0)
    expect(weightSum).toBeCloseTo(1, 6)
    diagnostics.models.forEach(m => {
      expect(m.weight).toBeLessThanOrEqual(0.6 + 1e-9)
      expect(m.evaluations).toBeGreaterThan(0)
    })
    expect(diagnostics.chosenModel?.model).toBe(diagnostics.models[0].model)
    expect(predictions[0].diagnostics).toBe(diagnostics)
    expect(predictions[0].models.join(' ')).toContain('naive')
    predictions.forEach(prediction => {
      expect(prediction.modelPredictions.map(m => m.model)).toEqual([
        'naive',
        'mean3',
        'drift',
        'holt',
        'log-linear',
      ])
      expect(prediction.modelPredictions.reduce((s, m) => s + m.weight, 0)).toBeCloseTo(1, 6)
      expect(
        prediction.modelPredictions.reduce((s, m) => s + m.weight * m.value, 0),
      ).toBeCloseTo(prediction.predictedValue, 6)
      expect(prediction.modelPredictions[0].value).toBe(trending[trending.length - 1])
    })
  })

  it('intervalo cobre aproximadamente o nominal em série sintética', () => {
    const { diagnostics } = forecastSeries(syntheticSeries(140), 3, 2026)
    const backtest = diagnostics.backtest!
    expect(backtest.intervalCoverage).not.toBeNull()
    // Backtest limitado às 20 origens recentes: ~36 checagens no total.
    expect(backtest.intervalCoverageChecks).toBeGreaterThanOrEqual(30)
    expect(backtest.intervalCoverage!).toBeGreaterThan(0.65)
    expect(backtest.intervalCoverage!).toBeLessThan(0.95)
  })

  it('intervalo contém a previsão e alarga com o horizonte', () => {
    const { predictions } = forecastSeries(syntheticSeries(60), 4, 2026)
    expect(predictions).toHaveLength(4)
    predictions.forEach(pred => {
      expect(pred.lowerBound).toBeLessThanOrEqual(pred.predictedValue)
      expect(pred.upperBound).toBeGreaterThanOrEqual(pred.predictedValue)
    })
    const relativeWidth = (p: (typeof predictions)[number]) =>
      (p.upperBound - p.lowerBound) / p.predictedValue
    expect(relativeWidth(predictions[3])).toBeGreaterThanOrEqual(
      relativeWidth(predictions[0]) * 0.9,
    )
  })
})

describe('rollingOriginBacktest', () => {
  it('não vaza futuro: mudar o futuro não muda previsões de origens passadas', () => {
    const base = syntheticSeries(30)
    const altered = base.map((v, i) => (i >= 20 ? v * 5 : v))
    const entriesBase = rollingOriginBacktest(base, 3)
    const entriesAltered = rollingOriginBacktest(altered, 3)

    const pastBase = entriesBase.filter(e => e.trainSize <= 20)
    const pastAltered = entriesAltered.filter(e => e.trainSize <= 20)
    expect(pastBase.length).toBeGreaterThan(0)
    pastBase.forEach((entry, i) => {
      expect(pastAltered[i].predictions).toEqual(entry.predictions)
      expect(pastAltered[i].ensemblePrediction).toEqual(entry.ensemblePrediction)
      expect(pastAltered[i].ensembleWeights).toEqual(entry.ensembleWeights)
    })
  })

  it('cada origem treina só com o passado e prevê t+1..t+3', () => {
    const series = syntheticSeries(25)
    const entries = rollingOriginBacktest(series, 3)
    expect(entries.length).toBeGreaterThan(0)
    entries.forEach(entry => {
      expect(entry.horizon).toBeGreaterThanOrEqual(1)
      expect(entry.horizon).toBeLessThanOrEqual(3)
      expect(entry.actual).toBe(series[entry.trainSize + entry.horizon - 1])
      // Naive da origem é o último valor do treino, nunca um valor futuro.
      expect(entry.predictions.naive).toBe(series[entry.trainSize - 1])
    })
    const origins = new Set(entries.map(e => e.trainSize))
    expect(Math.min(...origins)).toBe(5)
    expect(Math.max(...origins)).toBe(series.length - 1)
  })
})
