import { useMemo, useState } from 'preact/hooks';
import { motion } from '@/lib/motion';
import { TrendingUp, Target, BarChart3, Info, Cpu, ArrowRightLeft, AlertTriangle, History, Loader2 } from 'lucide-preact';
import { TimeSeriesChart, ProductivityScatter, PredictionChart, EfficiencyHeatmap } from '@/components/Charts';
import { MetricsCard, AnomalyAlert, RecommendationPanel, InsightCard } from '@/components/Analytics';
import { ProductOptions } from '@/components/ProductOptions';
import { analyzeSeasonalTrends, detectAnomalies, generateRegionalRecommendations, referenceYear, runPredictiveModel, seriesFor, weightedProductivity } from '@/lib/analytics';
import { formatNumberPtBr, formatPercentPtBr } from '@/lib/format';
import { useAllConabData, useStateConabData, useAvailableStates } from '@/hooks/useConabData';
import type { ConabRecord, Prediction, SeasonalTrend } from '@/types';

const Analytics = () => {
  const [selectedState, setSelectedState] = useState<string>('MG');
  const [selectedCrop, setSelectedCrop] = useState<string>('Café Arábica');
  const { data: allData = [] as ConabRecord[], isLoading: isLoadingAll } = useAllConabData();
  const { data: stateData = [] as ConabRecord[], isLoading: isLoadingState } = useStateConabData(selectedState);
  const { data: availableStates = [] as string[] } = useAvailableStates();
  const isLoading = isLoadingAll || isLoadingState;

  const refYear = useMemo(() => referenceYear(allData), [allData]);
  const availableCrops = useMemo(
    () => [...new Set(stateData.map(d => d.crop))].sort((a, b) => a.localeCompare(b)),
    [stateData],
  );
  const effectiveCrop = availableCrops.includes(selectedCrop) ? selectedCrop : availableCrops[0] ?? '';
  const seriesData = useMemo(
    () => seriesFor(stateData, selectedState, effectiveCrop),
    [stateData, selectedState, effectiveCrop],
  );
  const latestData = useMemo(
    () => allData.filter(d => d.year === refYear && d.crop === effectiveCrop),
    [allData, refYear, effectiveCrop],
  );
  const seasonalAnalysis: SeasonalTrend = useMemo(() => analyzeSeasonalTrends(seriesData), [seriesData]);
  const predictions: Prediction[] = useMemo(() => runPredictiveModel(seriesData, 4), [seriesData]);
  const anomalies = useMemo(() => detectAnomalies(seriesData), [seriesData]);
  const regionalRecommendations: string[] = useMemo(
    () => generateRegionalRecommendations(selectedState, allData, effectiveCrop, refYear),
    [selectedState, allData, effectiveCrop, refYear],
  );
  const totalNationalProduction = useMemo(
    () => latestData.reduce((acc, curr) => acc + curr.production, 0),
    [latestData],
  );
  const avgNationalProductivity = useMemo(() => weightedProductivity(latestData), [latestData]);
  const backtestWape = predictions[0]?.backtestWape ?? 0;

  if (isLoading) return (
    <div className="flex items-center justify-center gap-3 py-24 text-muted-foreground">
      <Loader2 className="animate-spin" /><span className="text-sm font-medium">Carregando análise avançada...</span>
    </div>
  );

  return (
    <div className="page-shell">
      <header className="page-header">
        <div>
          <p className="section-label">UF e cultura</p>
          <h1 className="page-title">Análise Avançada</h1>
          <p className="page-subtitle">Compare UFs, veja a série da UF escolhida e só depois a projeção.</p>
        </div>
      </header>

      <div className="control-bar control-bar--pair" aria-label="Recorte da análise">
        <label className="control-field"><span className="control-label">UF</span>
          <select value={selectedState} onChange={(e) => setSelectedState((e.target as HTMLSelectElement).value)} className="control-select">
            {availableStates.map(state => <option key={state} value={state}>{state}</option>)}
          </select>
        </label>
        <label className="control-field min-w-0 flex-1 sm:min-w-[220px]"><span className="control-label">Produto</span>
          <select value={effectiveCrop} onChange={(e) => setSelectedCrop((e.target as HTMLSelectElement).value)} className="control-select">
            <ProductOptions data={stateData} />
          </select>
        </label>
        <span className="numeric pb-2 text-xs text-muted-foreground">{seriesData.length} anos da série, referência {refYear}</span>
      </div>

      <section className="kpi-grid" aria-label="Indicadores">
        <MetricsCard metric={`Produção nacional de ${effectiveCrop}`} value={totalNationalProduction} unit="mil t" subtitle={`${latestData.length} UF(s) em ${refYear}, ano de referência`} />
        <MetricsCard metric="Produtividade Ponderada" value={avgNationalProductivity} unit="kg/ha" subtitle={`Média nacional de ${effectiveCrop} em ${refYear}, ponderada pela área`} />
        <MetricsCard metric="Volatilidade da Série" value={seasonalAnalysis.volatility} unit="%" subtitle={`${selectedState} e ${effectiveCrop}: RMS das variações anuais`} />
        <MetricsCard metric="Erro no Backtest (WAPE)" value={backtestWape * 100} unit="%" subtitle="Erro fora da amostra, origem móvel" />
      </section>

      <div className="chart-grid">
        <section className="min-w-0 xl:col-span-7">
          <div className="w-full min-w-0"><ProductivityScatter data={allData.filter(d => d.crop === effectiveCrop)} /></div>
        </section>
        <section className="min-w-0 xl:col-span-5">
          <div className="w-full min-w-0"><TimeSeriesChart data={seriesData} selectedState={selectedState} metric="productivity" /></div>
        </section>
        <section className="min-w-0 xl:col-span-7" aria-label="Mapa de Calor de Eficiência">
          <EfficiencyHeatmap data={allData.filter(d => d.crop === effectiveCrop)} />
          <p className="panel-note px-1 pt-2">Eficiência de {effectiveCrop}. Anos recentes primeiro, valor em cada célula.</p>
        </section>
        <section className="panel xl:col-span-5">
          <h2 className="panel-title"><History className="h-5 w-5 text-accent" />Anomalias e risco</h2>
          <div className="mt-3 space-y-3">
            {anomalies.length > 0
              ? anomalies.slice(-3).map(a => <AnomalyAlert key={a.id} data={a} />)
              : <p className="text-sm text-muted-foreground">Nenhum ponto fora do IQR dos resíduos em {selectedState}.</p>}
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg bg-muted/40 p-3"><p className="control-label">Observações</p><p className="numeric text-lg font-bold">{seasonalAnalysis.observations}</p></div>
              <div className="rounded-lg bg-muted/40 p-3"><p className="control-label">Variações</p><p className="numeric text-lg font-bold">{seasonalAnalysis.changes}</p></div>
            </div>
            <p className="text-xs text-muted-foreground">Sem clima, preço ou custo no snapshot.</p>
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <InsightCard title="Método" description="Ensemble de modelos simples ponderado pelo erro em backtest de origem móvel." technicalNote="Intervalo nominal de 80% calibrado pelos resíduos do backtest. Cobertura medida é reportada." icon={Cpu} />
        <RecommendationPanel title={`Leitura de ${selectedState} e ${effectiveCrop}`} recommendations={regionalRecommendations} />
      </div>

      <section className="panel space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="panel-title text-xl"><ArrowRightLeft className="w-6 h-6 text-primary" />Projeções ({predictions[0]?.targetYear ?? "sem série"} a {predictions[predictions.length - 1]?.targetYear ?? "sem série"})</h2>
            <p className="text-muted-foreground">Ensemble validado por backtest temporal na série anual da UF e cultura selecionadas.</p>
          </div>
          <div className="text-right"><p className="text-xs text-muted-foreground uppercase">CAGR Estimado</p><p className="text-xl font-bold text-primary">{formatPercentPtBr(seasonalAnalysis.cagr, 2, { signed: true })} a.a.</p></div>
        </div>
        <div className="chart-grid">
          <div className="min-w-0 xl:col-span-8"><PredictionChart data={seriesData} selectedState={selectedState} horizon={4} showPredictions /></div>
          <div className="space-y-4 xl:col-span-4">
            <div className="rounded-xl bg-muted/40 border border-border p-4">
              <h4 className="font-bold mb-4 flex items-center gap-2"><BarChart3 className="w-4 h-4" />Variações do Modelo</h4>
              <div className="space-y-4">
                {predictions.map((p: Prediction, i: number) => (
                  <div key={i} className="flex items-center justify-between p-3 bg-card rounded-xl border border-border">
                    <span className="font-bold text-sm">{p.targetYear}</span>
                    <div className="text-right"><div className="numeric text-sm">{p.predictedValue.toLocaleString('pt-BR')} mil t</div><div className="text-[10px] text-primary">Faixa: {formatNumberPtBr(p.lowerBound, 0)} a {formatNumberPtBr(p.upperBound, 0)} mil t</div></div>
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-primary/5 p-6 rounded-2xl border border-primary/10">
              <p className="text-xs text-primary font-mono mb-2er uppercase">Equation_Output.log</p>
              <div className="space-y-1">{predictions[0]?.equations.map((eq: string, i: number) => <code key={i} className="block text-[11px] text-primary/80 font-mono">{eq}</code>)}</div>
            </div>
          </div>
        </div>
      </section>

      <footer className="pt-2 text-center space-y-2">
        <div className="flex justify-center gap-4">
          <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
          <span className="w-2 h-2 rounded-full bg-accent animate-pulse delay-75" />
          <span className="w-2 h-2 rounded-full bg-secondary animate-pulse delay-150" />
        </div>
        <p className="text-xs text-muted-foreground font-mono">Fonte: CONAB via snapshot SQLite. Ano de referência nacional: {refYear}.</p>
      </footer>
    </div>
  );
};

export default Analytics;
