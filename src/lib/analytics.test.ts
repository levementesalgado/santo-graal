import { describe, expect, it } from 'vitest'
import type { ConabRecord } from '@/types'
import {
  aggregateByStateYear,
  aggregateByYear,
  analyzeSeasonalTrends,
  calculateEfficiencyMatrix,
  referenceYear,
  runPredictiveModel,
  weightedProductivity,
} from './analytics'

const record = (partial: Partial<ConabRecord>): ConabRecord => ({
  id: Math.random().toString(36),
  year: 2026,
  state: 'MG',
  region: 'SUDESTE',
  crop: 'Milho',
  production: 100,
  productivity: 1000,
  area: 100,
  timestamp: '2026-12-21T00:00:00Z',
  ...partial,
})

describe('agregações CONAB', () => {
  it('soma culturas do mesmo ano e pondera produtividade pela área', () => {
    const data = [
      record({ crop: 'Milho', production: 600, area: 100, productivity: 6000 }),
      record({ crop: 'Feijão', production: 100, area: 100, productivity: 1000 }),
    ]
    expect(aggregateByYear(data)).toHaveLength(1)
    expect(aggregateByYear(data)[0].production).toBe(700)
    expect(weightedProductivity(data)).toBe(3500)
  })

  it('não duplica UF quando há várias culturas no ano', () => {
    const data = [
      record({ state: 'MG', crop: 'Milho', production: 600, area: 100 }),
      record({ state: 'MG', crop: 'Feijão', production: 100, area: 100 }),
      record({ state: 'SP', crop: 'Milho', production: 300, area: 100 }),
    ]
    const matrix = calculateEfficiencyMatrix(data, 2026)
    expect(matrix).toHaveLength(2)
    expect(matrix[0].state).toBe('MG')
    expect(matrix[0].avgProductivity).toBe(3500)
    expect(aggregateByStateYear(data)).toHaveLength(2)
  })

  it('não soma formas derivadas do algodão junto da pluma, mas permite recorte isolado', () => {
    const data = [
      record({ crop: 'Algodão em pluma', production: 18, area: 10, aggregationGroup: 'algodao', includeInTotals: true }),
      record({ crop: 'Caroço de algodão', production: 12, area: 10, aggregationGroup: 'algodao', includeInTotals: false }),
      record({ crop: 'Algodão em caroço', production: 30, area: 10, aggregationGroup: 'algodao', includeInTotals: false }),
    ]
    expect(aggregateByYear(data)[0].production).toBe(18)
    expect(aggregateByYear(data.filter(d => d.crop === 'Caroço de algodão'))[0].production).toBe(12)
  })

  it('ignora ano parcial como referência nacional', () => {
    const broad = Array.from({ length: 60 }, (_, i) => record({
      id: `broad-${i}`,
      year: 2026,
      crop: ['Milho', 'Feijão', 'Arroz', 'Soja', 'Trigo'][i % 5],
      state: ['MG', 'SP', 'GO', 'MT', 'PR'][i % 5],
    }))
    const partial = Array.from({ length: 9 }, (_, i) => record({
      id: `partial-${i}`,
      year: 2027,
      crop: 'Trigo',
    }))
    expect(referenceYear([...broad, ...partial])).toBe(2026)
  })

  it('calcula volatilidade sobre série anual agregada, não registros misturados', () => {
    const data = [100, 110, 99].flatMap((production, index) => [
      record({ year: 2024 + index, crop: 'Milho', production: production / 2 }),
      record({ year: 2024 + index, crop: 'Feijão', production: production / 2 }),
    ])
    const trend = analyzeSeasonalTrends(data)
    expect(trend.observations).toBe(3)
    expect(trend.changes).toBe(2)
    expect(trend.volatility).toBeCloseTo(10, 5)
  })

  it('rotula previsão a partir do último ano da série selecionada', () => {
    const data = Array.from({ length: 10 }, (_, i) => record({
      year: 2017 + i,
      production: 100 + i * 5,
    }))
    const predictions = runPredictiveModel(data, 3)
    expect(predictions.map(p => p.targetYear)).toEqual([2027, 2028, 2029])
    // Sem índice de ajuste inventado: métricas reais do backtest, e
    // cobertura null enquanto a série é curta demais para medi-la.
    expect(predictions[0].backtestWape).toBeGreaterThanOrEqual(0)
    expect(predictions[0].baselineWape).toBeGreaterThan(0)
    expect(predictions[0].intervalCoverage).toBeNull()
    expect(predictions[0].confidenceScore).toBe(0)
    expect(predictions[0].modelPredictions).toHaveLength(5)
    expect(
      predictions[0].modelPredictions!.reduce((s, m) => s + m.weight * m.value, 0),
    ).toBeCloseTo(predictions[0].predictedValue, 6)
  })
})
