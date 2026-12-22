import type { ConabRecord } from '@/types'

export function ProductOptions({ data, includeAll = false }: { data: ConabRecord[]; includeAll?: boolean }) {
  const byCategory = new Map<string, Map<string, boolean>>()
  data.forEach(record => {
    const category = record.category ?? 'Outros'
    const crops = byCategory.get(category) ?? new Map<string, boolean>()
    crops.set(record.crop, crops.get(record.crop) ?? record.includeInTotals === false)
    byCategory.set(category, crops)
  })
  return (
    <>
      {includeAll && <option value="TODAS">Todas as culturas canônicas</option>}
      {[...byCategory.entries()].sort(([a], [b]) => a.localeCompare(b, 'pt-BR')).map(([category, crops]) => (
        <optgroup key={category} label={category}>
          {[...crops.entries()].sort(([a], [b]) => a.localeCompare(b, 'pt-BR')).map(([crop, derived]) => (
            <option key={crop} value={crop}>{crop}{derived ? ' (forma derivada)' : ''}</option>
          ))}
        </optgroup>
      ))}
    </>
  )
}
