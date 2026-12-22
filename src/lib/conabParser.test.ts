import { describe, expect, it } from 'vitest'
import { CROPS, parseCafeFormat, parseConabCrop, parseGraosFormat } from './conabParser'

const now = new Date('2026-12-21T23:30:00.000Z')
const header =
  'ano_agricola;dsc_safra_previsao;uf;produto;id_produto;area_plantada_mil_ha;producao_mil_t;produtividade_mil_ha_mil_t'
const cafe = CROPS.find(crop => crop.id === 'cafe')!
const soja = CROPS.find(crop => crop.id === '4744')!
const milho = CROPS.find(crop => crop.id === '4742')!

describe('parser CONAB de café', () => {
  it('usa o esquema real e normaliza para mil toneladas e kg/ha', () => {
    const raw = [
      header,
      '2026;UNICA;MG;CAFE;7498;1135926;34962.7;30.8',
      '2026;UNICA;ES;CAFE;7090;269449;12131;45',
      '2026;UNICA;RO;CAFE;7090;43155;2876.3;66.6',
      '2026;UNICA;NI;CAFE;7498;2869;33.7;11.7',
    ].join('\n')

    const records = parseCafeFormat(raw, cafe, { now })
    expect(records).toHaveLength(3)
    expect(records.find(record => record.state === 'MG')).toMatchObject({
      crop: 'Café Arábica',
      production: 2097.76,
      productivity: 1848,
      area: 1135.93,
      season: '2026',
      sourceId: 'cafe',
    })
    expect(records.find(record => record.state === 'ES')?.crop).toBe('Café Conillon')
    expect(records.find(record => record.state === 'RO')?.crop).toBe('Café Robusta')
  })

  it('falha com cabeçalho inesperado', () => {
    expect(() => parseCafeFormat('foo;bar\n1;2', cafe, { now })).toThrow(
      'Cabeçalho CONAB inesperado',
    )
  })
})

describe('parser CONAB de grãos', () => {
  it('filtra por id do produto e converte produtividade para kg/ha', () => {
    const raw = [
      header,
      '2026/27;UNICA;MT;SOJA;4744;1000;3500;3.5',
      '2026/27;UNICA;MT;MILHO;4742;100;600;6',
    ].join('\n')

    expect(parseGraosFormat(raw, soja, { now })).toEqual([
      expect.objectContaining({
        id: 'conab-graos-4744-MT-2026',
        crop: 'Soja',
        production: 3500,
        productivity: 3500,
        area: 1000,
        season: '2026/27',
        sourceId: 'graos',
      }),
    ])
  })

  it('soma safras do mesmo ano, UF e cultura', () => {
    const raw = [
      header,
      '2026/27;1A SAFRA;PR;MILHO;4742;100;600;6',
      '2026/27;2A SAFRA;PR;MILHO;4742;50;200;4',
    ].join('\n')

    expect(parseConabCrop(raw, milho, { now })[0]).toMatchObject({
      id: 'conab-graos-4742-PR-2026',
      production: 800,
      productivity: 5333.33,
      area: 150,
    })
  })
})
