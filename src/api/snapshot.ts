import { assetUrl } from '@/lib/base'
import type { ConabFilters, ConabRecord, ConabSnapshot } from '@/types'

export const SNAPSHOT_PATH = 'data/conab-snapshot.json'
export const SQLITE_PATH = 'data/conab.sqlite'

export function snapshotUrl(path = SNAPSHOT_PATH): string {
  return assetUrl(path)
}

function isRecord(value: unknown): value is ConabRecord {
  if (!value || typeof value !== 'object') return false
  const record = value as Partial<ConabRecord>
  return (
    typeof record.id === 'string' &&
    typeof record.year === 'number' &&
    typeof record.state === 'string' &&
    typeof record.region === 'string' &&
    typeof record.crop === 'string' &&
    typeof record.production === 'number' &&
    typeof record.productivity === 'number' &&
    typeof record.area === 'number' &&
    typeof record.timestamp === 'string' &&
    typeof record.productId === 'string' &&
    typeof record.category === 'string' &&
    typeof record.aggregationGroup === 'string' &&
    typeof record.includeInTotals === 'boolean'
  )
}

export async function fetchConabSnapshot(
  fetcher: typeof fetch = fetch,
): Promise<ConabSnapshot> {
  let response: Response
  try {
    response = await fetcher(snapshotUrl(), { headers: { Accept: 'application/json' } })
  } catch (error) {
    throw new Error(
      `Não foi possível carregar o snapshot SQLite da CONAB: ${
        error instanceof Error ? error.message : 'erro de rede'
      }`,
    )
  }
  if (!response.ok) {
    throw new Error(`Snapshot SQLite da CONAB indisponível: HTTP ${response.status}`)
  }
  const snapshot = (await response.json()) as Partial<ConabSnapshot>
  if (
    snapshot.schemaVersion !== 2 ||
    typeof snapshot.generatedAt !== 'string' ||
    typeof snapshot.contentHash !== 'string' ||
    !Array.isArray(snapshot.sources) ||
    !Array.isArray(snapshot.products) ||
    snapshot.products.length === 0 ||
    !Array.isArray(snapshot.records) ||
    !snapshot.records.every(isRecord)
  ) {
    throw new Error('Snapshot SQLite da CONAB inválido ou incompatível.')
  }
  return snapshot as ConabSnapshot
}

let snapshotPromise: Promise<ConabSnapshot> | undefined

export function loadConabSnapshot(): Promise<ConabSnapshot> {
  snapshotPromise ??= fetchConabSnapshot().catch(error => {
    snapshotPromise = undefined
    throw error
  })
  return snapshotPromise
}

export async function fetchAllConabData(): Promise<ConabRecord[]> {
  return (await loadConabSnapshot()).records
}

export async function fetchFilteredData(filters: ConabFilters): Promise<ConabRecord[]> {
  const records = await fetchAllConabData()
  return records.filter(record =>
    (filters.years.length === 0 || filters.years.includes(record.year)) &&
    (filters.states.length === 0 || filters.states.includes(record.state)) &&
    (filters.crops.length === 0 || filters.crops.includes(record.crop)) &&
    (!filters.categories?.length || filters.categories.includes(record.category ?? '')) &&
    record.productivity >= (filters.minProductivity || 0),
  )
}

export async function fetchDataByState(state: string): Promise<ConabRecord[]> {
  return (await fetchAllConabData()).filter(record => record.state === state)
}

export async function fetchAvailableYears(): Promise<number[]> {
  const records = await fetchAllConabData()
  return [...new Set(records.map(record => record.year))].sort((a, b) => b - a)
}

export async function fetchAvailableStates(): Promise<string[]> {
  const records = await fetchAllConabData()
  return [...new Set(records.map(record => record.state))].sort()
}
