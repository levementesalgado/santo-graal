import { useState, useMemo } from 'preact/hooks';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Download, Search, ArrowUpDown, TrendingUp, TrendingDown } from "lucide-preact";
import { motion, AnimatePresence } from "@/lib/motion";
import type { ConabRecord } from '@/types';
import { springPresets } from "@/lib/motion";
import { calculateEfficiencyMatrix, referenceYear } from '@/lib/analytics';
import { formatNumberPtBr, formatPercentPtBr, variationTone } from '@/lib/format';
import { Minus } from 'lucide-preact';

const COLUMN_LABELS: Record<string, string> = {
  year: "Safra", state: "UF", region: "Região", category: "Categoria", crop: "Produto",
  production: "Produção (mil t)", productivity: "Produtividade (kg/ha)",
  area: "Área (Mil ha)", timestamp: "Sincronização"
};

const regionColors: Record<string, string> = {
  'SUDESTE':      'bg-chart-1/10 text-chart-1 border-chart-1/20',
  'NORTE':        'bg-chart-4/10 text-chart-4 border-chart-4/20',
  'NORDESTE':     'bg-chart-3/10 text-chart-3 border-chart-3/20',
  'CENTRO-OESTE': 'bg-chart-2/10 text-chart-2 border-chart-2/20',
  'SUL':          'bg-chart-5/10 text-chart-5 border-chart-5/20',
};

function renderCellContent(col: string, value: unknown) {
  if (col === 'region')
    return <Badge variant="outline" className={`rounded-md font-sans font-medium ${regionColors[value as string] || ''}`}>{value as string}</Badge>;
  if (col === 'production' || col === 'productivity' || col === 'area')
    return new Intl.NumberFormat('pt-BR').format(value as number);
  if (col === 'timestamp')
    return new Date(value as string).toLocaleDateString('pt-BR');
  return value as string | number;
}

interface DataTableProps {
  data: ConabRecord[];
  columns: string[];
  filterable?: boolean;
  exportable?: boolean;
}

interface SortConfig {
  key: string;
  direction: 'asc' | 'desc';
}

export function DataTable({ data, columns, filterable = true, exportable = true }: DataTableProps) {
  const [search, setSearch] = useState("");
  const [sortConfig, setSortConfig] = useState<SortConfig | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(25);

  const handleSort = (key: string) => {
    setSortConfig(prev =>
      prev?.key === key && prev.direction === 'asc'
        ? { key, direction: 'desc' }
        : { key, direction: 'asc' }
    );
  };

  const filteredData = useMemo(() => {
    let result = [...data];
    if (search) {
      const q = search.toLowerCase();
      result = result.filter(item =>
        item.state.toLowerCase().includes(q) ||
        item.crop.toLowerCase().includes(q) ||
        (item.category ?? '').toLowerCase().includes(q) ||
        item.region.toLowerCase().includes(q) ||
        item.year.toString().includes(q)
      );
    }
    if (sortConfig) {
      result.sort((a, b) => {
        const av = a[sortConfig.key as keyof ConabRecord];
        const bv = b[sortConfig.key as keyof ConabRecord];
        if (av < bv) return sortConfig.direction === 'asc' ? -1 : 1;
        if (av > bv) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }
    return result;
  }, [data, search, sortConfig]);

  const totalPages = Math.ceil(filteredData.length / rowsPerPage);
  const paginatedData = filteredData.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage);

  const exportToCSV = () => {
    const headers = columns.map(c => COLUMN_LABELS[c] || c).join(",");
    const rows = filteredData.map(item => columns.map(c => {
      const val = String(item[c as keyof ConabRecord]);
      return val.includes(',') || val.includes('"') || val.includes('\n')
        ? `"${val.replace(/"/g, '""')}"`
        : val;
    }).join(",")).join("\n");
    const link = document.createElement("a");
    link.setAttribute("href", "data:text/csv;charset=utf-8," + encodeURI(headers + "\n" + rows));
    link.setAttribute("download", `conab_data_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        {filterable && (
          <div className="relative w-full md:w-96 group">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
            <Input placeholder="Pesquisar por UF, categoria, produto ou região..." value={search}
              onInput={(e) => { setSearch((e.target as HTMLInputElement).value); setCurrentPage(1); }}
              className="pl-10 bg-card border-border rounded-xl focus-visible:ring-primary/20" />
          </div>
        )}
        {exportable && (
          <Button variant="outline" onClick={exportToCSV} className="rounded-xl border-border hover:bg-muted gap-2 w-full md:w-auto">
            <Download className="w-4 h-4" /> Exportar CSV
          </Button>
        )}
      </div>

      <div className="overflow-x-auto border border-border rounded-2xl bg-card shadow-sm">
        <Table className="min-w-[780px]">
          <TableHeader className="bg-muted/50">
            <TableRow className="hover:bg-transparent border-border">
              {columns.map(col => (
                <TableHead key={col} className="font-semibold text-foreground cursor-pointer select-none" onClick={() => handleSort(col)}>
                  <div className="flex items-center gap-2">{COLUMN_LABELS[col] || col}<ArrowUpDown className="w-3 h-3 opacity-50" /></div>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            <AnimatePresence mode="wait">
              {paginatedData.map(item => (
                <motion.tr key={item.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }}
                  className="group border-border hover:bg-muted/30 transition-colors">
                  {columns.map(col => (
                    <TableCell key={`${item.id}-${col}`} className="whitespace-nowrap py-3 font-mono text-sm">
                      {renderCellContent(col, item[col as keyof ConabRecord])}
                    </TableCell>
                  ))}
                </motion.tr>
              ))}
            </AnimatePresence>
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 px-2">
        <p className="text-sm text-muted-foreground">
          {filteredData.length === 0
            ? 'Nenhum registro encontrado'
            : `Mostrando ${(currentPage - 1) * rowsPerPage + 1} a ${(currentPage - 1) * rowsPerPage + paginatedData.length} de ${filteredData.length.toLocaleString('pt-BR')} registros`}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" disabled={currentPage === 1} onClick={() => setCurrentPage(p => p - 1)} className="rounded-lg">Anterior</Button>
          <label className="flex items-center gap-1 px-2 text-sm text-muted-foreground">
            Página
            <select aria-label="Página da tabela" value={Math.min(currentPage, totalPages || 1)} onChange={(e) => setCurrentPage(Number((e.target as HTMLSelectElement).value))} className="control-select h-10 w-auto min-w-[4.5rem] pl-3 pr-8 text-sm sm:h-9">
              {Array.from({ length: totalPages || 1 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
            </select>
            de {totalPages || 1}
          </label>
          <label className="flex items-center gap-1 text-sm text-muted-foreground">
            Linhas
            <select aria-label="Linhas por página" value={rowsPerPage} onChange={(e) => { setRowsPerPage(Number((e.target as HTMLSelectElement).value)); setCurrentPage(1); }} className="control-select h-10 w-auto min-w-[4.5rem] pl-3 pr-8 text-sm sm:h-9">
              {[10, 25, 50].map(size => <option key={size} value={size}>{size}</option>)}
            </select>
          </label>
          <Button variant="outline" size="sm" disabled={currentPage >= totalPages} onClick={() => setCurrentPage(p => p + 1)} className="rounded-lg">Próximo</Button>
        </div>
      </div>
    </div>
  );
}

interface MetricsTableProps {
  data: ConabRecord[];
  year?: number;
  crop?: string;
  region?: string;
}

export function MetricsTable({ data, year, crop, region }: MetricsTableProps) {
  const selectedYear = year ?? referenceYear(data);
  const metrics = useMemo(
    () => calculateEfficiencyMatrix(data, selectedYear, crop),
    [data, selectedYear, crop],
  );

  return (
    <div className="min-w-0 max-w-full overflow-x-auto border border-border rounded-2xl bg-card">
      <Table className="min-w-[760px]">
        <caption className="sr-only">UFs do recorte{region && region !== 'TODAS' ? ` da região ${region}` : ' nacional'} em {selectedYear}. A variação é da produtividade ponderada.</caption>
        <TableHeader>
          <TableRow className="border-border">
            <TableHead>Posição</TableHead>
            <TableHead>UF</TableHead>
            <TableHead>Produção em {selectedYear}</TableHead>
            <TableHead>Área em {selectedYear}</TableHead>
            <TableHead>Produtividade ponderada</TableHead>
            <TableHead>Variação da produtividade vs. {selectedYear - 1}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {metrics.map(m => (
            <TableRow key={m.state} className="border-border">
              <TableCell className="font-mono">#{m.rank}</TableCell>
              <TableCell className="font-bold">{m.state}</TableCell>
              <TableCell className="whitespace-nowrap font-mono">{m.totalProduction.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil t</TableCell>
              <TableCell className="whitespace-nowrap font-mono">{m.totalArea.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil ha</TableCell>
              <TableCell className="whitespace-nowrap font-mono">{m.avgProductivity.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} kg/ha</TableCell>
              <TableCell>
                {m.productivityChange === null ? (
                  <Badge variant="outline">Sem ano anterior</Badge>
                ) : variationTone(m.productivityChange, 1) === 'up' ? (
                  <Badge className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 gap-1"><TrendingUp className="w-3 h-3" /> {formatPercentPtBr(m.productivityChange, 1, { signed: true })}</Badge>
                ) : variationTone(m.productivityChange, 1) === 'down' ? (
                  <Badge className="bg-destructive/10 text-destructive border-destructive/20 gap-1"><TrendingDown className="w-3 h-3" /> {formatPercentPtBr(m.productivityChange, 1)}</Badge>
                ) : (
                  <Badge variant="outline" className="gap-1 text-muted-foreground"><Minus className="w-3 h-3" /> {formatPercentPtBr(m.productivityChange, 1)}</Badge>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

interface ComparisonTableProps {
  data: ConabRecord[];
  states: string[];
  years: number[];
}

export function ComparisonTable({ data, states, years }: ComparisonTableProps) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {states.map(state => (
          <div key={state} className="p-4 rounded-2xl border border-border bg-card shadow-sm">
            <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-primary" /> Análise Comparativa: {state}
            </h3>
            <Table>
              <TableHeader>
                <TableRow><TableHead>Ano</TableHead><TableHead>Produtividade</TableHead><TableHead>Área</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {data.filter(d => d.state === state && years.includes(d.year)).map(d => (
                  <TableRow key={d.id}>
                    <TableCell className="font-semibold">{d.year}</TableCell>
                    <TableCell className="font-mono text-primary">{formatNumberPtBr(d.productivity, 0)} kg/ha</TableCell>
                    <TableCell className="font-mono text-muted-foreground">{formatNumberPtBr(d.area, 1)} mil ha</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ))}
      </div>
    </div>
  );
}
