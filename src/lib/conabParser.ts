import type { ConabRecord } from '@/types'

export interface CropConfig {
  id: string
  name: string
  url: string
  format: 'cafe' | 'graos'
  productIds?: Record<string, string>
}

export const CROPS: CropConfig[] = [
  {
    id: 'cafe',
    name: 'Café',
    url: 'https://portaldeinformacoes.conab.gov.br/downloads/arquivos/SerieHistoricaCafe.txt',
    format: 'cafe',
    productIds: { '7498': 'Café Conillon', '7090': 'Café Arábica' },
  },
  {
    id: 'soja',
    name: 'Soja',
    url: 'https://portaldeinformacoes.conab.gov.br/downloads/arquivos/SerieHistoricaSoja.txt',
    format: 'graos',
  },
  {
    id: 'milho',
    name: 'Milho',
    url: 'https://portaldeinformacoes.conab.gov.br/downloads/arquivos/SerieHistoricaMilho.txt',
    format: 'graos',
  },
  {
    id: 'trigo',
    name: 'Trigo',
    url: 'https://portaldeinformacoes.conab.gov.br/downloads/arquivos/SerieHistoricaTrigo.txt',
    format: 'graos',
  },
  {
    id: 'arroz',
    name: 'Arroz',
    url: 'https://portaldeinformacoes.conab.gov.br/downloads/arquivos/SerieHistoricaArroz.txt',
    format: 'graos',
  },
  {
    id: 'feijao',
    name: 'Feijão',
    url: 'https://portaldeinformacoes.conab.gov.br/downloads/arquivos/SerieHistoricaFeijao.txt',
    format: 'graos',
  },
  {
    id: 'algodao',
    name: 'Algodão',
    url: 'https://portaldeinformacoes.conab.gov.br/downloads/arquivos/SerieHistoricaAlgodao.txt',
    format: 'graos',
  },
]

const REGION_MAP: Record<string, string> = {
  AC: 'NORTE', AM: 'NORTE', AP: 'NORTE', PA: 'NORTE',
  RO: 'NORTE', RR: 'NORTE', TO: 'NORTE',
  AL: 'NORDESTE', BA: 'NORDESTE', CE: 'NORDESTE', MA: 'NORDESTE',
  PB: 'NORDESTE', PE: 'NORDESTE', PI: 'NORDESTE', RN: 'NORDESTE', SE: 'NORDESTE',
  DF: 'CENTRO-OESTE', GO: 'CENTRO-OESTE', MT: 'CENTRO-OESTE', MS: 'CENTRO-OESTE',
  ES: 'SUDESTE', MG: 'SUDESTE', RJ: 'SUDESTE', SP: 'SUDESTE',
  PR: 'SUL', RS: 'SUL', SC: 'SUL',
}

const ROBUSTA_STATES = new Set(['RO', 'AM', 'PA'])

export interface ParseConabOptions {
  now?: Date
}

export function parseCafeFormat(
  raw: string,
  crop: CropConfig,
  options: ParseConabOptions = {},
): ConabRecord[] {
  const lines = raw.split('\n').map(l => l.trim()).filter(l => l.length > 0)
  const dataLines = lines.slice(1)
  const records: ConabRecord[] = []
  const timestamp = (options.now ?? new Date()).toISOString()

  dataLines.forEach(line => {
    const cols = line.split(';').map(c => c.trim())
    if (cols.length < 8) return

    const year = parseInt(cols[0])
    const uf = cols[2].toUpperCase()
    const idProduto = cols[4]
    const areaHa = parseFloat(cols[5]) || 0
    const producaoT = parseFloat(cols[6]) || 0
    const produtividade = parseFloat(cols[7]) || 0

    if (!year || isNaN(year) || !uf || uf === 'NI') return

    const areaMilHa = areaHa / 1000
    const producaoMilSacas = producaoT / 60

    let cropName = crop.productIds?.[idProduto] ?? 'Café'
    if (ROBUSTA_STATES.has(uf) && idProduto === '7090') {
      cropName = 'Café Robusta'
    }

    records.push({
      id: `conab-${crop.id}-${uf}-${year}-${idProduto}`,
      year,
      state: uf,
      region: REGION_MAP[uf] ?? 'SUDESTE',
      crop: cropName,
      production: Math.round(producaoMilSacas * 100) / 100,
      productivity: produtividade,
      area: Math.round(areaMilHa * 100) / 100,
      timestamp,
    })
  })

  return records
}

export function parseGraosFormat(
  raw: string,
  crop: CropConfig,
  options: ParseConabOptions = {},
): ConabRecord[] {
  const lines = raw.split('\n').map(l => l.trim()).filter(l => l.length > 0)
  const records: ConabRecord[] = []
  const timestamp = (options.now ?? new Date()).toISOString()

  lines.forEach(line => {
    const cols = line.split(';').map(c => c.trim())
    if (cols.length < 6) return

    const year = parseInt(cols[0])
    const uf = cols[1]?.toUpperCase()
    const culturaRaw = cols[2]?.toLowerCase() || ''
    const areaHa = parseFloat(cols[3]) || 0
    const producaoT = parseFloat(cols[4]) || 0
    const produtividade = parseFloat(cols[5]) || 0

    if (!year || isNaN(year) || !uf || uf === 'NI' || uf === 'NI ') return
    if (culturaRaw !== crop.name.toLowerCase() && culturaRaw !== crop.id) return

    const areaMilHa = areaHa / 1000

    records.push({
      id: `conab-${crop.id}-${uf}-${year}`,
      year,
      state: uf,
      region: REGION_MAP[uf] ?? 'SUDESTE',
      crop: crop.name,
      production: Math.round((producaoT * 100) / 100),
      productivity: produtividade,
      area: Math.round(areaMilHa * 100) / 100,
      timestamp,
    })
  })

  return records
}

export function parseConabCrop(
  raw: string,
  crop: CropConfig,
  options: ParseConabOptions = {},
): ConabRecord[] {
  return crop.format === 'cafe'
    ? parseCafeFormat(raw, crop, options)
    : parseGraosFormat(raw, crop, options)
}

export const parseConabTxt = (
  raw: string,
  options: ParseConabOptions = {},
): ConabRecord[] => {
  const cafeConfig = CROPS.find(c => c.id === 'cafe')!
  return parseCafeFormat(raw, cafeConfig, options)
}
