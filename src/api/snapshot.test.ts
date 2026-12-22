import { describe, expect, it, vi } from 'vitest'
import { fetchConabSnapshot } from './snapshot'

const valid = {
  schemaVersion: 1,
  generatedAt: '2026-12-21T00:00:00Z',
  contentHash: 'abc',
  units: { production: 'mil toneladas', productivity: 'kg/ha', area: 'mil hectares' },
  sources: [],
  records: [{
    id: 'conab-soja-MT-2026', year: 2026, season: '2026/27', state: 'MT',
    region: 'CENTRO-OESTE', crop: 'Soja', production: 3500,
    productivity: 3500, area: 1000, timestamp: '2026-12-21T00:00:00Z',
    sourceId: 'graos',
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
