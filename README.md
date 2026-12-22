# Santo Graal: Análise de Dados Agrícolas CONAB

Primeira ferramenta pública com análises automáticas dos dados oficiais da CONAB, desenvolvida por devs anônimos da ASTL.

## Como funciona

O site é estático e não depende de backend nem de Supabase.

1. O GitHub Actions baixa as séries históricas agrícolas oficiais da CONAB.
2. `scripts/conab_pipeline.py` valida o catálogo, normaliza unidades e falha se aparecer produto desconhecido, em vez de omitir em silêncio.
3. Os dados são gravados em SQLite em `data/conab.sqlite`, schema versão 2, com tabelas de fontes, produtos e registros.
4. O pipeline exporta `public/data/conab-snapshot.json` para o frontend e `public/data/conab.sqlite` para download.
5. O Preact lê o snapshot estático, filtra por categoria, produto, ano e UF e mostra catálogo, origem, data, hash e contagens na página Gestão de Dados.

Se a CONAB estiver indisponível ou um arquivo vier inválido, a coleta falha sem substituir o último snapshot bom.

## Catálogo incluído

A CONAB não publica uma API REST oficial documentada para estas séries. As fontes oficiais viáveis são arquivos do Portal de Informações Agropecuárias e do gov.br.

Produtos das séries históricas agrícolas comparáveis, com área, produção e produtividade anuais por UF:

- Grãos e fibras: algodão em caroço, algodão em pluma, caroço de algodão, amendoim, arroz, aveia, canola, centeio, cevada, feijão, gergelim, girassol, mamona em baga, milho, soja, sorgo granífero, trigo e triticale.
- Café: arábica e conillon/robusta.
- Cana-de-açúcar agrícola: área colhida, produção de cana e produtividade.

Algodão em caroço e caroço de algodão são formas derivadas do mesmo cultivo. Elas ficam consultáveis isoladamente, mas fora dos totais gerais quando a pluma também está no recorte, para não duplicar área e produção.

Milho, feijão e amendoim têm safras somadas por ano e UF. O arquivo de grãos não separa milho por safra no snapshot final, feijão por tipo, nem arroz irrigado e sequeiro. Café é convertido de mil sacas de 60 kg para mil toneladas. A fonte de culturas de inverno salta de 2025 para 2027, sem 2026; 2027 é parcial e não vira ano de referência nacional.

## Fora do modelo comparável

Estes conjuntos existem no catálogo da CONAB, mas não compartilham o modelo anual de área, produção e produtividade por UF:

- Cana indústria: açúcar, etanol e ATR têm unidades e esquema próprios.
- Cana área total: composição muda ao longo da série e duplicaria a área agrícola colhida.
- Oferta e demanda: estoque, importação, exportação e consumo.
- Custos de produção: valores monetários por cultura e região.
- Preços agropecuários, preços mínimos e Prohort/CEASA: séries de preço.
- Progresso de safra e condições das lavouras: acompanhamento percentual e qualitativo.
- Estoques públicos, frete, armazenagem e operações de comercialização: operação logística e comercial.

## Stack

- Vite, Preact, TypeScript e Tailwind CSS
- Python 3.12 para coleta e normalização, com `xlrd` fixado para o XLS legado da cana
- SQLite como fonte de verdade dos dados publicados
- JSON derivado do SQLite para leitura no navegador
- GitHub Actions para coleta, testes e deploy no GitHub Pages

## Rodar localmente

```bash
npm ci
npm run dev
```

Não há variáveis de ambiente obrigatórias para ler os dados.

## Testes e build

```bash
python3 -m pip install -r requirements-data.txt
npm run test:pipeline
npm run data:check
npm test
npm run build
npm run lint
npx tsc --noEmit -p tsconfig.json
```

## Atualizar os dados

Coleta manual local:

```bash
python3 -m pip install -r requirements-data.txt
npm run data:collect
npm run data:check
```

No GitHub, o workflow `.github/workflows/conab-data.yml` roda em dias úteis e também pode ser disparado manualmente. Ele instala a dependência do XLS, testa o pipeline, coleta, valida, publica SQLite e JSON como artefato e só cria commit quando o snapshot muda.

## Fontes oficiais

- Série Histórica Café: `https://portaldeinformacoes.conab.gov.br/downloads/arquivos/SerieHistoricaCafe.txt`
- Série Histórica Grãos e Fibras: `https://portaldeinformacoes.conab.gov.br/downloads/arquivos/SerieHistoricaGraos.txt`
- Série Histórica Cana-de-Açúcar Agrícola: `https://www.gov.br/conab/pt-br/atuacao/informacoes-agropecuarias/safras/series-historicas/cana-de-acucar/agricola/canaseriehist-agricola.xls/@@download/file`

Unidades normalizadas:

- produção em mil toneladas
- produtividade em kg/ha
- área em mil hectares, plantada nos grãos e café e colhida na cana

## Deploy

O workflow `.github/workflows/deploy.yml` publica no GitHub Pages a cada push na `main`. O Vite usa base relativa para funcionar no subpath do projeto, como `/santo-graal/`, e o build copia `index.html` para `404.html` para abrir rotas internas diretamente.
