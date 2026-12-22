import { useState, useMemo } from 'preact/hooks';
import { motion } from '@/lib/motion';
import {
  TrendingUp,
  Zap,
  Target,
  ShieldCheck,
  Info,
  AlertTriangle,
  BarChart3,
  BrainCircuit,
  Sigma,
  Loader2
} from 'lucide-preact';
import {
  runPredictiveModel,
  analyzeSeasonalTrends,
  detectAnomalies,
  seriesFor
} from '@/lib/analytics';
import { PredictionChart, TimeSeriesChart } from '@/components/Charts';
import { ProductOptions } from '@/components/ProductOptions';
import {
  MetricsCard,
  InsightCard,
  RecommendationPanel,
  AnomalyAlert
} from '@/components/Analytics';
import { useAllConabData, useStateConabData, useAvailableStates } from '@/hooks/useConabData';
import type { ConabRecord, Prediction, SeasonalTrend } from '@/types';
import { formatNumberPtBr, formatPercentPtBr, variationArrow, variationTone } from '@/lib/format';

const springTransition = {
  type: "spring" as const,
  stiffness: 300,
  damping: 30
};

export default function Predictions() {
  const [selectedCrop, setSelectedCrop] = useState<string>('Café Arábica');
  const [selectedState, setSelectedState] = useState<string>('MG');
  const [horizon, setHorizon] = useState<number>(3);

  const { data: allData = [] as ConabRecord[], isLoading: isLoadingAll } = useAllConabData();
  const { data: stateData = [] as ConabRecord[], isLoading: isLoadingState } = useStateConabData(selectedState);
  const { data: availableStates = [] as string[] } = useAvailableStates();

  const isLoading = isLoadingAll || isLoadingState;

  const availableCrops: string[] = useMemo(() =>
    Array.from(new Set(stateData.map((d: ConabRecord) => d.crop))).sort(),
  [stateData]);
  const effectiveCrop = availableCrops.includes(selectedCrop) ? selectedCrop : availableCrops[0] ?? '';
  const sortedData = useMemo(
    () => seriesFor(stateData, selectedState, effectiveCrop),
    [stateData, selectedState, effectiveCrop],
  );
  const predictions: Prediction[] = useMemo(() => runPredictiveModel(sortedData, horizon), [sortedData, horizon]);
  const trends: SeasonalTrend = useMemo(() => analyzeSeasonalTrends(sortedData), [sortedData]);
  const anomalies = useMemo(() => detectAnomalies(sortedData), [sortedData]);

  const lastPrediction = predictions[predictions.length - 1];
  const firstPrediction = predictions[0];

  const lastObservedYear = sortedData[sortedData.length - 1]?.year ?? 0;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-3 py-24 text-muted-foreground">
        <Loader2 className="animate-spin" />
        <span className="text-sm font-medium">Carregando modelos preditivos...</span>
      </div>
    );
  }

  return (
    <div className="page-shell">
      <header className="space-y-3">
        <div className="space-y-2">
          <div className="section-label flex items-center gap-2 text-primary">
            <BrainCircuit className="w-4 h-4" />
            <span>UF, produto e horizonte</span>
          </div>
          <h1 className="page-title">Modelos Preditivos</h1>
          <p className="page-subtitle">
            Veja primeiro a projeção e o erro fora da amostra. Método e faixa vêm logo abaixo.
          </p>
        </div>

        <div className="control-bar control-bar--triple">
          <label className="control-field">
            <span className="control-label">UF</span>
            <select
              value={selectedState}
              onChange={(e) => setSelectedState((e.target as HTMLSelectElement).value)}
              className="control-select"
            >
              {availableStates.map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="control-field min-w-0 flex-1 sm:min-w-[220px]">
            <span className="control-label">Produto</span>
            <select
              value={effectiveCrop}
              onChange={(e) => setSelectedCrop((e.target as HTMLSelectElement).value)}
              className="control-select"
            >
              <ProductOptions data={stateData} />
            </select>
          </label>
          <label className="control-field">
            <span className="control-label">Horizonte</span>
            <select
              value={horizon}
              onChange={(e) => setHorizon(Number((e.target as HTMLSelectElement).value))}
              className="control-select"
            >
              <option value={3}>3 Anos</option>
              <option value={5}>5 Anos</option>
              <option value={10}>10 Anos</option>
            </select>
          </label>
        </div>
      </header>

      <section className="kpi-grid" aria-label="Indicadores da projeção">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...springTransition, delay: 0.1 }}>
          <MetricsCard
            metric={`Produção Estimada ${firstPrediction?.targetYear ?? "sem série"}`}
            value={firstPrediction?.predictedValue || 0}
            unit="mil t"
            trend={firstPrediction ? variationTone(firstPrediction.growthRate, 2) : 'stable'}
            subtitle={`Variação do próximo ano: ${firstPrediction ? formatPercentPtBr(firstPrediction.growthRate, 2, { signed: true }) : '0,00%'} vs. ${lastObservedYear}`}
          />
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...springTransition, delay: 0.2 }}>
          <MetricsCard
            metric="Erro no Backtest (WAPE)"
            value={(firstPrediction?.backtestWape ?? 0) * 100}
            unit="%"
            trend="stable"
            subtitle={firstPrediction ? `Baseline naive: ${formatPercentPtBr((firstPrediction.baselineWape ?? 0) * 100, 1)} · ${firstPrediction.backtestOrigins ?? 0} origens` : 'Sem série suficiente'}
          />
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...springTransition, delay: 0.3 }}>
          <MetricsCard
            metric="Volatilidade Histórica"
            value={trends.volatility}
            unit="%"
            trend={trends.isCyclic ? 'up' : 'stable'}
            subtitle={`RMS das variações anuais em ${trends.observations} observações`}
          />
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...springTransition, delay: 0.4 }}>
          <MetricsCard
            metric="Anomalias"
            value={anomalies.length}
            unit={anomalies.length === 1 ? "evento" : "eventos"}
            trend={anomalies.length > 2 ? 'up' : 'stable'}
            subtitle="Fora do IQR dos resíduos da tendência"
          />
        </motion.div>
      </section>

      <div className="chart-grid">
        <motion.div
          className="flex min-w-0 flex-col overflow-hidden xl:col-span-8"
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={springTransition}
        >
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-primary/10 rounded-xl">
                <TrendingUp className="w-5 h-5 text-primary" />
              </div>
              <div>
                <h3 className="font-bold">Produção observada e projeção</h3>
                <p className="text-xs text-muted-foreground">{selectedState} e {effectiveCrop}, {trends.observations} anos observados</p>
              </div>
            </div>
            <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase py-1 px-2 bg-primary/20 text-primary rounded-full">
              <Target className="w-3 h-3" />
              Predição
            </span>
          </div>
          <div className="w-full min-w-0">
            <PredictionChart data={sortedData} selectedState={selectedState} horizon={horizon} showPredictions={true} />
          </div>
        </motion.div>

        <motion.div
          className="space-y-4 xl:col-span-4"
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={springTransition}
        >
          <div className="panel space-y-3 border-secondary/30 bg-secondary/10">
            <div className="flex items-center gap-2 text-secondary">
              <Sigma className="w-5 h-5" />
              <h3 className="font-bold text-lg">Método e faixa</h3>
            </div>
            <div className="space-y-4">
              {firstPrediction?.equations.map((eq, i) => (
                <div key={i} className="p-3 bg-background/50 rounded-xl border border-border/50">
                  <code className="text-sm font-mono text-foreground block">{eq}</code>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed italic">
              Ensemble simples ponderado por backtest. Faixa nominal de 80% pelos resíduos fora da amostra.
            </p>
          </div>

          <InsightCard
            title="Análise de Cenários"
            description={`O card acima mostra a variação prevista para ${firstPrediction?.targetYear ?? 'o próximo ano'} frente a ${lastObservedYear}. Separadamente, o CAGR histórico da série é ${formatPercentPtBr(trends.cagr, 2, { signed: true })} ao ano, classificado como tendência ${trends.trendDirection.toLowerCase()} no longo prazo. Os dois sinais podem diferir. Volatilidade histórica: ${formatPercentPtBr(trends.volatility, 1)}.`}
            technicalNote="Erro medido em backtest de origem móvel. Trate como cenário, não promessa."
            icon={Info}
          />

          {anomalies.length > 0 && (
            <div className="space-y-3">
              <h4 className="text-sm font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-destructive" />
                Alertas de Integridade
              </h4>
              {anomalies.slice(0, 2).map((a, i) => (
                <AnomalyAlert key={i} data={a} />
              ))}
            </div>
          )}
        </motion.div>
      </div>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <RecommendationPanel
          title="Como ler esta projeção"
          recommendations={[
            `A série usa ${trends.observations} observações anuais de ${effectiveCrop} em ${selectedState}, até ${lastObservedYear}.`,
            `CAGR histórico da série: ${formatPercentPtBr(trends.cagr, 2, { signed: true })} ao ano. Ele resume o longo prazo e não é a variação prevista para o próximo ano.`,
            'A faixa nominal de 80% vem dos quantis dos resíduos do backtest, com cobertura medida reportada no método.',
            'Clima, preço, área plantada e política agrícola não entram no snapshot nem no modelo.'
          ]}
        />

        <div className="panel flex flex-col space-y-4 border-accent/30 bg-accent/5">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-accent/20 rounded-2xl flex items-center justify-center">
              <Zap className="w-6 h-6 text-accent-foreground" />
            </div>
            <div>
              <h3 className="text-xl font-bold text-accent-foreground">Valores projetados</h3>
              <p className="text-sm text-muted-foreground">Projeções para os próximos {horizon} anos</p>
            </div>
          </div>

          <div className="space-y-3">
            {predictions.map((p, i) => (
              <div key={i} className="flex items-center justify-between p-4 bg-background rounded-2xl border border-border shadow-sm">
                <span className="font-bold">{p.targetYear}</span>
                <div className="text-right">
                  <div className="numeric font-bold">{p.predictedValue.toLocaleString('pt-BR')} mil t</div>
                  <div className={`text-[10px] font-semibold ${variationTone(p.growthRate, 1) === 'up' ? 'text-emerald-600' : variationTone(p.growthRate, 1) === 'down' ? 'text-rose-600' : 'text-muted-foreground'}`}>{variationArrow(p.growthRate, 1)} {formatPercentPtBr(p.growthRate, 1, { signed: true })} | faixa {formatNumberPtBr(p.lowerBound, 0)} a {formatNumberPtBr(p.upperBound, 0)} mil t</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="flex flex-col items-center justify-between gap-3 border-t border-border pt-4 text-xs text-muted-foreground md:flex-row">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4" />
          <span>Fonte: CONAB, snapshot SQLite</span>
        </div>
        <p>Último ano observado da série: {lastObservedYear}</p>
      </footer>
    </div>
  );
}
