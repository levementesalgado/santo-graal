import type { ConabRecord, ValidationReport } from '@/types'

export function validateDataIntegrity(data: ConabRecord[]): ValidationReport {
  const errors: string[] = []
  data.forEach((entry, index) => {
    if (entry.production < 0) {
      errors.push(`[${index}] Produção negativa: ${entry.state} ${entry.year} ${entry.crop}`)
    }
    if (entry.area < 0) {
      errors.push(`[${index}] Área negativa: ${entry.state} ${entry.year} ${entry.crop}`)
    }
    if (entry.year > 2100 || entry.year < 1900) {
      errors.push(`[${index}] Ano fora do intervalo: ${entry.year}`)
    }
    if (entry.productivity > 50000) {
      errors.push(
        `[${index}] Produtividade anômala: ${entry.productivity} kg/ha em ${entry.state} ${entry.crop}`,
      )
    }
  })
  return { isValid: errors.length === 0, errors }
}
