import type { ConabRecord, ValidationReport } from '@/types'

export function validateDataIntegrity(data: ConabRecord[]): ValidationReport {
  const errors: string[] = []
  const invalid = new Set<string>()
  let recordsWithMissingArea = 0
  let recordsWithMissingProductivity = 0

  data.forEach(entry => {
    const label = `${entry.state} ${entry.year} ${entry.crop}`
    if (!Number.isFinite(entry.production) || entry.production < 0) {
      errors.push(`Produção inválida: ${label}`)
      invalid.add(entry.id)
    }
    if (!Number.isFinite(entry.area) || entry.area < 0) {
      errors.push(`Área inválida: ${label}`)
      invalid.add(entry.id)
    }
    if (!Number.isFinite(entry.productivity) || entry.productivity < 0 || entry.productivity > 50000) {
      errors.push(`Produtividade inválida: ${entry.productivity} kg/ha em ${label}`)
      invalid.add(entry.id)
    }
    if (entry.year > 2100 || entry.year < 1900) {
      errors.push(`Ano fora do intervalo: ${entry.year} em ${label}`)
      invalid.add(entry.id)
    }
    if (entry.area === 0) recordsWithMissingArea += 1
    if (entry.productivity === 0) recordsWithMissingProductivity += 1
  })

  const warnings: string[] = []
  if (recordsWithMissingArea > 0) {
    warnings.push(`${recordsWithMissingArea} registro(s) sem área informada; eles ficam fora da produtividade ponderada.`)
  }
  if (recordsWithMissingProductivity > 0) {
    warnings.push(`${recordsWithMissingProductivity} registro(s) sem produtividade informada na fonte.`)
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    checkedRecords: data.length,
    invalidRecords: invalid.size,
    recordsWithMissingArea,
    recordsWithMissingProductivity,
  }
}
