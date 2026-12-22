import { describe, expect, it } from 'vitest'
import {
  formatNumberPtBr,
  formatPercentPtBr,
  variationArrow,
  variationTone,
} from './format'

describe('formatação pt-BR', () => {
  it('usa ponto de milhar e vírgula decimal', () => {
    expect(formatNumberPtBr(1234567.891, 2)).toBe('1.234.567,89')
    expect(formatPercentPtBr(-14.97, 2)).toBe('-14,97%')
    expect(formatPercentPtBr(2.5, 1, { signed: true })).toBe('+2,5%')
  })

  it('não exibe zero negativo', () => {
    expect(formatPercentPtBr(-0.01, 1)).toBe('0,0%')
    expect(formatPercentPtBr(-0.01, 1, { signed: true })).toBe('0,0%')
  })
})

describe('sinal da variação', () => {
  it('trata valor que arredonda para zero como neutro', () => {
    expect(variationTone(-0.04, 1)).toBe('stable')
    expect(variationArrow(-0.04, 1)).toBe('→')
  })

  it('acompanha alta e queda visíveis', () => {
    expect(variationTone(0.06, 1)).toBe('up')
    expect(variationArrow(0.06, 1)).toBe('↑')
    expect(variationTone(-0.06, 1)).toBe('down')
    expect(variationArrow(-0.06, 1)).toBe('↓')
  })
})
