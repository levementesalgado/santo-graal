import { useState, useMemo } from 'preact/hooks';
import { motion } from '@/lib/motion';
import { TrendingUp, Map as MapIcon, Zap, BarChart3, Layers, ChevronRight, Activity, Target, Loader2 } from 'lucide-preact';
import { ROUTE_PATHS } from '@/lib/index';
import { TimeSeriesChart, EfficiencyHeatmap, RegionalBarChart } from '@/components/Charts';
import { MetricsCard, AnomalyAlert, InsightCard, RecommendationPanel } from '@/components/Analytics';
import { FilterPanel } from '@/components/Filters';
import { Link } from '@/lib/router';
import { useAllConabData, useFilteredConabData, useAvailableYears, useAvailableStates, useConabSnapshot } from '@/hooks/useConabData';
import { aggregateByYear, analyzeSeasonalTrends, detectAnomalies, recordsForTotals, referenceYear, summarizeRecords } from '@/lib/analytics';
import { formatPercentPtBr } from '@/lib/format';
import type { ConabRecord, ConabFilters } from '@/types';

const Dashboard = () => {
  const [filters, setFilters] = useState<ConabFilters>({
    years: [], states: [], crops: [], categories: [], metric: 'production', minProductivity: 0, comparisonMode: false,
  });

  const { data: allData = [] as ConabRecord[], isLoading: isLoadingAll } = useAllConabData();
  const { data: filteredData = [] as ConabRecord[], isLoading: isLoadingFiltered } = useFilteredConabData(filters);
  const { data: availableYears = [] as number[] } = useAvailableYears();
  const { data: availableStates = [] as string[] } = useAvailableStates();
  const { data: snapshot } = useConabSnapshot();

  const isLoading = isLoadingAll || isLoadingFiltered;
  const hasFilters = filters.years.length > 0 || filters.states.length > 0 || filters.crops.length > 0 || (filters.categories?.length ?? 0) > 0;
  const refYear = useMemo(() => referenceYear(allData), [allData]);
  const activeData: ConabRecord[] = useMemo(() => {
    if (!hasFilters) return allData.filter(d => d.year === refYear);
    if (filters.years.length > 0) return filteredData;
    return filteredData.filter(d => d.year === refYear);
  }, [allData, filteredData, filters.years.length, hasFilters, refYear]);
  const periodLabel = filters.years.length > 0
    ? filters.years.slice().sort((a, b) => a - b).join(', ')
    : String(refYear);

  const stats = useMemo(() => {
    const summary = summarizeRecords(activeData);
    const lastSync = snapshot ? new Date(snapshot.generatedAt).toLocaleString('pt-BR') : '—';
    return { ...summary, lastSync };
  }, [activeData, snapshot]);

  const nationalTrend = useMemo(() => analyzeSeasonalTrends(allData.filter(d => d.year > refYear - 10 && d.year <= refYear)), [allData, refYear]);
  const nationalAnomalies = useMemo(() => detectAnomalies(allData.filter(d => d.year <= refYear)), [allData, refYear]);
  const topCrop = useMemo(() => {
    const totals = new Map<string, number>();
    recordsForTotals(activeData).forEach(d => totals.set(d.crop, (totals.get(d.crop) ?? 0) + d.production));
    return [...totals.entries()].sort((a, b) => b[1] - a[1])[0];
  }, [activeData]);
  const annualCoverage = useMemo(() => aggregateByYear(allData), [allData]);
  const availableCrops = useMemo(() => [...new Set(allData.map(d => d.crop))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [allData]);

  return (
    <div className="min-h-screen bg-background p-6 lg:p-10 space-y-8">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} className="space-y-1">
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground flex items-center gap-3">
            <Activity className="text-primary h-8 w-8" /> Painel de Monitoramento CONAB
          </h1>
          <p className="text-muted-foreground font-medium">Análise de safras e produtividade a partir do snapshot SQLite da CONAB.</p>
        </motion.div>
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
          className="flex items-center gap-3 bg-card p-2 rounded-2xl border border-border shadow-sm">
          <div className="px-4 py-2 border-r border-border">
            <p className="text-xs text-muted-foreground font-bold uppercase tracking-wider">Snapshot gerado</p>
            <p className="text-sm font-mono font-semibold">{isLoading ? '...' : stats.lastSync}</p>
          </div>
          <Link to={ROUTE_PATHS.DATA_MANAGEMENT} className="p-2 hover:bg-muted rounded-xl transition-colors text-primary" title="Gestão de Dados">
            <Layers size={20} />
          </Link>
        </motion.div>
      </header>

      {isLoading && (
        <div className="flex items-center justify-center gap-3 py-12 text-muted-foreground">
          <Loader2 className="animate-spin" /><span className="text-sm font-medium">Carregando dados da CONAB...</span>
        </div>
      )}

      {!isLoading && (
        <>
          <section className="relative z-10">
            <FilterPanel availableYears={availableYears} availableStates={availableStates} availableProducts={snapshot?.products ?? []} availableCrops={availableCrops} onFilterChange={setFilters} />
          </section>

          <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <MetricsCard metric={`Produção em ${periodLabel}`} value={stats.production} unit="mil toneladas" subtitle={`${stats.recordCount} registros, ${stats.cropCount} cultura(s), ${stats.stateCount} UF(s)`} />
            <MetricsCard metric="Produtividade Ponderada" value={stats.productivity} unit="kg/ha" subtitle="Produção dividida pela área do recorte" />
            <MetricsCard metric={`Área em ${periodLabel}`} value={stats.area} unit="mil ha" subtitle="Soma das áreas informadas no recorte" />
            <MetricsCard metric="Estado Líder" value={stats.leaderProduction} subtitle={`Maior produção no recorte: ${stats.leaderState}`} unit="mil t" />
          </section>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} className="xl:col-span-2 space-y-6">
              <div className="bg-card border border-border rounded-3xl p-6 shadow-sm overflow-hidden relative">
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-2"><TrendingUp className="text-chart-1" /><h3 className="text-lg font-bold">Evolução Histórica e Tendências</h3></div>
                  <Link to={ROUTE_PATHS.ANALYTICS} className="text-xs font-bold text-primary flex items-center gap-1 hover:underline">
                    Ver Análise Detalhada <ChevronRight size={14} />
                  </Link>
                </div>
                <div className="h-[400px] w-full"><TimeSeriesChart data={hasFilters ? filteredData : allData} selectedYear={filters.years.length === 1 ? filters.years[0] : undefined} /></div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-card border border-border rounded-3xl p-6 shadow-sm">
                  <div className="flex items-center gap-2 mb-4"><MapIcon className="text-chart-4" /><h3 className="text-lg font-bold">Distribuição Regional</h3></div>
                  <div className="h-[300px]"><RegionalBarChart data={activeData} selectedYear={filters.years.length === 1 ? filters.years[0] : refYear} /></div>
                </div>
                <div className="bg-card border border-border rounded-3xl p-6 shadow-sm flex flex-col">
                  <div className="flex items-center gap-2 mb-4"><Target className="text-accent" /><h3 className="text-lg font-bold">Insights Algorítmicos</h3></div>
                  <div className="flex-1 space-y-4">
                    <InsightCard title="Cobertura do snapshot" description={`${allData.length.toLocaleString('pt-BR')} registros, ${snapshot?.products.length ?? 0} produtos e ${annualCoverage.length} anos. O ano de referência nacional é ${refYear}; anos parciais posteriores não entram na comparação principal.`} technicalNote="Totais gerais usam a forma canônica do algodão. A fonte de inverno salta de 2025 para 2027, sem 2026." icon={BarChart3} />
                    <InsightCard title="Volatilidade nacional" description={`A produção anual agregada variou com RMS de ${formatPercentPtBr(nationalTrend.volatility, 1)} entre anos consecutivos e CAGR de ${formatPercentPtBr(nationalTrend.cagr, 2, { signed: true })} ao ano nos últimos 10 anos até o ano de referência.`} technicalNote={`Cultura líder no recorte: ${topCrop?.[0] ?? 'sem dados'}.`} icon={Zap} />
                  </div>
                </div>
              </div>
            </motion.div>

            <motion.div initial={{ opacity: 0, x: 20 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} className="space-y-6">
              <div className="bg-card border border-border rounded-3xl p-6 shadow-sm h-fit">
                <div className="flex items-center gap-2 mb-4"><TrendingUp className="text-primary" /><h3 className="text-lg font-bold">Matriz de Eficiência (Heatmap)</h3></div>
                <EfficiencyHeatmap data={hasFilters ? filteredData : allData} columns={1} />
              </div>
              <div className="space-y-4">
                <h4 className="text-sm font-bold text-muted-foreground uppercase tracking-widest px-2">Alertas e Recomendações</h4>
                {nationalAnomalies.length > 0 ? (
                  <AnomalyAlert data={nationalAnomalies[nationalAnomalies.length - 1]} />
                ) : (
                  <p className="px-2 text-sm text-muted-foreground">Nenhum ano nacional ficou fora do intervalo interquartil dos resíduos da tendência.</p>
                )}
                {activeData.length > 0 && (
                  <RecommendationPanel title="Leitura do recorte" recommendations={[`Recorte atual: ${periodLabel}, com ${stats.recordCount} registro(s).`, 'Produtividade agregada é ponderada pela área; comparar culturas diferentes exige selecionar uma cultura.', 'Caroço e algodão em caroço ficam fora dos totais gerais para não duplicar a pluma.', `Ano de referência nacional: ${refYear}. Anos parciais posteriores ficam fora dos cards principais.`]} />
                )}
                <div className="p-4 bg-primary/5 rounded-2xl border border-primary/10">
                  <p className="text-xs font-mono text-primary/80 leading-relaxed">* Valores calculados do snapshot SQLite publicado. Produtividade agregada é ponderada pela área.</p>
                </div>
              </div>
              <Link to={ROUTE_PATHS.PREDICTIONS} className="flex items-center justify-between w-full p-6 bg-secondary text-secondary-foreground rounded-3xl hover:opacity-90 transition-all group">
                <div><p className="text-xs font-bold opacity-70 uppercase">Próximo Passo</p><h4 className="text-xl font-bold">Explorar Projeções</h4></div>
                <div className="bg-white/20 p-3 rounded-full group-hover:translate-x-1 transition-transform"><ChevronRight /></div>
              </Link>
            </motion.div>
          </div>
        </>
      )}
    </div>
  );
};

export default Dashboard;
