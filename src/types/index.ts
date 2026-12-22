export interface ConabRecord {
  id: string
  year: number
  season?: string
  state: string
  region: string
  crop: string
  production: number
  productivity: number
  area: number
  timestamp: string
  sourceId?: string
  productId?: string
  category?: string
  aggregationGroup?: string
  includeInTotals?: boolean
}

export interface ConabProduct {
  id: string
  name: string
  category: string
  aggregationGroup: string
  includeInTotals: boolean
  sourceId: string
  note: string
  recordCount: number
  firstYear: number
  lastYear: number
  stateCount: number
}

export interface ConabSnapshotSource {
  id: string
  name: string
  url: string
  sha256: string
  bytes: number
  fetchedAt: string
  recordCount: number
}

export interface ConabSnapshot {
  schemaVersion: number
  generatedAt: string
  contentHash: string
  units: {
    production: string
    productivity: string
    area: string
  }
  sources: ConabSnapshotSource[]
  products: ConabProduct[]
  records: ConabRecord[]
}

export interface ConabFilters {
  years: number[]
  states: string[]
  crops: string[]
  categories?: string[]
  metric: string
  minProductivity: number
  comparisonMode: boolean
}

export interface Prediction {
  targetYear: number
  predictedValue: number
  /** Previsões individuais dos modelos do ensemble neste horizonte. */
  modelPredictions?: { model: string; label: string; weight: number; value: number }[]
  lowerBound: number
  upperBound: number
  /** Variação percentual frente ao ano anterior (observado ou previsto). */
  growthRate: number
  /**
   * @deprecated Não é mais um índice de ajuste inventado: é a cobertura
   * medida do intervalo no backtest (fração), ou 0 quando ela ainda não
   * é mensurável. Prefira intervalCoverage, que distingue null de zero.
   */
  confidenceScore: number
  /** Linhas legíveis do método e do backtest, para exibição. */
  equations: string[]
  /** Horizonte em anos a partir do último ano observado. */
  horizon?: number
  /** Rótulo do modelo de maior peso no ensemble. */
  modelLabel?: string
  /** Pesos do ensemble e WAPE fora da amostra de cada candidato (frações). */
  modelWeights?: { model: string; label: string; weight: number; wape: number }[]
  /** MAE do ensemble fora da amostra (backtest de origem móvel), mil t. */
  backtestMae?: number
  /** WAPE do ensemble fora da amostra, fração (0,12 = 12%). */
  backtestWape?: number
  /** WAPE do baseline naive nos mesmos pares do backtest, fração. */
  baselineWape?: number
  /** 1 - MAE/baselineMae, fração. Positivo: melhor que o naive. */
  skillVsNaive?: number
  /** Cobertura nominal do intervalo, fração (0,8). */
  nominalCoverage?: number
  /** Cobertura medida do intervalo no backtest, fração; null se não mensurável. */
  intervalCoverage?: number | null
  /** Origens avaliadas no backtest de origem móvel. */
  backtestOrigins?: number
}

export interface SeasonalTrend {
  volatility: number
  cagr: number
  observations: number
  changes: number
  trendDirection: string
  isCyclic: boolean
}

export interface EfficiencyEntry {
  state: string
  region: string
  year: number
  crop: string
  avgProductivity: number
  totalProduction: number
  totalArea: number
  recordCount: number
  cropCount: number
  efficiencyIndex: number
  productivityChange: number | null
  rank: number
  anomaliesDetected: number
}

export interface ValidationReport {
  isValid: boolean
  errors: string[]
  warnings: string[]
  checkedRecords: number
  invalidRecords: number
  recordsWithMissingArea: number
  recordsWithMissingProductivity: number
}
