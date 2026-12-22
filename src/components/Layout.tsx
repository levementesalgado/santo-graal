import type { ComponentType, ComponentChildren } from 'preact';
import { useState, useEffect, useRef } from 'preact/hooks';
import { NavLink, useLocation } from '@/lib/router';
import { motion, AnimatePresence } from '@/lib/motion';
import {
  LayoutDashboard, BarChart3, Map, BrainCircuit, Database,
  Menu, X, Cpu, Terminal, Layers
} from 'lucide-preact';
import { ROUTE_PATHS } from '@/lib/index';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useConabSnapshot } from '@/hooks/useConabData';

interface NavItem {
  path: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { path: ROUTE_PATHS.DASHBOARD,       label: 'Visão Geral',       icon: LayoutDashboard },
  { path: ROUTE_PATHS.ANALYTICS,       label: 'Análise Avançada',  icon: BarChart3       },
  { path: ROUTE_PATHS.REGIONAL,        label: 'Análise Regional',  icon: Map             },
  { path: ROUTE_PATHS.PREDICTIONS,     label: 'Modelos Preditivos',icon: BrainCircuit    },
  { path: ROUTE_PATHS.DATA_MANAGEMENT, label: 'Gestão de Dados',   icon: Database        },
];

interface LayoutProps {
  children: ComponentChildren;
}

export function Layout({ children }: LayoutProps) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(0);
  const headerRef = useRef<HTMLHeadElement>(null);
  const location = useLocation();
  const { data: snapshot } = useConabSnapshot();

  useEffect(() => {
    const updateHeight = () => { if (headerRef.current) setHeaderHeight(headerRef.current.offsetHeight); };
    updateHeight();
    window.addEventListener('resize', updateHeight);
    return () => window.removeEventListener('resize', updateHeight);
  }, []);

  useEffect(() => { setIsMobileMenuOpen(false); }, [location.pathname]);

  return (
    <div className="min-h-screen bg-background flex flex-col font-sans">
      {/* Desktop sidebar */}
      <aside className="fixed left-0 top-0 h-full w-56 bg-sidebar border-r border-sidebar-border hidden lg:flex flex-col z-40">
        <div className="p-4 flex items-center gap-3">
          <div className="w-10 h-10 bg-primary rounded-xl flex items-center justify-center shadow-lg shadow-primary/20">
            <Cpu className="text-primary-foreground w-6 h-6" />
          </div>
          <div className="flex flex-col">
            <span className="font-bold text-sidebar-foreground leading-tight text-lg">AgroPrecision</span>
            <span className="text-[10px] font-mono text-muted-foreground uppercase tracking-widest">Snapshot CONAB em SQLite</span>
          </div>
        </div>

        <nav className="flex-1 px-3 py-3 space-y-1">
          {NAV_ITEMS.map(item => (
            <NavLink key={item.path} to={item.path}
              className={({ isActive }: { isActive: boolean }) => cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all duration-200",
                isActive
                  ? "bg-primary text-primary-foreground shadow-md shadow-primary/10"
                  : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              )}>
              <item.icon className="w-5 h-5" />
              <span className="font-medium">{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="p-4 mt-auto border-t border-sidebar-border">
          <div className="bg-muted/50 rounded-2xl p-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center">
                <Layers className="w-4 h-4 text-secondary-foreground" />
              </div>
              <div className="flex flex-col">
                <span className="text-xs font-semibold">Snapshot publicado</span>
                <span className="whitespace-nowrap text-[10px] text-primary">
                  {snapshot ? `${snapshot.records.length.toLocaleString('pt-BR')} registros` : 'Carregando dados'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="lg:pl-56 flex flex-col min-h-screen">
        <header ref={headerRef} className="sticky top-0 z-30 w-full border-b border-border bg-background/80 backdrop-blur-md">
          <div className="flex h-14 items-center justify-between px-4 lg:px-6">
            <div className="flex items-center gap-4 flex-1">
              <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setIsMobileMenuOpen(true)}>
                <Menu className="w-6 h-6" />
              </Button>
              <div className="hidden md:block text-sm text-muted-foreground">
                {snapshot
                  ? `${snapshot.records.length.toLocaleString('pt-BR')} registros da CONAB, snapshot de ${new Date(snapshot.generatedAt).toLocaleString('pt-BR')}`
                  : 'Carregando snapshot da CONAB'}
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-4 lg:p-6" style={{ minHeight: `calc(100vh - ${headerHeight}px)` }}>
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: "easeOut" }}>
            {children}
          </motion.div>
        </main>

        <footer className="border-t border-border bg-muted/10 px-4 py-5 lg:px-6">
          <div className="flex flex-col md:flex-row justify-between items-center gap-6">
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-primary" />
                <span className="font-mono text-xs font-medium">SANTO_GRAAL_SNAPSHOT_SQLITE</span>
              </div>
              <p className="text-xs text-muted-foreground max-w-sm">
                Dados oficiais da CONAB em snapshot SQLite.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-8 text-xs font-mono">
              <div className="flex flex-col gap-1"><span className="text-muted-foreground uppercase">Registros</span><span className="font-bold">{snapshot?.records.length.toLocaleString('pt-BR') ?? '—'}</span></div>
              <div className="flex flex-col gap-1"><span className="text-muted-foreground uppercase">Hash do conteúdo</span><span className="font-bold">{snapshot ? snapshot.contentHash.slice(0, 12) : '—'}</span></div>
              <div className="flex flex-col gap-1"><span className="text-muted-foreground uppercase">Snapshot gerado</span><span className="font-bold">{snapshot ? new Date(snapshot.generatedAt).toLocaleString('pt-BR') : '—'}</span></div>
            </div>
          </div>
          <div className="mt-4 pt-4 border-t border-border flex flex-col sm:flex-row justify-between items-center gap-4">
            <span className="text-xs text-muted-foreground font-medium">Fonte dos dados: CONAB. Snapshot SQLite publicado por GitHub Actions.</span>
            <NavLink to={ROUTE_PATHS.DATA_MANAGEMENT} className="text-xs text-muted-foreground hover:text-primary transition-colors">
              Fontes, hash e downloads
            </NavLink>
          </div>
        </footer>
      </div>

      {/* Mobile menu */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 lg:hidden"
              onClick={() => setIsMobileMenuOpen(false)} />
            <motion.div initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="fixed left-0 top-0 bottom-0 w-[280px] bg-sidebar border-r border-sidebar-border z-50 lg:hidden p-6 flex flex-col shadow-2xl">
              <div className="flex items-center justify-between mb-8">
                <div className="flex items-center gap-2"><Cpu className="text-primary w-6 h-6" /><span className="font-bold text-lg">AgroPrecision</span></div>
                <Button variant="ghost" size="icon" onClick={() => setIsMobileMenuOpen(false)}><X className="w-6 h-6" /></Button>
              </div>
              <nav className="flex-1 space-y-2">
                {NAV_ITEMS.map(item => (
                  <NavLink key={item.path} to={item.path}
                    className={({ isActive }: { isActive: boolean }) => cn("flex min-h-12 items-center gap-3 rounded-2xl border px-4 py-3 transition-[background-color,border-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.99]",
                      isActive ? "border-primary bg-primary text-primary-foreground shadow-[0_8px_22px_rgb(0_0_0/0.24)]" : "border-transparent text-sidebar-foreground hover:border-sidebar-border hover:bg-sidebar-accent active:bg-sidebar-accent")}>
                    <item.icon className="w-6 h-6" /><span className="font-semibold">{item.label}</span>
                  </NavLink>
                ))}
              </nav>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
