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
  records: ConabRecord[]
}

export interface ConabFilters {
  years: number[]
  states: string[]
  crops: string[]
  metric: string
  minProductivity: number
  comparisonMode: boolean
}

export interface Prediction {
  targetYear: number
  predictedValue: number
  lowerBound: number
  upperBound: number
  growthRate: number
  confidenceScore: number
  equations: string[]
}

export interface SeasonalTrend {
  volatility: number
  trendDirection: string
  isCyclic: boolean
}

export interface EfficiencyEntry {
  state: string
  region: string
  avgProductivity: number
  totalProduction: number
  efficiencyIndex: number
  rank: number
  anomaliesDetected: number
}

export interface ValidationReport {
  isValid: boolean
  errors: string[]
}
