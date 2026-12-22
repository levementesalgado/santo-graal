export type VariationTone = 'up' | 'down' | 'stable'

const roundedValue = (value: number, fractionDigits: number) => {
  const factor = 10 ** fractionDigits
  const rounded = Math.round((value + Number.EPSILON) * factor) / factor
  return Object.is(rounded, -0) ? 0 : rounded
}

export function formatNumberPtBr(value: number, fractionDigits = 0): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(roundedValue(value, fractionDigits))
}

export function formatPercentPtBr(
  value: number,
  fractionDigits = 1,
  options: { signed?: boolean } = {},
): string {
  const rounded = roundedValue(value, fractionDigits)
  const sign = options.signed && rounded > 0 ? '+' : ''
  return `${sign}${formatNumberPtBr(rounded, fractionDigits)}%`
}

export function variationTone(value: number, fractionDigits = 1): VariationTone {
  const rounded = roundedValue(value, fractionDigits)
  if (rounded > 0) return 'up'
  if (rounded < 0) return 'down'
  return 'stable'
}

export function variationArrow(value: number, fractionDigits = 1): string {
  const tone = variationTone(value, fractionDigits)
  if (tone === 'up') return '↑'
  if (tone === 'down') return '↓'
  return '→'
}
