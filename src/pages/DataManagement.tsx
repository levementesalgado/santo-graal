import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle, CheckCircle2, Clock, Database, Download, History,
  Loader2, RefreshCw, Settings, ShieldCheck, Terminal,
} from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DataTable } from '@/components/DataTable'
import { SNAPSHOT_PATH, SQLITE_PATH, snapshotUrl } from '@/api/snapshot'
import { useAllConabData, useConabSnapshot } from '@/hooks/useConabData'
import { validateDataIntegrity } from '@/lib/validation'
import type { ConabRecord } from '@/types'

interface DataLog { time: string; msg: string; type: 'info' | 'success' | 'error' }
const csvCell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`

export default function DataManagement() {
  const [dataLogs, setDataLogs] = useState<DataLog[]>([])
  const queryClient = useQueryClient()
  const { data: liveData = [] as ConabRecord[], isLoading, isError, error } = useAllConabData()
  const { data: snapshot } = useConabSnapshot()
  const validationReport = useMemo(
    () => (liveData.length > 0 ? validateDataIntegrity(liveData) : null),
    [liveData],
  )
  const integrityScore = validationReport
    ? (((validationReport.checkedRecords - validationReport.invalidRecords) / Math.max(validationReport.checkedRecords, 1)) * 100).toFixed(1)
    : '—'
  const generatedAt = snapshot ? new Date(snapshot.generatedAt).toLocaleString('pt-BR') : null
  const coverage = useMemo(() => ({
    years: liveData.length ? `${Math.min(...liveData.map(d => d.year))} a ${Math.max(...liveData.map(d => d.year))}` : '—',
    crops: new Set(liveData.map(d => d.crop)).size,
    states: new Set(liveData.map(d => d.state)).size,
  }), [liveData])

  const addLog = (msg: string, type: DataLog['type'] = 'info') => {
    setDataLogs(prev => [{ time: new Date().toLocaleTimeString('pt-BR'), msg, type }, ...prev].slice(0, 50))
  }

  useEffect(() => {
    if (snapshot) {
      addLog(`Snapshot SQLite carregado: ${snapshot.records.length.toLocaleString('pt-BR')} registros, hash ${snapshot.contentHash.slice(0, 12)}.`, 'success')
    }
  }, [snapshot])

  useEffect(() => {
    if (isError) addLog(error instanceof Error ? error.message : 'Falha ao carregar snapshot.', 'error')
  }, [isError, error])

  const handleExport = () => {
    const csv = [
      'ID,Ano,Safra,Estado,Regiao,Cultura,Producao_mil_t,Produtividade_kg_ha,Area_mil_ha',
      ...liveData.map(record => [
        record.id, record.year, record.season ?? record.year, record.state,
        record.region, record.crop, record.production, record.productivity, record.area,
      ].map(csvCell).join(',')),
    ].join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `conab_export_${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
    addLog('Exportação CSV gerada a partir do snapshot SQLite.', 'success')
    toast.success('CSV exportado!')
  }

  const handleReload = async () => {
    await queryClient.invalidateQueries({ queryKey: ['conab'] })
    addLog('Snapshot recarregado do arquivo estático publicado.', 'info')
    toast.info('Snapshot recarregado.')
  }

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6 animate-in fade-in duration-500">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground">Gerenciamento de Dados</h1>
          <p className="text-muted-foreground">Pipeline CONAB para SQLite em GitHub Actions, com snapshot estático versionado.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Badge variant="outline" className="gap-1.5 font-mono text-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block" />
            {liveData.length.toLocaleString('pt-BR')} registros no snapshot
          </Badge>
          <Button variant="outline" onClick={handleExport} disabled={isLoading || liveData.length === 0}>
            <Download className="mr-2 h-4 w-4" /> Exportar CSV
          </Button>
          <Button asChild variant="outline">
            <a href={snapshotUrl(SNAPSHOT_PATH)} download="conab-snapshot.json">
              <Download className="mr-2 h-4 w-4" /> Baixar JSON
            </a>
          </Button>
          <Button asChild variant="outline">
            <a href={snapshotUrl(SQLITE_PATH)} download="conab.sqlite">
              <Database className="mr-2 h-4 w-4" /> Baixar SQLite
            </a>
          </Button>
          <Button onClick={handleReload}>
            <RefreshCw className="mr-2 h-4 w-4" /> Recarregar snapshot
          </Button>
        </div>
      </header>

      {isError && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          {error instanceof Error ? error.message : 'Falha ao carregar o snapshot SQLite.'}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2 shadow-sm border-muted/50 overflow-hidden">
          <Tabs defaultValue="data" className="w-full">
            <CardHeader className="border-b bg-muted/20">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <TabsList className="grid w-fit grid-cols-2">
                  <TabsTrigger value="data" className="flex items-center gap-2">
                    <Database className="h-4 w-4" /> Base SQLite
                  </TabsTrigger>
                  <TabsTrigger value="validation" className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4" /> Relatório de Saúde
                  </TabsTrigger>
                </TabsList>
                <Badge variant="secondary" className="font-mono">snapshot</Badge>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <TabsContent value="data" className="m-0">
                {isLoading ? (
                  <div className="flex items-center justify-center gap-3 py-16 text-muted-foreground">
                    <Loader2 className="animate-spin" />
                    <span className="text-sm">Carregando snapshot SQLite...</span>
                  </div>
                ) : liveData.length === 0 ? (
                  <div className="py-16 text-center text-sm text-muted-foreground">
                    Nenhum registro disponível no snapshot publicado.
                  </div>
                ) : (
                  <DataTable data={liveData} columns={['year', 'state', 'crop', 'production', 'productivity', 'area']} filterable exportable />
                )}
              </TabsContent>
              <TabsContent value="validation" className="p-6 m-0">
                <div className="space-y-6">
                  <div className="flex items-center gap-4 p-4 rounded-lg bg-primary/5 border border-primary/10">
                    <div className="h-12 w-12 rounded-full bg-primary/20 flex items-center justify-center">
                      <ShieldCheck className="h-6 w-6 text-primary" />
                    </div>
                    <div>
                      <h3 className="font-bold">Registros sem erro de validação</h3>
                      <p className="text-sm text-muted-foreground">{validationReport?.checkedRecords.toLocaleString('pt-BR') ?? 0} registros conferidos, {validationReport?.invalidRecords ?? 0} com erro.</p>
                    </div>
                    <div className="ml-auto text-3xl font-black text-primary">{integrityScore}%</div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Card className="border-dashed">
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm flex items-center gap-2 text-primary">
                          <CheckCircle2 className="h-4 w-4" /> Regras de Validação
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="text-xs space-y-2">
                        <div className="flex justify-between"><span>Produção</span><Badge variant="outline">mil toneladas</Badge></div>
                        <div className="flex justify-between"><span>Produtividade</span><Badge variant="outline">kg/ha</Badge></div>
                        <div className="flex justify-between"><span>Área</span><Badge variant="outline">mil hectares</Badge></div>
                        <div className="flex justify-between"><span>Cobertura</span><Badge variant="outline">{coverage.years}</Badge></div>
                        <div className="flex justify-between"><span>Culturas e UFs</span><Badge variant="outline">{coverage.crops} culturas, {coverage.states} UFs</Badge></div>
                      </CardContent>
                    </Card>
                    <Card className="border-dashed">
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm flex items-center gap-2 text-amber-500">
                          <AlertTriangle className="h-4 w-4" /> Erros e lacunas da fonte
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="text-xs space-y-2">
                        {validationReport?.errors.length ? (
                          validationReport.errors.slice(0, 3).map((message, index) => (
                            <p key={index} className="text-amber-600">{message}</p>
                          ))
                        ) : (
                          <p className="text-muted-foreground">Nenhum erro de validação detectado.</p>
                        )}
                        {validationReport?.warnings.map(message => (
                          <p key={message} className="text-muted-foreground">{message}</p>
                        ))}
                      </CardContent>
                    </Card>
                  </div>
                </div>
              </TabsContent>
            </CardContent>
          </Tabs>
        </Card>

        <div className="flex flex-col gap-6">
          <Card className="shadow-sm border-muted/50">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg flex items-center gap-2">
                <History className="h-5 w-5 text-primary" /> Logs do Snapshot
              </CardTitle>
              <CardDescription>Eventos locais de leitura e exportação</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="bg-muted/30 rounded-lg p-3 font-mono text-[11px] h-[300px] overflow-y-auto space-y-2 border">
                <div className="flex items-center gap-2 text-muted-foreground mb-3">
                  <Terminal className="h-3 w-3" />
                  <span>CONAB → SQLITE → JSON ESTÁTICO</span>
                </div>
                {dataLogs.map((log, index) => (
                  <div key={index} className={`border-l-2 pl-2 ${log.type === 'error' ? 'border-destructive text-destructive' : log.type === 'success' ? 'border-primary text-primary' : 'border-muted-foreground/30 text-foreground/80'}`}>
                    <span className="opacity-50 mr-2">[{log.time}]</span>{log.msg}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-sm border-muted/50">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg flex items-center gap-2">
                <Settings className="h-5 w-5 text-primary" /> Origem e Atualização
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-muted/20 border">
                <div className="flex items-center gap-3">
                  <Clock className="h-5 w-5 text-muted-foreground" />
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider">Snapshot gerado</p>
                    <p className="text-sm font-medium">{generatedAt ?? 'Carregando...'}</p>
                  </div>
                </div>
                <Badge variant="outline">SQLite</Badge>
              </div>
              <div className="space-y-3 text-xs">
                {snapshot?.sources.map(source => (
                  <div key={source.id} className="rounded-lg bg-muted/20 border p-3 space-y-1">
                    <a href={source.url} target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">
                      {source.name}
                    </a>
                    <p className="text-muted-foreground">{source.recordCount.toLocaleString('pt-BR')} registros, {(source.bytes / 1024).toFixed(1)} KiB, coletado em {new Date(source.fetchedAt).toLocaleString('pt-BR')}.</p>
                    <p className="break-all font-mono text-[10px] text-muted-foreground">SHA-256 {source.sha256}</p>
                  </div>
                ))}
              </div>
              {snapshot && (
                <div className="rounded-lg bg-muted/20 border p-3 space-y-1 text-xs">
                  <p className="font-semibold">Hash do conteúdo do snapshot</p>
                  <p className="break-all font-mono text-[10px] text-muted-foreground">{snapshot.contentHash}</p>
                  <p className="text-muted-foreground">Unidades: produção em {snapshot.units.production}, produtividade em {snapshot.units.productivity}, área em {snapshot.units.area}.</p>
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                A atualização roda em GitHub Actions. Se a CONAB falhar, o último snapshot bom continua publicado.
              </p>
              <Button variant="outline" className="w-full text-xs h-8" onClick={handleReload}>
                Recarregar arquivo publicado
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
