import type { ConabRecord, ValidationReport } from '@/types'
import { ensemblePredict } from './ml'
import { CROPS, parseConabCrop, parseConabTxt } from './conabParser'

async function fetchWithProxy(url: string): Promise<string> {
  const encoded = encodeURIComponent(url)
  const proxies = [
    `https://corsproxy.io/?${encoded}`,
    `https://api.allorigins.win/raw?url=${encoded}`,
    `https://cors-anywhere.herokuapp.com/${url}`,
  ]

  let lastError = new Error("Todos os proxies falharam.")

  for (const proxyUrl of proxies) {
    try {
      const response = await fetch(proxyUrl, { signal: AbortSignal.timeout(10000) })
      if (!response.ok) {
        lastError = new Error(`HTTP ${response.status} em ${proxyUrl}`)
        continue
      }
      const text = await response.text()
      if (text.length < 50) {
        lastError = new Error("Resposta vazia ou muito curta")
        continue
      }
      return text
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err))
    }
  }

  throw lastError
}

export const scrapeConabData = async (): Promise<ConabRecord[]> => {
  const allRecords: ConabRecord[] = []
  const errors: string[] = []

  const results = await Promise.allSettled(
    CROPS.map(async (crop) => {
      const raw = await fetchWithProxy(crop.url)
      const parsed = parseConabCrop(raw, crop)
      return { crop: crop.name, records: parsed }
    })
  )

  for (const result of results) {
    if (result.status === 'fulfilled') {
      allRecords.push(...result.value.records)
    } else {
      errors.push(result.reason?.message || 'Erro desconhecido')
    }
  }

  if (allRecords.length === 0 && errors.length > 0) {
    throw new Error(`Falha ao buscar dados: ${errors[0]}`)
  }

  return allRecords
}

export const syncAllCrops = async (): Promise<{
  success: boolean
  count: number
  message: string
  data?: ConabRecord[]
}> => {
  try {
    const parsed = await scrapeConabData()
    const validation = validateDataIntegrity(parsed)
    if (!validation.isValid) {
      return { success: false, count: 0, message: `Validação falhou: ${validation.errors[0]}` }
    }
    return {
      success: true,
      count: parsed.length,
      message: `${parsed.length} registros de ${CROPS.length} culturas obtidos da CONAB (${new Date().toLocaleDateString("pt-BR")}).`,
      data: parsed,
    }
  } catch (error) {
    return { success: false, count: 0, message: error instanceof Error ? error.message : "Erro desconhecido." }
  }
}

export const validateDataIntegrity = (data: ConabRecord[]): ValidationReport => {
  const errors: string[] = []
  data.forEach((entry, idx) => {
    if (entry.production < 0) errors.push(`[${idx}] Produção negativa: ${entry.state} ${entry.year} ${entry.crop}`)
    if (entry.area < 0) errors.push(`[${idx}] Área negativa: ${entry.state} ${entry.year} ${entry.crop}`)
    if (entry.year > 2030 || entry.year < 1990) errors.push(`[${idx}] Ano fora do intervalo: ${entry.year}`)
    if (entry.productivity > 50000) errors.push(`[${idx}] Produtividade anômala: ${entry.productivity} kg/ha em ${entry.state} ${entry.crop}`)
  })
  return { isValid: errors.length === 0, errors }
}

export const parseConabTables: typeof parseConabTxt = parseConabTxt

export const scheduleDataUpdate = (intervalInHours: number = 24): void => {
  const next = new Date()
  next.setHours(next.getHours() + intervalInHours)
  localStorage.setItem("conab_next_update", next.toISOString())
}

export { CROPS, ensemblePredict, parseConabTxt }
