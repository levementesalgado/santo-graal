import { describe, expect, it, vi } from 'vitest'
import { fetchConabSnapshot } from './snapshot'

const valid = {
  schemaVersion: 2,
  generatedAt: '2026-12-21T00:00:00Z',
  contentHash: 'abc',
  units: { production: 'mil toneladas', productivity: 'kg/ha', area: 'mil hectares' },
  sources: [],
  products: [{
    id: '4744', name: 'Soja', category: 'Grãos e fibras',
    aggregationGroup: 'soja', includeInTotals: true, sourceId: 'graos',
    note: '', recordCount: 1, firstYear: 2026, lastYear: 2026, stateCount: 1,
  }],
  records: [{
    id: 'conab-graos-4744-MT-2026', year: 2026, season: '2026/27', state: 'MT',
    region: 'CENTRO-OESTE', crop: 'Soja', production: 3500,
    productivity: 3500, area: 1000, timestamp: '2026-12-21T00:00:00Z',
    sourceId: 'graos', productId: '4744', category: 'Grãos e fibras',
    aggregationGroup: 'soja', includeInTotals: true,
  }],
}

describe('snapshot estático CONAB', () => {
  it('carrega e valida o snapshot', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify(valid), { status: 200 }))
    await expect(fetchConabSnapshot(fetcher as typeof fetch)).resolves.toEqual(valid)
    expect(fetcher).toHaveBeenCalledWith(
      expect.stringContaining('data/conab-snapshot.json'),
      expect.anything(),
    )
  })

  it('falha de forma explícita quando o snapshot some', async () => {
    const fetcher = vi.fn(async () => new Response('não encontrado', { status: 404 }))
    await expect(fetchConabSnapshot(fetcher as typeof fetch)).rejects.toThrow('HTTP 404')
  })

  it('rejeita esquema incompatível', async () => {
    const fetcher = vi.fn(async () => new Response(
      JSON.stringify({ ...valid, schemaVersion: 99 }),
      { status: 200 },
    ))
    await expect(fetchConabSnapshot(fetcher as typeof fetch)).rejects.toThrow('inválido')
  })
})
