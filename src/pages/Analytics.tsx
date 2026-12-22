import { useMemo, useState } from 'preact/hooks';
import { motion } from '@/lib/motion';
import { TrendingUp, Target, BarChart3, Info, Cpu, ArrowRightLeft, AlertTriangle, History, Loader2 } from 'lucide-preact';
import { TimeSeriesChart, ProductivityScatter, PredictionChart } from '@/components/Charts';
import { MetricsCard, AnomalyAlert, RecommendationPanel, InsightCard } from '@/components/Analytics';
import { ProductOptions } from '@/components/ProductOptions';
import { analyzeSeasonalTrends, detectAnomalies, generateRegionalRecommendations, referenceYear, runPredictiveModel, seriesFor, weightedProductivity } from '@/lib/analytics';
import { IMAGES } from '@/assets/images';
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
    <div className="min-h-screen bg-background p-6 lg:p-10 space-y-10">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-border pb-8">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-primary font-mono text-sm tracking-widest uppercase">
            <Cpu className="w-4 h-4" /><span>Motor de Análise v2.6.0</span>
          </div>
          <h1 className="text-4xl font-extrabold tracking-tight text-foreground">
            Análise Avançada & <span className="text-primary">Santo Graal</span>
          </h1>
          <p className="text-muted-foreground max-w-2xl">Séries históricas da CONAB separadas por UF e cultura, com produtividade ponderada pela área.</p>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-3 bg-card p-2 rounded-2xl border border-border shadow-sm">
          <span className="text-sm font-medium px-3 text-muted-foreground">Estado em Foco:</span>
          <select value={selectedState} onChange={(e) => setSelectedState((e.target as HTMLSelectElement).value)}
            className="bg-background border-none text-sm font-bold py-2 px-4 rounded-xl ring-1 ring-border focus:ring-2 focus:ring-primary outline-none transition-all cursor-pointer">
            {availableStates.map(state => <option key={state} value={state}>{state}</option>)}
          </select>
          <span className="text-sm font-medium px-3 text-muted-foreground">Cultura:</span>
          <select value={effectiveCrop} onChange={(e) => setSelectedCrop((e.target as HTMLSelectElement).value)}
            className="bg-background border-none text-sm font-bold py-2 px-4 rounded-xl ring-1 ring-border focus:ring-2 focus:ring-primary outline-none transition-all cursor-pointer">
            <ProductOptions data={stateData} />
          </select>
        </div>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <MetricsCard metric={`Produção nacional de ${effectiveCrop}`} value={totalNationalProduction} unit="mil toneladas" subtitle={`${latestData.length} UF(s) em ${refYear}, ano de referência`} />
        <MetricsCard metric="Produtividade Ponderada" value={avgNationalProductivity} unit="kg/ha" subtitle={`Média nacional de ${effectiveCrop} em ${refYear}, ponderada pela área`} />
        <MetricsCard metric="Volatilidade da Série" value={seasonalAnalysis.volatility} unit="%" subtitle={`${selectedState} e ${effectiveCrop}: RMS das variações anuais`} />
        <MetricsCard metric="Erro no Backtest (WAPE)" value={backtestWape * 100} unit="%" subtitle="Erro fora da amostra, origem móvel" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="lg:col-span-8 space-y-8">
          <section className="bg-card rounded-3xl border border-border overflow-hidden shadow-sm">
            <div className="p-6 border-b border-border flex items-center justify-between">
              <div className="flex items-center gap-3"><Target className="w-5 h-5 text-primary" /><h2 className="text-xl font-bold">Matriz de Correlação Produtiva</h2></div>
              <div className="flex gap-2">
                <span className="px-2 py-1 rounded bg-muted text-[10px] font-mono">{effectiveCrop}</span>
                <span className="px-2 py-1 rounded bg-muted text-[10px] font-mono">SQLITE_SNAPSHOT</span>
              </div>
            </div>
            <div className="p-8 aspect-video min-h-[400px]"><ProductivityScatter data={allData.filter(d => d.crop === effectiveCrop)} /></div>
            <div className="p-6 bg-muted/30 border-t border-border">
              <p className="text-xs text-muted-foreground flex items-start gap-2"><Info className="w-4 h-4 shrink-0 mt-0.5" />Uma bolha por UF no ano de referência, somente na cultura selecionada.</p>
            </div>
          </section>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <section className="bg-card rounded-3xl border border-border p-6 shadow-sm">
              <div className="flex items-center gap-3 mb-6"><History className="w-5 h-5 text-accent" /><h3 className="text-lg font-bold">Detecção de Anomalias</h3></div>
              {anomalies.length > 0
                ? <div className="space-y-4">{anomalies.slice(-5).map(a => <AnomalyAlert key={a.id} data={a} />)}</div>
                : <div className="py-10 text-center space-y-2"><p className="text-muted-foreground italic">Nenhum desvio crítico detectado para {selectedState}.</p><p className="text-xs text-primary font-mono">Sem ponto fora do IQR dos resíduos</p></div>}
            </section>
            <section className="bg-card rounded-3xl border border-border p-6 shadow-sm">
              <div className="flex items-center gap-3 mb-6"><TrendingUp className="w-5 h-5 text-primary" /><h3 className="text-lg font-bold">Evolução de Produtividade</h3></div>
              <div className="h-[250px]"><TimeSeriesChart data={seriesData} selectedState={selectedState} /></div>
            </section>
          </div>
        </motion.div>

        <motion.aside initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="lg:col-span-4 space-y-8">
          <InsightCard title="Fundamentos Matemáticos" description="Ensemble de modelos simples (naive, média, drift e Holt amortecidos) ponderado pelo erro em backtest de origem móvel." technicalNote="Intervalo nominal de 80% calibrado pelos resíduos do backtest; cobertura medida é reportada, não inventada." icon={Cpu} />
          <RecommendationPanel title={`Leitura regional: ${selectedState} e ${effectiveCrop}`} recommendations={regionalRecommendations} />
          <div className="bg-accent/10 border border-accent/20 rounded-3xl p-6">
            <h4 className="font-bold text-accent-foreground mb-4 flex items-center gap-2"><AlertTriangle className="w-4 h-4" />Aviso de Risco</h4>
            <div className="space-y-3">
              <div className="flex justify-between text-sm"><span className="text-muted-foreground">Observações anuais:</span><span className="font-mono font-bold">{seasonalAnalysis.observations}</span></div>
              <div className="flex justify-between text-sm"><span className="text-muted-foreground">Variações consecutivas:</span><span className="font-mono font-bold">{seasonalAnalysis.changes}</span></div>
              <p className="text-xs text-accent-foreground/80 leading-relaxed">A volatilidade exibida vem só das variações anuais desta série. O snapshot não traz clima, preço ou custo, então a página não estima incerteza climática.</p>
            </div>
          </div>
          <div className="rounded-3xl border border-border overflow-hidden">
            <img src={IMAGES.PRODUTIVIDADE_MEDIA_UF_5} alt="Referência Produtividade" className="w-full h-48 object-cover opacity-60 grayscale hover:grayscale-0 transition-all" />
            <div className="p-4 bg-card"><p className="text-[10px] text-muted-foreground uppercase tracking-widest">Referência Visual</p><p className="text-sm font-semibold">Mapa de Calor de Eficiência</p></div>
          </div>
        </motion.aside>
      </div>

      <section className="bg-card rounded-3xl border border-border p-8 shadow-sm space-y-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold flex items-center gap-3"><ArrowRightLeft className="w-6 h-6 text-primary" />Projeções ({predictions[0]?.targetYear ?? "sem série"} a {predictions[predictions.length - 1]?.targetYear ?? "sem série"})</h2>
            <p className="text-muted-foreground">Ensemble validado por backtest temporal na série anual da UF e cultura selecionadas.</p>
          </div>
          <div className="text-right"><p className="text-xs text-muted-foreground uppercase">CAGR Estimado</p><p className="text-xl font-bold text-primary">{formatPercentPtBr(seasonalAnalysis.cagr, 2, { signed: true })} a.a.</p></div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
          <div className="lg:col-span-2 h-[400px]"><PredictionChart data={seriesData} selectedState={selectedState} horizon={4} showPredictions /></div>
          <div className="space-y-6">
            <div className="p-6 rounded-2xl bg-muted/50 border border-border">
              <h4 className="font-bold mb-4 flex items-center gap-2"><BarChart3 className="w-4 h-4" />Variações do Modelo</h4>
              <div className="space-y-4">
                {predictions.map((p: Prediction, i: number) => (
                  <div key={i} className="flex items-center justify-between p-3 bg-card rounded-xl border border-border">
                    <span className="font-bold text-sm">{p.targetYear}</span>
                    <div className="text-right"><div className="text-sm font-mono">{p.predictedValue.toLocaleString('pt-BR')} mil t</div><div className="text-[10px] text-primary">Faixa: {formatNumberPtBr(p.lowerBound, 0)} a {formatNumberPtBr(p.upperBound, 0)} mil t</div></div>
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-primary/5 p-6 rounded-2xl border border-primary/10">
              <p className="text-xs text-primary font-mono mb-2 tracking-tighter uppercase">Equation_Output.log</p>
              <div className="space-y-1">{predictions[0]?.equations.map((eq: string, i: number) => <code key={i} className="block text-[11px] text-primary/80 font-mono">{eq}</code>)}</div>
            </div>
          </div>
        </div>
      </section>

      <footer className="pt-10 text-center space-y-4">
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
