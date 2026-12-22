import type { ConabRecord } from '@/types'

export interface CropConfig {
  id: string
  name: string
  url: string
  format: 'cafe' | 'graos'
  productIds?: Record<string, string>
}

const CAFE_URL =
  'https://portaldeinformacoes.conab.gov.br/downloads/arquivos/SerieHistoricaCafe.txt'
const GRAOS_URL =
  'https://portaldeinformacoes.conab.gov.br/downloads/arquivos/SerieHistoricaGraos.txt'

export const CROPS: CropConfig[] = [
  {
    id: 'cafe',
    name: 'Café',
    url: CAFE_URL,
    format: 'cafe',
    productIds: { '7498': 'Café Arábica', '7090': 'Café Conillon' },
  },
  { id: 'soja', name: 'Soja', url: GRAOS_URL, format: 'graos', productIds: { '4744': 'Soja' } },
  { id: 'milho', name: 'Milho', url: GRAOS_URL, format: 'graos', productIds: { '4742': 'Milho' } },
  { id: 'trigo', name: 'Trigo', url: GRAOS_URL, format: 'graos', productIds: { '4747': 'Trigo' } },
  { id: 'arroz', name: 'Arroz', url: GRAOS_URL, format: 'graos', productIds: { '4684': 'Arroz' } },
  { id: 'feijao', name: 'Feijão', url: GRAOS_URL, format: 'graos', productIds: { '8380': 'Feijão' } },
  {
    id: 'algodao',
    name: 'Algodão em pluma',
    url: GRAOS_URL,
    format: 'graos',
    productIds: { '4586': 'Algodão em pluma' },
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
const EXPECTED_HEADER = [
  'ano_agricola', 'dsc_safra_previsao', 'uf', 'produto', 'id_produto',
  'area_plantada_mil_ha', 'producao_mil_t', 'produtividade_mil_ha_mil_t',
]

export interface ParseConabOptions {
  now?: Date
}

const round2 = (value: number) => Math.round(value * 100) / 100

function parseNumber(value: string): number {
  const normalized = value.trim().replace(/\s/g, '')
  if (!normalized || normalized === '-' || normalized === '#NUM!') return 0
  const parsed = Number(
    normalized.includes(',') && !normalized.includes('.')
      ? normalized.replace(',', '.')
      : normalized,
  )
  return Number.isFinite(parsed) ? parsed : 0
}

function parseRows(raw: string): string[][] {
  const lines = raw.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  if (lines.length === 0) return []
  const header = lines[0].split(';').map(col => col.trim())
  if (EXPECTED_HEADER.some((name, index) => header[index] !== name)) {
    throw new Error(`Cabeçalho CONAB inesperado: ${header.slice(0, 8).join(';')}`)
  }
  return lines.slice(1).map(line => line.split(';').map(col => col.trim()))
}

function aggregate(records: ConabRecord[]): ConabRecord[] {
  const grouped = new Map<string, ConabRecord>()
  for (const record of records) {
    const old = grouped.get(record.id)
    if (!old) {
      grouped.set(record.id, { ...record })
      continue
    }
    const totalArea = old.area + record.area
    if (totalArea > 0) {
      old.productivity = round2(
        (old.productivity * old.area + record.productivity * record.area) / totalArea,
      )
    }
    old.production = round2(old.production + record.production)
    old.area = round2(totalArea)
  }
  return [...grouped.values()].sort(
    (a, b) => a.year - b.year || a.state.localeCompare(b.state) || a.crop.localeCompare(b.crop),
  )
}

export function parseCafeFormat(
  raw: string,
  crop: CropConfig,
  options: ParseConabOptions = {},
): ConabRecord[] {
  const timestamp = (options.now ?? new Date()).toISOString()
  const records: ConabRecord[] = []

  for (const cols of parseRows(raw)) {
    if (cols.length < 8) continue
    const [season, , ufRaw, , productId] = cols
    const year = Number(season.slice(0, 4))
    const uf = ufRaw.toUpperCase()
    const cropName = crop.productIds?.[productId]
    if (!Number.isInteger(year) || !REGION_MAP[uf] || !cropName) continue

    // Apesar dos nomes das colunas, o arquivo de café traz hectares,
    // mil toneladas de 60 kg e sacas por hectare.
    const areaHa = parseNumber(cols[5])
    const productionMilSacas = parseNumber(cols[6])
    const productivitySacasHa = parseNumber(cols[7])
    if (areaHa <= 0 && productionMilSacas <= 0) continue

    records.push({
      id: `conab-cafe-${uf}-${year}-${productId}`,
      year,
      season,
      state: uf,
      region: REGION_MAP[uf],
      crop: productId === '7090' && ROBUSTA_STATES.has(uf) ? 'Café Robusta' : cropName,
      production: round2(productionMilSacas * 0.06),
      productivity: round2(productivitySacasHa * 60),
      area: round2(areaHa / 1000),
      timestamp,
      sourceId: 'cafe',
    })
  }
  return aggregate(records)
}

export function parseGraosFormat(
  raw: string,
  crop: CropConfig,
  options: ParseConabOptions = {},
): ConabRecord[] {
  const timestamp = (options.now ?? new Date()).toISOString()
  const records: ConabRecord[] = []

  for (const cols of parseRows(raw)) {
    if (cols.length < 8) continue
    const [season, , ufRaw, , productId] = cols
    const year = Number(season.slice(0, 4))
    const uf = ufRaw.toUpperCase()
    const cropName = crop.productIds?.[productId]
    if (!Number.isInteger(year) || !REGION_MAP[uf] || !cropName) continue

    const areaMilHa = parseNumber(cols[5])
    const productionMilT = parseNumber(cols[6])
    const productivityTHa = parseNumber(cols[7])
    if (areaMilHa <= 0 && productionMilT <= 0) continue

    records.push({
      id: `conab-${crop.id}-${uf}-${year}`,
      year,
      season,
      state: uf,
      region: REGION_MAP[uf],
      crop: cropName,
      production: round2(productionMilT),
      productivity: round2(productivityTHa * 1000),
      area: round2(areaMilHa),
      timestamp,
      sourceId: 'graos',
    })
  }
  return aggregate(records)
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
): ConabRecord[] => parseCafeFormat(raw, CROPS[0], options)
