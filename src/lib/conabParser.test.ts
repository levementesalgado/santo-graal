import { describe, expect, it } from 'vitest'
import {
  CROPS,
  parseCafeFormat,
  parseConabCrop,
  parseConabTxt,
  parseGraosFormat,
} from './conabParser'

const now = new Date('2026-12-21T23:30:00.000Z')
const cafe = CROPS.find(crop => crop.id === 'cafe')!
const soja = CROPS.find(crop => crop.id === 'soja')!
const feijao = CROPS.find(crop => crop.id === 'feijao')!

describe('parser CONAB de café', () => {
  it('converte área e produção, resolve produto e região', () => {
    const raw = [
      'ano;mes;uf;produto;id_produto;area_ha;producao_t;produtividade_kg_ha',
      '2026;1;mg;Café Arábica;7090;1100000;2040000;1850',
      '2026;1;ES;Café Conillon;7498;294000;924000;3120',
      '2026;1;RO;Café Arábica;7090;65000;187200;2880',
    ].join('\n')

    expect(parseCafeFormat(raw, cafe, { now })).toEqual([
      {
        id: 'conab-cafe-MG-2026-7090',
        year: 2026,
        state: 'MG',
        region: 'SUDESTE',
        crop: 'Café Arábica',
        production: 34000,
        productivity: 1850,
        area: 1100,
        timestamp: now.toISOString(),
      },
      {
        id: 'conab-cafe-ES-2026-7498',
        year: 2026,
        state: 'ES',
        region: 'SUDESTE',
        crop: 'Café Conillon',
        production: 15400,
        productivity: 3120,
        area: 294,
        timestamp: now.toISOString(),
      },
      {
        id: 'conab-cafe-RO-2026-7090',
        year: 2026,
        state: 'RO',
        region: 'NORTE',
        crop: 'Café Robusta',
        production: 3120,
        productivity: 2880,
        area: 65,
        timestamp: now.toISOString(),
      },
    ])
  })

  it('ignora cabeçalho, linhas curtas, NI e ano inválido', () => {
    const raw = [
      'ano;mes;uf;produto;id_produto;area_ha;producao_t;produtividade_kg_ha',
      '',
      '2026;1;NI;Café;7090;1000;600;1000',
      'ano;1;MG;Café;7090;1000;600;1000',
      '2026;1;MG',
      '2026;1;SP;Café;9999;201000;351000;1760',
    ].join('\r\n')

    const records = parseConabTxt(raw, { now })

    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({
      id: 'conab-cafe-SP-2026-9999',
      crop: 'Café',
      production: 5850,
      area: 201,
      region: 'SUDESTE',
    })
  })

  it('retorna lista vazia para entrada vazia ou só com cabeçalho', () => {
    expect(parseConabTxt('', { now })).toEqual([])
    expect(parseConabTxt('ano;mes;uf;produto;id;area;producao;produtividade', { now })).toEqual([])
  })
})

describe('parser CONAB de grãos', () => {
  it('aceita nome ou id da cultura e converte área para mil hectares', () => {
    const raw = [
      'ano;uf;cultura;area_ha;producao_t;produtividade_kg_ha',
      '2026;mt;Soja;1234567;4567890.6;3700',
      '2026;PR;soja;500000;1750000;3500',
      '2026;GO;Milho;100000;600000;6000',
    ].join('\n')

    expect(parseGraosFormat(raw, soja, { now })).toEqual([
      {
        id: 'conab-soja-MT-2026',
        year: 2026,
        state: 'MT',
        region: 'CENTRO-OESTE',
        crop: 'Soja',
        production: 4567891,
        productivity: 3700,
        area: 1234.57,
        timestamp: now.toISOString(),
      },
      {
        id: 'conab-soja-PR-2026',
        year: 2026,
        state: 'PR',
        region: 'SUL',
        crop: 'Soja',
        production: 1750000,
        productivity: 3500,
        area: 500,
        timestamp: now.toISOString(),
      },
    ])
  })

  it('ignora NI, cultura diferente, linha curta e ano inválido', () => {
    const raw = [
      '2026;NI;Soja;1000;3000;3000',
      '2026;MT;Milho;1000;3000;3000',
      '2026;MT;Soja',
      'sem-ano;MT;Soja;1000;3000;3000',
      '2026;BA;Soja;invalido;invalido;invalido',
    ].join('\n')

    expect(parseGraosFormat(raw, soja, { now })).toEqual([
      {
        id: 'conab-soja-BA-2026',
        year: 2026,
        state: 'BA',
        region: 'NORDESTE',
        crop: 'Soja',
        production: 0,
        productivity: 0,
        area: 0,
        timestamp: now.toISOString(),
      },
    ])
  })

  it('despacha pelo formato configurado da cultura', () => {
    const raw = '2026;PR;feijao;250000;375000;1500'

    expect(parseConabCrop(raw, feijao, { now })[0]).toMatchObject({
      id: 'conab-feijao-PR-2026',
      crop: 'Feijão',
      region: 'SUL',
      production: 375000,
      area: 250,
    })
  })
})
