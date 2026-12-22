import { useMemo, useState } from 'preact/hooks';
import { motion, AnimatePresence } from '@/lib/motion';
import {
  MapPin,
  TrendingUp,
  Award,
  Zap,
  Calculator,
  Info,
  Filter,
  BarChart3,
  Loader2
} from 'lucide-preact';
import {
  calculateEfficiencyMatrix,
  generateRegionalRecommendations,
  referenceYear
} from '@/lib/analytics';
import {
  RegionalBarChart,
  ProductivityScatter,
  EfficiencyHeatmap
} from '@/components/Charts';
import { MetricsTable } from '@/components/DataTable';
import { ProductOptions } from '@/components/ProductOptions';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAllConabData } from '@/hooks/useConabData';
import type { ConabRecord, EfficiencyEntry } from '@/types';
import { formatNumberPtBr } from '@/lib/format';

const springProps = {
  type: "spring" as const,
  stiffness: 300,
  damping: 30
};

export default function Regional() {
  const [selectedRegion, setSelectedRegion] = useState<string>('TODAS');
  const [selectedState, setSelectedState] = useState<string | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [selectedCrop, setSelectedCrop] = useState<string>('TODAS');

  const { data: allData = [] as ConabRecord[], isLoading } = useAllConabData();

  const refYear = useMemo(() => referenceYear(allData), [allData]);
  const availableYears = useMemo(() => [...new Set(allData.map(d => d.year))].sort((a, b) => b - a), [allData]);
  const effectiveYear = selectedYear ?? refYear;
  const cropFilter = selectedCrop === 'TODAS' ? undefined : selectedCrop;
  const scopedData = useMemo(
    () => allData.filter(d =>
      (!cropFilter || d.crop === cropFilter) &&
      (selectedRegion === 'TODAS' || d.region === selectedRegion),
    ),
    [allData, cropFilter, selectedRegion],
  );
  const efficiencyMatrix: EfficiencyEntry[] = useMemo(
    () => calculateEfficiencyMatrix(scopedData, effectiveYear, cropFilter),
    [scopedData, effectiveYear, cropFilter],
  );

  const regions: string[] = ['TODAS', 'NORTE', 'NORDESTE', 'CENTRO-OESTE', 'SUDESTE', 'SUL'];

  const filteredMatrix: EfficiencyEntry[] = useMemo(() => {
    if (selectedRegion === 'TODAS') return efficiencyMatrix;
    return efficiencyMatrix.filter((item: EfficiencyEntry) => item.region === selectedRegion);
  }, [selectedRegion, efficiencyMatrix]);

  const activeStateData: EfficiencyEntry | undefined = useMemo(() => {
    if (!selectedState) return undefined;
    return efficiencyMatrix.find((s: EfficiencyEntry) => s.state === selectedState);
  }, [selectedState, efficiencyMatrix]);

  const recommendations: string[] = useMemo(() => {
    if (!selectedState) return [];
    return generateRegionalRecommendations(selectedState, scopedData, cropFilter, effectiveYear);
  }, [selectedState, scopedData, cropFilter, effectiveYear]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-3 py-24 text-muted-foreground">
        <Loader2 className="animate-spin" />
        <span className="text-sm font-medium">Carregando análise regional...</span>
      </div>
    );
  }

  return (
    <div className="page-shell">
      <header className="space-y-3">
        <div>
          <motion.h1
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            className="page-title"
          >
            Análise Regional
          </motion.h1>
          <p className="page-subtitle">
            Escolha ano, produto e região. Clique numa UF para abrir a ficha.
          </p>
        </div>

        <div className="control-bar">
          <label className="control-field min-w-[112px]">
            <span className="control-label">Ano</span>
            <select value={effectiveYear} onChange={e => setSelectedYear(Number((e.target as HTMLSelectElement).value))} className="control-select">
              {availableYears.map(year => <option key={year} value={year}>{year}{year > refYear ? ' (parcial)' : ''}</option>)}
            </select>
          </label>
          <label className="control-field min-w-[180px] flex-1">
            <span className="control-label">Cultura</span>
            <select value={selectedCrop} onChange={e => setSelectedCrop((e.target as HTMLSelectElement).value)} className="control-select">
              <ProductOptions data={allData} includeAll />
            </select>
          </label>
          {regions.map((region) => (
            <button
              key={region}
              type="button"
              aria-pressed={selectedRegion === region}
              onClick={() => setSelectedRegion(region)}
              className={`control-chip ${
                selectedRegion === region
                ? 'border-primary bg-primary text-primary-foreground shadow-[0_6px_18px_rgb(0_0_0/0.22)]'
                : 'border-border bg-background/70 text-muted-foreground hover:border-primary/50 hover:text-foreground active:bg-muted'
              }`}
            >
              {region}
            </button>
          ))}
        </div>
      </header>

      <section className="kpi-grid" aria-label="UFs com maior produtividade">
        <AnimatePresence mode="popLayout">
          {filteredMatrix.slice(0, 4).map((item, idx) => (
            <motion.div
              key={item.state}
              layout
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.1, ...springProps }}
            >
              <Card
                className={`cursor-pointer border-2 p-4 transition-colors ${
                  selectedState === item.state ? 'border-primary ring-2 ring-primary/10 bg-primary/5' : 'border-border/50'
                }`}
                onClick={() => setSelectedState(item.state)}
              >
                <div className="flex justify-between items-start mb-4">
                  <div className="p-2 bg-background rounded-lg shadow-inner">
                    <MapPin className="w-5 h-5 text-primary" />
                  </div>
                  <Badge variant={item.efficiencyIndex > 1 ? 'default' : 'secondary'}>
                    Rank #{item.rank}
                  </Badge>
                </div>
                <h3 className="text-lg font-bold">{item.state}</h3>
                <p className="text-xs text-muted-foreground mb-4">{item.region}</p>

                <div className="space-y-3">
                  <div className="flex items-end justify-between gap-3">
                    <span className="min-w-0 text-xs text-muted-foreground">Produtividade ponderada em {effectiveYear}</span>
                    <span className="numeric shrink-0 whitespace-nowrap text-right font-bold">{formatNumberPtBr(item.avgProductivity, 0)} <small className="font-sans text-[10px]">kg/ha</small></span>
                  </div>
                  <div className="w-full bg-muted rounded-full h-1.5">
                    <div
                      className="bg-primary h-1.5 rounded-full"
                      style={{ width: `${Math.min(100, (item.efficiencyIndex / 2) * 100)}%` }}
                    />
                  </div>
                </div>
              </Card>
            </motion.div>
          ))}
        </AnimatePresence>
      </section>

      <div className="chart-grid">
        <div className="space-y-4 xl:col-span-8">
          <Tabs defaultValue="comparison" className="w-full">
            <div className="flex items-center justify-between mb-4">
              <TabsList className="max-w-full overflow-x-auto bg-muted/50 p-1">
                <TabsTrigger value="comparison" className="gap-2">
                  <BarChart3 className="w-4 h-4" /> Produção por UF
                </TabsTrigger>
                <TabsTrigger value="efficiency" className="gap-2">
                  <Zap className="w-4 h-4" /> Área e produtividade
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="comparison" className="mt-0">
              <div className="min-w-0 overflow-hidden">
                <div className="flex items-center gap-2 mb-6">
                  <TrendingUp className="w-5 h-5 text-primary" />
                  <h2 className="text-xl font-bold">Produção por UF</h2>
                </div>
                <div className="w-full min-w-0">
                  <RegionalBarChart data={scopedData} selectedYear={effectiveYear} />
                </div>
              </div>
            </TabsContent>

            <TabsContent value="efficiency" className="mt-0">
              <div className="min-w-0">
                <div className="w-full min-w-0">
                  <ProductivityScatter data={scopedData} />
                </div>
              </div>
            </TabsContent>
          </Tabs>

          <Card className="panel">
            <div className="mb-3 flex items-center gap-2">
              <Info className="w-5 h-5 text-primary" />
              <h2 className="text-xl font-bold">Tabela por UF</h2>
            </div>
            <MetricsTable data={scopedData} year={effectiveYear} crop={cropFilter} region={selectedRegion} />
          </Card>
        </div>

        <div className="space-y-4 xl:col-span-4">
          <AnimatePresence mode="wait">
            {activeStateData ? (
              <motion.div
                key={activeStateData.state}
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="space-y-6"
              >
                <Card className="panel border-primary/30 bg-primary/5">
                  <div className="flex items-center gap-2 mb-4">
                    <Award className="w-6 h-6 text-primary" />
                    <h2 className="text-xl font-bold text-primary">Ficha da UF: {activeStateData.state}</h2>
                  </div>

                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="p-3 bg-background rounded-lg border border-border/50">
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Eficiência Relativa</p>
                        <p className="numeric text-lg font-bold">{formatNumberPtBr(activeStateData.efficiencyIndex, 2)}x</p>
                      </div>
                      <div className="p-3 bg-background rounded-lg border border-border/50">
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Anomalias</p>
                        <p className="numeric text-lg font-bold">{activeStateData.anomaliesDetected}</p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <h3 className="text-sm font-bold flex items-center gap-2">
                        <Calculator className="w-4 h-4" /> Diagnóstico Técnico
                      </h3>
                      {recommendations.map((rec, i) => (
                        <motion.div
                          key={i}
                          initial={{ x: 20, opacity: 0 }}
                          animate={{ x: 0, opacity: 1 }}
                          transition={{ delay: i * 0.1 }}
                          className="text-xs p-3 bg-background rounded-lg border-l-4 border-primary shadow-sm leading-relaxed"
                        >
                          {rec}
                        </motion.div>
                      ))}
                    </div>

                    <div className="mt-6 p-4 bg-secondary/10 rounded-xl border border-secondary/20">
                      <h4 className="text-[10px] font-bold uppercase text-secondary mb-2 tracking-widest">Modelo Matemático Aplicado</h4>
                      <div className="space-y-1 font-mono text-[11px] text-secondary">
                        <p>Produtividade ponderada = produção / área x 1000</p>
                        <p>Índice relativo = produtividade da UF / produtividade nacional ponderada</p>
                        <p className="text-muted-foreground italic mt-2">Mesmo ano e mesmo recorte de cultura nos dois lados.</p>
                      </div>
                    </div>
                  </div>
                </Card>

              </motion.div>
            ) : (
              <Card className="panel flex flex-col items-center justify-center space-y-3 border-dashed py-10 text-center">
                <div className="p-4 bg-muted rounded-full">
                  <Filter className="w-8 h-8 text-muted-foreground" />
                </div>
                <div>
                  <h3 className="font-bold">Selecione um Estado</h3>
                  <p className="text-sm text-muted-foreground">Clique numa UF acima.</p>
                </div>
              </Card>
            )}
          </AnimatePresence>
        </div>
      </div>

      <Card className="panel">
        <div className="mb-4 flex flex-col justify-between gap-3 md:flex-row md:items-center">
          <div className="space-y-1">
            <h2 className="text-2xl font-bold">Eficiência por UF e ano</h2>
            <p className="text-muted-foreground text-sm">Produtividade ponderada histórica por UF, no mesmo recorte de cultura e região.</p>
          </div>
          <div className="flex gap-4 items-center">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded bg-red-500" />
              <span className="text-[10px] text-muted-foreground">Baixa</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded bg-yellow-500" />
              <span className="text-[10px] text-muted-foreground">Média</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded bg-green-500" />
              <span className="text-[10px] text-muted-foreground">Alta</span>
            </div>
          </div>
        </div>

        <div className="w-full min-w-0 max-w-full bg-card/50 rounded-xl">
          <EfficiencyHeatmap data={scopedData} />
        </div>
      </Card>
    </div>
  );
}
