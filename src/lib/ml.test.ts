import { describe, expect, it } from 'vitest'
import { ensemblePredict } from './ml'

describe('ensemblePredict', () => {
  it('handles long historical series', () => {
    const series = Array.from({ length: 80 }, (_, i) => 100 + i * 2 + (i % 2 ? 8 : -8))
    const predictions = ensemblePredict(series, 3, 2026)
    expect(predictions).toHaveLength(3)
    expect(predictions[0].targetYear).toBe(2027)
    expect(Number.isFinite(predictions[0].predictedValue)).toBe(true)
  })

  it('returns no prediction for short series', () => {
    expect(ensemblePredict([1, 2], 3, 2026)).toEqual([])
  })
})
