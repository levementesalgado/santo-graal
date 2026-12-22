import { useState, useCallback } from 'preact/hooks';
import { Filter, X, Calendar, MapPin, TrendingUp, Layers, Sprout, ChevronDown } from 'lucide-preact';
import { motion } from '@/lib/motion';
import type { ConabFilters, ConabProduct } from '@/types';
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

interface FilterPanelProps {
  onFilterChange: (filters: ConabFilters) => void;
  availableYears: number[];
  availableStates: string[];
  availableProducts?: ConabProduct[];
  availableCrops?: string[];
  resultCount?: number;
  resultNote?: string;
  value?: ConabFilters;
}

export function FilterPanel({ onFilterChange, availableYears, availableStates, availableProducts = [], availableCrops = [], resultCount, resultNote, value }: FilterPanelProps) {
  const [internalFilters, setInternalFilters] = useState<ConabFilters>(value ?? {
    years: [],
    states: [],
    crops: [],
    categories: [],
    metric: 'production',
    minProductivity: 0,
    comparisonMode: false,
  });
  const filters = value ?? internalFilters;
  const setFilters = setInternalFilters;
  const [open, setOpen] = useState(false);
  const [cropSearch, setCropSearch] = useState('');
  const categories = [...new Set(availableProducts.map(product => product.category))].sort();
  const activeCount = filters.years.length + filters.states.length + filters.crops.length + (filters.categories?.length ?? 0) + (filters.minProductivity > 0 ? 1 : 0);

  const handleUpdate = useCallback((updates: Partial<ConabFilters>) => {
    const newFilters = { ...filters, ...updates };
    setFilters(newFilters);
    onFilterChange(newFilters);
  }, [filters, onFilterChange]);

  const resetFilters = () => {
    const reset: ConabFilters = {
      years: [], states: [], crops: [], categories: [],
      metric: 'production', minProductivity: 0, comparisonMode: false,
    };
    setFilters(reset);
    onFilterChange(reset);
  };

  return (
    <div className="w-full overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open}
          className="flex min-h-11 min-w-0 basis-full cursor-pointer sm:basis-auto sm:flex-1 items-center gap-2 rounded-xl px-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:bg-muted">
          <Filter className="h-4 w-4 shrink-0 text-primary" />
          <span className="shrink-0 text-sm font-semibold">Filtros</span>
          <span className="min-w-0 truncate text-xs text-muted-foreground">
            {activeCount > 0 ? `${activeCount} seleção(ões) ativa(s)` : 'Todos os produtos, anos e UFs'}
          </span>
          <ChevronDown className={cn("ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
        </button>
        {resultCount !== undefined && <span className="numeric min-w-0 flex-1 text-xs text-muted-foreground sm:flex-none">{`${resultCount.toLocaleString('pt-BR')} registros no recorte${resultNote ? ` (${resultNote})` : ''}`}</span>}
        <Button variant="outline" size="sm" onClick={resetFilters} className="px-3.5 text-xs text-muted-foreground hover:text-foreground">
          Resetar
        </Button>
      </div>

      {activeCount > 0 && (
        <div className="flex flex-wrap gap-2 border-t border-border px-4 py-3" aria-label="Filtros ativos">
          {(filters.categories ?? []).map(value => <FilterChip key={`cat-${value}`} label={value} onRemove={() => handleUpdate({ categories: (filters.categories ?? []).filter(item => item !== value) })} />)}
          {filters.crops.map(value => <FilterChip key={`crop-${value}`} label={value} onRemove={() => handleUpdate({ crops: filters.crops.filter(item => item !== value) })} />)}
          {filters.years.map(value => <FilterChip key={`year-${value}`} label={String(value)} onRemove={() => handleUpdate({ years: filters.years.filter(item => item !== value) })} />)}
          {filters.states.map(value => <FilterChip key={`state-${value}`} label={value} onRemove={() => handleUpdate({ states: filters.states.filter(item => item !== value) })} />)}
          {filters.minProductivity > 0 && <FilterChip label={`Produtividade acima de ${filters.minProductivity.toLocaleString('pt-BR')} kg/ha`} onRemove={() => handleUpdate({ minProductivity: 0 })} />}
        </div>
      )}

      {open && (
        <div className="grid gap-4 border-t border-border bg-muted/10 p-4 md:grid-cols-2 xl:grid-cols-12">
          <section className="min-w-0 xl:col-span-4">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-medium"><Sprout className="h-4 w-4 text-accent" />Produto</h3>
            <input value={cropSearch} onInput={e => setCropSearch((e.target as HTMLInputElement).value)} placeholder="Buscar produto" className="mb-2 h-11 w-full rounded-xl border border-border bg-background px-3.5 text-sm font-medium shadow-[inset_0_1px_0_rgb(255_255_255/0.05)] outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/70 sm:h-10" />
            <CheckboxSelector options={availableCrops.filter(crop => crop.toLocaleLowerCase('pt-BR').includes(cropSearch.toLocaleLowerCase('pt-BR')))} selected={filters.crops} onChange={(crops) => handleUpdate({ crops })} />
            <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">Sem seleção, todos os produtos entram. Formas derivadas do algodão só entram nos totais quando selecionadas sem a pluma.</p>
          </section>
          <section className="min-w-0 xl:col-span-2">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-medium"><Layers className="h-4 w-4 text-primary" />Categoria</h3>
            <CheckboxSelector options={categories} selected={filters.categories ?? []} onChange={(categories) => handleUpdate({ categories })} />
          </section>
          <section className="min-w-0 xl:col-span-2">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-medium"><Calendar className="h-4 w-4 text-accent" />Ano</h3>
            <YearSelector years={availableYears} selected={filters.years} onChange={(y) => handleUpdate({ years: y })} />
          </section>
          <section className="min-w-0 xl:col-span-2">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-medium"><MapPin className="h-4 w-4 text-primary" />UF</h3>
            <StateSelector states={availableStates} selected={filters.states} onChange={(s) => handleUpdate({ states: s })} />
          </section>
          <section className="min-w-0 xl:col-span-2">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-medium"><TrendingUp className="h-4 w-4 text-secondary" />Produtividade mínima</h3>
            <RangeFilter value={filters.minProductivity} onChange={(v) => handleUpdate({ minProductivity: v })} />
          </section>
        </div>
      )}
    </div>
  );
}

function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button type="button" onClick={onRemove} className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-primary/35 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-foreground transition-[background-color,border-color,transform] hover:border-primary/60 hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98]" aria-label={`Remover filtro ${label}`}>
      {label}<X className="h-3.5 w-3.5 shrink-0" />
    </button>
  );
}

interface YearSelectorProps {
  years: number[];
  selected: number[];
  onChange: (years: number[]) => void;
}

export function YearSelector({ years, selected, onChange }: YearSelectorProps) {
  return (
    <div className="grid max-h-40 grid-cols-3 gap-1.5 overflow-y-auto pr-1">
      {[...years].sort((a, b) => b - a).map(year => (
        <button key={year} onClick={() => {
          const next = selected.includes(year) ? selected.filter(y => y !== year) : [...selected, year];
          onChange(next);
        }} className={cn("min-h-10 cursor-pointer rounded-lg px-2 py-2 text-xs font-mono font-semibold transition-[background-color,border-color,color,transform] duration-150 border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] sm:min-h-9",
          selected.includes(year) ? "bg-accent text-accent-foreground border-accent shadow-sm" : "bg-background/70 hover:border-primary/50 hover:bg-muted hover:text-foreground border-border text-muted-foreground")}>
          {year}
        </button>
      ))}
    </div>
  );
}

interface StateSelectorProps {
  states: string[];
  selected: string[];
  onChange: (states: string[]) => void;
}

export function StateSelector({ states, selected, onChange }: StateSelectorProps) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-1.5 mb-2">
        {selected.map(s => (
          <Badge key={s} variant="outline" className="gap-1 pl-2 pr-1 py-0.5 text-[10px] rounded-full bg-primary/5 border-primary/20">
            {s}<X className="w-3 h-3 cursor-pointer hover:text-destructive" onClick={() => onChange(selected.filter(x => x !== s))} />
          </Badge>
        ))}
      </div>
      <ScrollArea className="h-40 pr-2">
        <div className="space-y-1">
          {states.map(state => (
            <div key={state} className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 transition-colors hover:bg-muted/60 active:bg-muted sm:min-h-9"
              onClick={() => onChange(selected.includes(state) ? selected.filter(s => s !== state) : [...selected, state])}>
              <Checkbox id={`state-${state}`} checked={selected.includes(state)} onCheckedChange={() => {}}
                className="rounded-sm border-primary/50 data-[state=checked]:bg-primary" />
              <label className="text-xs font-medium leading-none cursor-pointer">{state}</label>
            </div>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}

interface RangeFilterProps {
  value: number;
  onChange: (value: number) => void;
}

export function RangeFilter({ value, onChange }: RangeFilterProps) {
  return (
    <div className="space-y-4 pt-2">
      <div className="flex items-center justify-between">
        <Label className="text-[11px] text-muted-foreground uppercase tracking-wider font-bold">Limiar de Produtividade</Label>
        <span className="text-[11px] font-mono font-bold text-primary">{value.toLocaleString('pt-BR')} kg/ha</span>
      </div>
      <Slider value={[value]} max={100000} step={1000} onValueChange={(v) => onChange(v[0])}
        className="min-h-11 w-full cursor-pointer accent-primary [&_[role=slider]]:bg-primary [&_[role=slider]]:border-primary [&_[role=slider]]:h-6 [&_[role=slider]]:w-6 sm:min-h-8" />
      <div className="flex justify-between text-[9px] text-muted-foreground font-mono"><span>0</span><span>50 mil</span><span>100 mil</span></div>
    </div>
  );
}


interface CheckboxSelectorProps {
  options: string[];
  selected: string[];
  onChange: (selected: string[]) => void;
}

export function CheckboxSelector({ options, selected, onChange }: CheckboxSelectorProps) {
  return (
    <ScrollArea className="h-40 pr-2">
      <div className="space-y-1">
        {options.map(option => (
          <div key={option} className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 transition-colors hover:bg-muted/60 active:bg-muted sm:min-h-9"
            onClick={() => onChange(selected.includes(option) ? selected.filter(item => item !== option) : [...selected, option])}>
            <Checkbox id={`filter-${option}`} checked={selected.includes(option)} onCheckedChange={() => {}}
              className="rounded-sm border-primary/50 data-[state=checked]:bg-primary" />
            <label className="text-xs font-medium leading-none cursor-pointer">{option}</label>
          </div>
        ))}
      </div>
    </ScrollArea>
  );
}
