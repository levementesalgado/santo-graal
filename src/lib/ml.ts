import { formatNumberPtBr, formatPercentPtBr } from './format'

/**
 * Previsão de série anual curta e ruidosa (produção CONAB por UF/cultura).
 *
 * Método, em resumo:
 * - Candidatos simples e estáveis: naive, média dos últimos 3 anos, drift
 *   em log amortecido, Holt amortecido em log e regressão log-linear
 *   amortecida. Nada de polinômio extrapolando: a tendência em log é
 *   limitada a +-20% ao ano e amortecida (phi = 0,85), então nenhum
 *   candidato explode por causa de um salto isolado.
 * - Pesos do ensemble por backtest de origem móvel (rolling origin)
 *   expansível: em cada origem o modelo treina só com o passado e prevê
 *   t+1..t+3. A avaliação usa as 20 origens mais recentes: em série de
 *   50 anos a composição e a escala da produção mudaram demais para o
 *   erro de 1980 dizer algo sobre o intervalo de hoje. O peso final é
 *   proporcional ao inverso do quadrado do WAPE fora da amostra, com
 *   teto de 60% por modelo.
 * - As previsões de ensemble dentro do backtest usam pesos calculados só
 *   com pares já observados antes daquela origem (backtest aninhado), sem
 *   vazamento temporal. MAE, WAPE, comparação com o baseline naive e os
 *   resíduos do intervalo vêm dessas previsões fora da amostra.
 * - Intervalo nominal de 80% por quantis empíricos (com ajuste conformal
 *   de amostra finita) dos resíduos relativos do backtest, por horizonte.
 *   A cobertura reportada é medida de forma expansível: cada resíduo é
 *   checado contra o intervalo montado só com resíduos anteriores.
 * - Série com menos de 8 pontos, ou com zero/negativo/não finito, retorna
 *   insuficiência explícita em vez de previsão inventada.
 *
 * Unidades: WAPE, skill e cobertura são frações (0,12 = 12%). growthRate
 * segue a convenção antiga da interface e é percentual (12 = 12%).
 */

export const MIN_FORECAST_OBSERVATIONS = 8
export const NOMINAL_INTERVAL_COVERAGE = 0.8

const MIN_TRAIN = 5
const MAX_BACKTEST_ORIGINS = 20
const MAX_EVAL_HORIZON = 3
const DAMPING_PHI = 0.85
const MAX_LOG_SLOPE = 0.2
const MAX_MODEL_WEIGHT = 0.6
const MIN_PRIOR_PAIRS_FOR_WEIGHTS = 2
const MIN_RESIDUALS_PER_HORIZON = 8
const MIN_PRIOR_RESIDUALS_FOR_COVERAGE = 5

export type ForecastModelId = 'naive' | 'mean3' | 'drift' | 'holt' | 'log-linear'

export interface ModelWeight {
  model: ForecastModelId
  label: string
  /** Peso no ensemble final, fração somando 1. */
  weight: number
  /** MAE fora da amostra no backtest, na unidade da série (mil t). */
  mae: number
  /** WAPE fora da amostra no backtest, fração. */
  wape: number
  /** Pares (origem, horizonte) avaliados para este modelo. */
  evaluations: number
}

export interface BacktestDiagnostics {
  /** Origens de treino avaliadas (janela expansível). */
  origins: number
  /** Pares (origem, horizonte) com previsão de ensemble fora da amostra. */
  evaluatedPairs: number
  /** MAE do ensemble fora da amostra, na unidade da série (mil t). */
  mae: number
  /** WAPE do ensemble fora da amostra, fração. */
  wape: number
  /** MAE do baseline naive nos mesmos pares, mil t. */
  baselineMae: number
  /** WAPE do baseline naive nos mesmos pares, fração. */
  baselineWape: number
  /** 1 - MAE/baselineMae. Positivo: ensemble melhor que naive. Fração. */
  skillVsNaive: number
  /** Cobertura nominal do intervalo, fração (0,8). */
  nominalCoverage: number
  /**
   * Cobertura medida do intervalo no backtest expansível, fração.
   * null quando ainda não há resíduos suficientes para medir.
   */
  intervalCoverage: number | null
  /** Checagens de cobertura realizadas. */
  intervalCoverageChecks: number
  /** Resíduos fora da amostra usados para calibrar o intervalo. */
  residualCount: number
}

export interface ForecastDiagnostics {
  status: 'ok' | 'insufficient-data'
  /** Motivo da insuficiência; null quando status é 'ok'. */
  reason: string | null
  observations: number
  horizon: number
  /** Modelo de maior peso; null quando não há previsão. */
  chosenModel: { model: ForecastModelId; label: string; weight: number } | null
  models: ModelWeight[]
  backtest: BacktestDiagnostics | null
}

export interface ModelPrediction {
  model: ForecastModelId
  label: string
  /** Peso final do modelo no ensemble, fração somando 1. */
  weight: number
  /** Previsão individual deste modelo, na unidade da série (mil t). */
  value: number
}

export interface MLPrediction {
  targetYear: number
  predictedValue: number
  /** Previsões individuais que compõem o ensemble neste horizonte. */
  modelPredictions: ModelPrediction[]
  lowerBound: number
  upperBound: number
  /** Variação percentual frente ao ano anterior (observado ou previsto). */
  growthRate: number
  horizon: number
  /** Linhas legíveis do método e do backtest, para exibição. */
  models: string[]
  diagnostics: ForecastDiagnostics
}

export interface ForecastResult {
  predictions: MLPrediction[]
  diagnostics: ForecastDiagnostics
}

export interface BacktestEntry {
  /** Nº de observações usadas no treino desta origem. */
  trainSize: number
  horizon: number
  actual: number
  /** Previsão de cada candidato treinado só com o passado da origem. */
  predictions: Record<ForecastModelId, number>
  /**
   * Previsão do ensemble com pesos calculados só com pares observados
   * antes desta origem. null nas primeiras origens (sem histórico de
   * erro suficiente para ponderar).
   */
  ensemblePrediction: number | null
  ensembleWeights: Record<ForecastModelId, number> | null
}

const clampSlope = (slope: number) =>
  Math.max(-MAX_LOG_SLOPE, Math.min(MAX_LOG_SLOPE, slope))

/** Soma phi + phi^2 + ... + phi^h: quanto da tendência entra até o horizonte h. */
const dampedSum = (h: number) =>
  (DAMPING_PHI * (1 - DAMPING_PHI ** h)) / (1 - DAMPING_PHI)

interface Candidate {
  id: ForecastModelId
  label: string
  forecast: (train: number[], horizon: number) => number[]
}

const CANDIDATES: Candidate[] = [
  {
    id: 'naive',
    label: 'Naive (último valor)',
    forecast: (train, horizon) =>
      Array.from({ length: horizon }, () => train[train.length - 1]),
  },
  {
    id: 'mean3',
    label: 'Média dos últimos 3 anos',
    forecast: (train, horizon) => {
      const tail = train.slice(-3)
      const mean = tail.reduce((s, v) => s + v, 0) / tail.length
      return Array.from({ length: horizon }, () => mean)
    },
  },
  {
    id: 'drift',
    label: 'Drift em log amortecido',
    forecast: (train, horizon) => {
      const n = train.length
      const slope = clampSlope((Math.log(train[n - 1]) - Math.log(train[0])) / (n - 1))
      return Array.from({ length: horizon }, (_, i) =>
        train[n - 1] * Math.exp(slope * dampedSum(i + 1)),
      )
    },
  },
  {
    id: 'holt',
    label: 'Holt amortecido em log',
    forecast: (train, horizon) => {
      const alpha = 0.5
      const beta = 0.2
      const z = train.map(v => Math.log(v))
      const initSpan = Math.min(3, z.length - 1)
      let level = z[0]
      let trend = clampSlope((z[initSpan] - z[0]) / initSpan)
      for (let t = 1; t < z.length; t += 1) {
        const previousLevel = level
        level = alpha * z[t] + (1 - alpha) * (level + DAMPING_PHI * trend)
        trend = clampSlope(
          beta * (level - previousLevel) + (1 - beta) * DAMPING_PHI * trend,
        )
      }
      return Array.from({ length: horizon }, (_, i) =>
        Math.exp(level + dampedSum(i + 1) * trend),
      )
    },
  },
  {
    id: 'log-linear',
    label: 'Log-linear amortecido',
    forecast: (train, horizon) => {
      const n = train.length
      const z = train.map(v => Math.log(v))
      const meanT = (n - 1) / 2
      const meanZ = z.reduce((s, v) => s + v, 0) / n
      const denominator = z.reduce((s, _, t) => s + (t - meanT) ** 2, 0)
      const rawSlope = denominator > 0
        ? z.reduce((s, v, t) => s + (t - meanT) * (v - meanZ), 0) / denominator
        : 0
      const slope = clampSlope(rawSlope)
      // Ancorado no nível da tendência no último ano, não no último ponto:
      // um salto isolado não vira base da extrapolação.
      const fittedLast = meanZ + slope * (n - 1 - meanT)
      return Array.from({ length: horizon }, (_, i) =>
        Math.exp(fittedLast + slope * dampedSum(i + 1)),
      )
    },
  },
]

const MODEL_IDS = CANDIDATES.map(c => c.id)

interface ErrorSums {
  absError: Record<ForecastModelId, number>
  actualSum: number
  pairs: number
}

const emptyErrorSums = (): ErrorSums => ({
  absError: Object.fromEntries(MODEL_IDS.map(id => [id, 0])) as Record<ForecastModelId, number>,
  actualSum: 0,
  pairs: 0,
})

/** Peso proporcional a 1/(WAPE + 0,005)^2, com teto por modelo. */
function weightsFromErrors(errors: ErrorSums): Record<ForecastModelId, number> {
  const raw = MODEL_IDS.map(id => {
    const wape = errors.actualSum > 0 ? errors.absError[id] / errors.actualSum : 0
    return 1 / (wape + 0.005) ** 2
  })
  const total = raw.reduce((s, v) => s + v, 0)
  const weights = raw.map(v => v / total)

  // Teto de 60%: redistribui o excedente entre os demais, proporcional.
  for (let guard = 0; guard < MODEL_IDS.length; guard += 1) {
    const over = weights.findIndex(w => w > MAX_MODEL_WEIGHT)
    if (over === -1) break
    const excess = weights[over] - MAX_MODEL_WEIGHT
    weights[over] = MAX_MODEL_WEIGHT
    const restTotal = weights.reduce((s, w, i) => (i === over ? s : s + w), 0)
    if (restTotal <= 0) break
    weights.forEach((w, i) => {
      if (i !== over) weights[i] = w + excess * (w / restTotal)
    })
  }

  return Object.fromEntries(
    MODEL_IDS.map((id, i) => [id, weights[i]]),
  ) as Record<ForecastModelId, number>
}

const weightedForecast = (
  perModel: Record<ForecastModelId, number>,
  weights: Record<ForecastModelId, number>,
) => MODEL_IDS.reduce((s, id) => s + weights[id] * perModel[id], 0)

/**
 * Backtest de origem móvel expansível. Cada origem treina com
 * series[0..trainSize) e prevê os horizontes 1..min(horizon, 3).
 * Exportado para teste e auditoria: nenhuma previsão de uma origem usa
 * observação posterior ao fim do treino dela, inclusive os pesos do
 * ensemble daquela origem.
 */
export function rollingOriginBacktest(series: number[], horizon: number = 3): BacktestEntry[] {
  const evalHorizon = Math.max(1, Math.min(Math.floor(horizon) || 1, MAX_EVAL_HORIZON))
  const entries: BacktestEntry[] = []
  const firstTrainSize = Math.max(MIN_TRAIN, series.length - MAX_BACKTEST_ORIGINS)

  for (let trainSize = firstTrainSize; trainSize < series.length; trainSize += 1) {
    const train = series.slice(0, trainSize)
    const forecasts = CANDIDATES.map(c => c.forecast(train, evalHorizon))

    // Pesos desta origem: só pares cujo valor real já era conhecido antes
    // dela (índice do alvo menor que trainSize). Sem isso, o erro de um
    // horizonte longo de uma origem anterior vazaria futuro para cá.
    const prior = emptyErrorSums()
    for (const entry of entries) {
      const targetIndex = entry.trainSize + entry.horizon - 1
      if (targetIndex >= trainSize) continue
      prior.actualSum += entry.actual
      prior.pairs += 1
      MODEL_IDS.forEach(id => {
        prior.absError[id] += Math.abs(entry.actual - entry.predictions[id])
      })
    }
    const weights = prior.pairs >= MIN_PRIOR_PAIRS_FOR_WEIGHTS
      ? weightsFromErrors(prior)
      : null

    for (let h = 1; h <= evalHorizon; h += 1) {
      const targetIndex = trainSize + h - 1
      if (targetIndex >= series.length) break
      const predictions = Object.fromEntries(
        MODEL_IDS.map((id, i) => [id, Math.max(0, forecasts[i][h - 1])]),
      ) as Record<ForecastModelId, number>
      entries.push({
        trainSize,
        horizon: h,
        actual: series[targetIndex],
        predictions,
        ensemblePrediction: weights ? weightedForecast(predictions, weights) : null,
        ensembleWeights: weights,
      })
    }
  }

  return entries
}

/** Quantil empírico com ajuste conformal de amostra finita. */
function conformalQuantile(sorted: number[], q: number): number {
  const index = Math.ceil((sorted.length + 1) * q) - 1
  return sorted[Math.max(0, Math.min(sorted.length - 1, index))]
}

const intervalQuantiles = (residuals: number[]) => {
  const sorted = [...residuals].sort((a, b) => a - b)
  const tail = (1 - NOMINAL_INTERVAL_COVERAGE) / 2
  return {
    lower: conformalQuantile(sorted, tail),
    upper: conformalQuantile(sorted, 1 - tail),
  }
}

function insufficient(
  observations: number,
  horizon: number,
  reason: string,
): ForecastResult {
  return {
    predictions: [],
    diagnostics: {
      status: 'insufficient-data',
      reason,
      observations,
      horizon,
      chosenModel: null,
      models: [],
      backtest: null,
    },
  }
}

export function forecastSeries(
  historicalData: number[],
  periods: number = 1,
  baseYear: number = new Date().getFullYear(),
): ForecastResult {
  const horizon = Math.floor(periods)
  const n = historicalData.length

  if (!Number.isFinite(horizon) || horizon < 1) {
    return insufficient(n, periods, 'Horizonte de previsão inválido: informe ao menos 1 ano.')
  }
  if (n < MIN_FORECAST_OBSERVATIONS) {
    return insufficient(
      n,
      horizon,
      `Série curta: ${n} observação(ões) anual(is), mínimo de ${MIN_FORECAST_OBSERVATIONS} para prever com backtest.`,
    )
  }
  const invalid = historicalData.filter(v => !Number.isFinite(v) || v <= 0).length
  if (invalid > 0) {
    return insufficient(
      n,
      horizon,
      `Série com ${invalid} valor(es) zero, negativo ou inválido: produção ausente ou quebra de cobertura não vira previsão.`,
    )
  }

  const entries = rollingOriginBacktest(historicalData, horizon)
  const origins = new Set(entries.map(e => e.trainSize)).size

  // Pesos finais e erro por modelo: todos os pares do backtest, que a
  // esta altura já são passado observado.
  const allErrors = emptyErrorSums()
  entries.forEach(entry => {
    allErrors.actualSum += entry.actual
    allErrors.pairs += 1
    MODEL_IDS.forEach(id => {
      allErrors.absError[id] += Math.abs(entry.actual - entry.predictions[id])
    })
  })
  const finalWeights = weightsFromErrors(allErrors)
  const models: ModelWeight[] = CANDIDATES.map(candidate => ({
    model: candidate.id,
    label: candidate.label,
    weight: finalWeights[candidate.id],
    mae: allErrors.pairs > 0 ? allErrors.absError[candidate.id] / allErrors.pairs : 0,
    wape: allErrors.actualSum > 0
      ? allErrors.absError[candidate.id] / allErrors.actualSum
      : 0,
    evaluations: allErrors.pairs,
  })).sort((a, b) => b.weight - a.weight)

  // Métricas do ensemble e resíduos: só previsões aninhadas fora da
  // amostra (pesos da época), comparadas ao naive nos mesmos pares.
  const nested = entries.filter(
    (e): e is BacktestEntry & { ensemblePrediction: number } =>
      e.ensemblePrediction !== null && e.ensemblePrediction > 0,
  )
  const actualSum = nested.reduce((s, e) => s + e.actual, 0)
  const mae = nested.length > 0
    ? nested.reduce((s, e) => s + Math.abs(e.actual - e.ensemblePrediction), 0) / nested.length
    : 0
  const baselineMae = nested.length > 0
    ? nested.reduce((s, e) => s + Math.abs(e.actual - e.predictions.naive), 0) / nested.length
    : 0

  const residualsByHorizon = new Map<number, number[]>()
  nested.forEach(entry => {
    const relative = (entry.actual - entry.ensemblePrediction) / entry.ensemblePrediction
    residualsByHorizon.set(entry.horizon, [
      ...(residualsByHorizon.get(entry.horizon) ?? []),
      relative,
    ])
  })
  const pooledNormalized = nested.map(
    e => ((e.actual - e.ensemblePrediction) / e.ensemblePrediction) / Math.sqrt(e.horizon),
  )

  // Cobertura medida: cada resíduo contra o intervalo dos anteriores,
  // por horizonte. É a checagem honesta do nominal de 80%.
  let coverageHits = 0
  let coverageChecks = 0
  residualsByHorizon.forEach(residuals => {
    for (let i = MIN_PRIOR_RESIDUALS_FOR_COVERAGE; i < residuals.length; i += 1) {
      const { lower, upper } = intervalQuantiles(residuals.slice(0, i))
      coverageChecks += 1
      if (residuals[i] >= lower && residuals[i] <= upper) coverageHits += 1
    }
  })

  const backtest: BacktestDiagnostics = {
    origins,
    evaluatedPairs: nested.length,
    mae,
    wape: actualSum > 0
      ? nested.reduce((s, e) => s + Math.abs(e.actual - e.ensemblePrediction), 0) / actualSum
      : 0,
    baselineMae,
    baselineWape: actualSum > 0
      ? nested.reduce((s, e) => s + Math.abs(e.actual - e.predictions.naive), 0) / actualSum
      : 0,
    skillVsNaive: baselineMae > 0 ? 1 - mae / baselineMae : 0,
    nominalCoverage: NOMINAL_INTERVAL_COVERAGE,
    intervalCoverage: coverageChecks > 0 ? coverageHits / coverageChecks : null,
    intervalCoverageChecks: coverageChecks,
    residualCount: nested.length,
  }

  const diagnostics: ForecastDiagnostics = {
    status: 'ok',
    reason: null,
    observations: n,
    horizon,
    chosenModel: models.length > 0
      ? { model: models[0].model, label: models[0].label, weight: models[0].weight }
      : null,
    models,
    backtest,
  }

  const finalForecasts = CANDIDATES.map(c => c.forecast(historicalData, horizon))
  const weightLine = models
    .map(m => `${m.label} ${formatPercentPtBr(m.weight * 100, 0)}`)
    .join(', ')
  const coverageLine = backtest.intervalCoverage !== null
    ? `cobertura medida de ${formatPercentPtBr(backtest.intervalCoverage * 100, 0)} em ${backtest.intervalCoverageChecks} checagens`
    : 'cobertura ainda não mensurável com tão poucas origens'
  const modelLines = [
    `Ensemble ponderado por backtest de origem móvel (${origins} origens): ${weightLine}.`,
    `Fora da amostra: WAPE ${formatPercentPtBr(backtest.wape * 100, 1)} contra ${formatPercentPtBr(backtest.baselineWape * 100, 1)} do naive; MAE ${formatNumberPtBr(backtest.mae, 1)} mil t.`,
    `Intervalo nominal de ${formatPercentPtBr(NOMINAL_INTERVAL_COVERAGE * 100, 0)} por quantis dos resíduos do backtest; ${coverageLine}.`,
  ]

  const predictions: MLPrediction[] = []
  let previousValue = historicalData[n - 1]
  for (let h = 1; h <= horizon; h += 1) {
    const perModel = Object.fromEntries(
      MODEL_IDS.map((id, i) => [id, Math.max(0, finalForecasts[i][h - 1])]),
    ) as Record<ForecastModelId, number>
    const predictedValue = weightedForecast(perModel, finalWeights)

    const ownPool = residualsByHorizon.get(Math.min(h, MAX_EVAL_HORIZON)) ?? []
    let lowerQ: number
    let upperQ: number
    if (h <= MAX_EVAL_HORIZON && ownPool.length >= MIN_RESIDUALS_PER_HORIZON) {
      ;({ lower: lowerQ, upper: upperQ } = intervalQuantiles(ownPool))
    } else if (pooledNormalized.length > 0) {
      // Pool curto ou horizonte além do avaliado: resíduos relativos
      // normalizados por raiz do horizonte, reescalados para este h.
      const quantiles = intervalQuantiles(pooledNormalized)
      lowerQ = quantiles.lower * Math.sqrt(h)
      upperQ = quantiles.upper * Math.sqrt(h)
    } else {
      lowerQ = 0
      upperQ = 0
    }

    predictions.push({
      targetYear: baseYear + h,
      predictedValue,
      modelPredictions: CANDIDATES.map(candidate => ({
        model: candidate.id,
        label: candidate.label,
        weight: finalWeights[candidate.id],
        value: perModel[candidate.id],
      })),
      // O intervalo pode nascer deslocado se o backtest foi enviesado;
      // alargar até conter a previsão pontual só aumenta a cobertura.
      lowerBound: Math.max(0, Math.min(predictedValue, predictedValue * (1 + lowerQ))),
      upperBound: Math.max(predictedValue, predictedValue * (1 + upperQ)),
      growthRate: previousValue > 0
        ? ((predictedValue - previousValue) / previousValue) * 100
        : 0,
      horizon: h,
      models: modelLines,
      diagnostics,
    })
    previousValue = predictedValue
  }

  return { predictions, diagnostics }
}

/**
 * Compatibilidade com a chamada antiga. Quem precisa do motivo de uma
 * série sem previsão deve usar forecastSeries e ler diagnostics.reason.
 */
export function ensemblePredict(
  historicalData: number[],
  periods: number = 1,
  baseYear: number = new Date().getFullYear(),
): MLPrediction[] {
  return forecastSeries(historicalData, periods, baseYear).predictions
}
