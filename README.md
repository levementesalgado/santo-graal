# Santo Graal: Análise de Dados Agrícolas CONAB

Primeira ferramenta pública com análises automáticas dos dados oficiais da CONAB, desenvolvida por devs anônimos da ASTL.

## Como funciona

O site é estático e não depende de backend nem de Supabase.

1. O GitHub Actions baixa as séries oficiais de café e grãos da CONAB.
2. `scripts/conab_pipeline.py` valida e normaliza os arquivos usando somente a biblioteca padrão do Python.
3. Os dados são gravados em SQLite em `data/conab.sqlite`.
4. O pipeline exporta `public/data/conab-snapshot.json` para o frontend e `public/data/conab.sqlite` para download.
5. O React lê o snapshot estático, filtra em memória e mostra origem, data, hash e contagem na página Gestão de Dados.

Se a CONAB estiver indisponível ou um arquivo vier inválido, a coleta falha sem substituir o último snapshot bom.

## Stack

- Vite, React, TypeScript, Tailwind CSS e shadcn-ui
- Python 3.12 para coleta e normalização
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
npm run data:collect
npm run data:check
```

No GitHub, o workflow `.github/workflows/conab-data.yml` roda em dias úteis e também pode ser disparado manualmente. Ele testa o pipeline, coleta, valida, publica SQLite e JSON como artefato e só cria commit quando o snapshot muda.

## Fontes oficiais

- Série Histórica Café: `https://portaldeinformacoes.conab.gov.br/downloads/arquivos/SerieHistoricaCafe.txt`
- Série Histórica Grãos: `https://portaldeinformacoes.conab.gov.br/downloads/arquivos/SerieHistoricaGraos.txt`

Unidades normalizadas:

- produção em mil toneladas
- produtividade em kg/ha
- área em mil hectares

## Deploy

O workflow `.github/workflows/deploy.yml` publica no GitHub Pages a cada push na `main`. O Vite usa base relativa para funcionar no subpath do projeto, como `/santo-graal/`, e o build copia `index.html` para `404.html` para abrir rotas internas diretamente.
