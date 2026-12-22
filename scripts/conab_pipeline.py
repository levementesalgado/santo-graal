#!/usr/bin/env python3
"""Coleta CONAB, grava SQLite e exporta snapshot estático.

A coleta é atômica: se qualquer fonte obrigatória falhar, nenhum arquivo do
snapshot anterior é substituído. O XLS legado da cana usa xlrd, fixado em
requirements-data.txt e instalado pelo GitHub Actions.
"""
from __future__ import annotations

import argparse
import hashlib
import http.client
import json
import os
import shutil
import sqlite3
import sys
import tempfile
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

SCHEMA_VERSION = 2
ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = ROOT / "data" / "conab.sqlite"
DEFAULT_JSON = ROOT / "public" / "data" / "conab-snapshot.json"
DEFAULT_PUBLIC_DB = ROOT / "public" / "data" / "conab.sqlite"

REGION_MAP = {
    "AC": "NORTE", "AM": "NORTE", "AP": "NORTE", "PA": "NORTE",
    "RO": "NORTE", "RR": "NORTE", "TO": "NORTE",
    "AL": "NORDESTE", "BA": "NORDESTE", "CE": "NORDESTE", "MA": "NORDESTE",
    "PB": "NORDESTE", "PE": "NORDESTE", "PI": "NORDESTE", "RN": "NORDESTE",
    "SE": "NORDESTE", "DF": "CENTRO-OESTE", "GO": "CENTRO-OESTE",
    "MT": "CENTRO-OESTE", "MS": "CENTRO-OESTE", "ES": "SUDESTE",
    "MG": "SUDESTE", "RJ": "SUDESTE", "SP": "SUDESTE",
    "PR": "SUL", "RS": "SUL", "SC": "SUL",
}
ROBUSTA_STATES = {"RO", "AM", "PA"}


@dataclass(frozen=True)
class Source:
    id: str
    name: str
    url: str
    kind: str


SOURCES = [
    Source(
        "cafe",
        "Série Histórica Café",
        "https://portaldeinformacoes.conab.gov.br/downloads/arquivos/SerieHistoricaCafe.txt",
        "cafe",
    ),
    Source(
        "graos",
        "Série Histórica Grãos e Fibras",
        "https://portaldeinformacoes.conab.gov.br/downloads/arquivos/SerieHistoricaGraos.txt",
        "graos",
    ),
    Source(
        "cana",
        "Série Histórica Cana-de-Açúcar Agrícola",
        "https://www.gov.br/conab/pt-br/atuacao/informacoes-agropecuarias/safras/series-historicas/cana-de-acucar/agricola/canaseriehist-agricola.xls/@@download/file",
        "cana",
    ),
]

# Catálogo completo das séries históricas agrícolas comparáveis da CONAB.
# includeInTotals=False marca formas derivadas do mesmo cultivo. Elas ficam
# consultáveis isoladamente, mas não entram em totais gerais junto da forma
# canônica, porque duplicariam área e produção do algodão.
PRODUCTS = [
    {"id": "4585", "name": "Algodão em caroço", "category": "Grãos e fibras", "aggregationGroup": "algodao", "includeInTotals": False, "sourceId": "graos", "note": "Forma histórica do algodão; fora dos totais gerais para não duplicar a pluma."},
    {"id": "4586", "name": "Algodão em pluma", "category": "Grãos e fibras", "aggregationGroup": "algodao", "includeInTotals": True, "sourceId": "graos", "note": "Forma canônica do algodão nos totais gerais."},
    {"id": "4724", "name": "Caroço de algodão", "category": "Grãos e fibras", "aggregationGroup": "algodao", "includeInTotals": False, "sourceId": "graos", "note": "Fração derivada do algodão; fora dos totais gerais para não duplicar a pluma."},
    {"id": "4674", "name": "Amendoim", "category": "Grãos e fibras", "aggregationGroup": "amendoim", "includeInTotals": True, "sourceId": "graos", "note": "Primeira e segunda safras somadas por ano e UF."},
    {"id": "4684", "name": "Arroz", "category": "Grãos e fibras", "aggregationGroup": "arroz", "includeInTotals": True, "sourceId": "graos", "note": "Total publicado no arquivo de grãos, sem separar irrigado e sequeiro."},
    {"id": "4699", "name": "Aveia", "category": "Grãos e fibras", "aggregationGroup": "aveia", "includeInTotals": True, "sourceId": "graos", "note": "Cultura de inverno; ano mais recente pode estar parcial."},
    {"id": "4723", "name": "Canola", "category": "Grãos e fibras", "aggregationGroup": "canola", "includeInTotals": True, "sourceId": "graos", "note": "Cultura de inverno; ano mais recente pode estar parcial."},
    {"id": "4725", "name": "Centeio", "category": "Grãos e fibras", "aggregationGroup": "centeio", "includeInTotals": True, "sourceId": "graos", "note": "Cultura de inverno; ano mais recente pode estar parcial."},
    {"id": "4738", "name": "Girassol", "category": "Grãos e fibras", "aggregationGroup": "girassol", "includeInTotals": True, "sourceId": "graos", "note": ""},
    {"id": "4739", "name": "Mamona em baga", "category": "Grãos e fibras", "aggregationGroup": "mamona", "includeInTotals": True, "sourceId": "graos", "note": ""},
    {"id": "4742", "name": "Milho", "category": "Grãos e fibras", "aggregationGroup": "milho", "includeInTotals": True, "sourceId": "graos", "note": "Safras do ano somadas por ano e UF."},
    {"id": "4744", "name": "Soja", "category": "Grãos e fibras", "aggregationGroup": "soja", "includeInTotals": True, "sourceId": "graos", "note": ""},
    {"id": "4745", "name": "Sorgo granífero", "category": "Grãos e fibras", "aggregationGroup": "sorgo", "includeInTotals": True, "sourceId": "graos", "note": ""},
    {"id": "4747", "name": "Trigo", "category": "Grãos e fibras", "aggregationGroup": "trigo", "includeInTotals": True, "sourceId": "graos", "note": "Cultura de inverno; ano mais recente pode estar parcial."},
    {"id": "4753", "name": "Triticale", "category": "Grãos e fibras", "aggregationGroup": "triticale", "includeInTotals": True, "sourceId": "graos", "note": "Cultura de inverno; ano mais recente pode estar parcial."},
    {"id": "6184", "name": "Cevada", "category": "Grãos e fibras", "aggregationGroup": "cevada", "includeInTotals": True, "sourceId": "graos", "note": "Cultura de inverno; ano mais recente pode estar parcial."},
    {"id": "7084", "name": "Gergelim", "category": "Grãos e fibras", "aggregationGroup": "gergelim", "includeInTotals": True, "sourceId": "graos", "note": "Série publicada a partir de 2018/19."},
    {"id": "8380", "name": "Feijão", "category": "Grãos e fibras", "aggregationGroup": "feijao", "includeInTotals": True, "sourceId": "graos", "note": "Safras do ano somadas por ano e UF; arquivo não separa tipo."},
    {"id": "7498", "name": "Café Arábica", "category": "Café", "aggregationGroup": "cafe-arabica", "includeInTotals": True, "sourceId": "cafe", "note": "Convertido de mil sacas de 60 kg para mil toneladas."},
    {"id": "7090", "name": "Café Conillon/Robusta", "category": "Café", "aggregationGroup": "cafe-conillon-robusta", "includeInTotals": True, "sourceId": "cafe", "note": "Exibido como Robusta em RO, AM e PA e Conillon nas demais UFs."},
    {"id": "cana-agricola", "name": "Cana-de-açúcar", "category": "Cana-de-açúcar", "aggregationGroup": "cana", "includeInTotals": True, "sourceId": "cana", "note": "Área colhida, produção de cana e produtividade do XLS agrícola oficial."},
]
PRODUCT_BY_ID = {product["id"]: product for product in PRODUCTS}
GRAIN_PRODUCTS = {p["id"]: p["name"] for p in PRODUCTS if p["sourceId"] == "graos"}
COFFEE_PRODUCTS = {"7498": "Café Arábica", "7090": "Café Conillon"}


def product_fields(product_id: str) -> dict:
    product = PRODUCT_BY_ID[product_id]
    return {
        "productId": product["id"],
        "category": product["category"],
        "aggregationGroup": product["aggregationGroup"],
        "includeInTotals": product["includeInTotals"],
    }


class PipelineError(RuntimeError):
    pass


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def parse_number(value: str) -> float:
    value = value.strip().replace(" ", "")
    if not value or value in {"-", "#NUM!"}:
        return 0.0
    # Arquivos atuais usam ponto decimal. Aceita vírgula sem quebrar milhar.
    if "," in value and "." not in value:
        value = value.replace(",", ".")
    try:
        return float(value)
    except ValueError:
        return 0.0


def parse_year(season: str) -> int | None:
    text = season.strip()
    if len(text) < 4 or not text[:4].isdigit():
        return None
    return int(text[:4])


def round2(value: float) -> float:
    return round(value + 0.0, 2)


def parse_rows(raw: bytes) -> list[list[str]]:
    text = raw.decode("utf-8-sig", errors="replace")
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if not lines:
        raise PipelineError("fonte CONAB vazia")
    header = [col.strip() for col in lines[0].split(";")]
    expected = [
        "ano_agricola", "dsc_safra_previsao", "uf", "produto", "id_produto",
        "area_plantada_mil_ha", "producao_mil_t", "produtividade_mil_ha_mil_t",
    ]
    if header[:8] != expected:
        raise PipelineError(f"cabeçalho CONAB inesperado: {header[:8]!r}")
    return [[col.strip() for col in line.split(";")] for line in lines[1:]]


def aggregate(records: list[dict]) -> list[dict]:
    """Soma safras do mesmo ano/UF/cultura e recalcula produtividade."""
    grouped: dict[str, dict] = {}
    for record in records:
        key = record["id"]
        if key not in grouped:
            grouped[key] = dict(record)
            continue
        old = grouped[key]
        total_area = old["area"] + record["area"]
        if total_area > 0:
            old["productivity"] = round2(
                (old["productivity"] * old["area"] + record["productivity"] * record["area"])
                / total_area
            )
        old["production"] = round2(old["production"] + record["production"])
        old["area"] = round2(total_area)
    return sorted(grouped.values(), key=lambda r: (r["year"], r["state"], r["crop"], r["id"]))


def parse_cafe(raw: bytes, collected_at: str) -> list[dict]:
    records = []
    for cols in parse_rows(raw):
        if len(cols) < 8:
            continue
        season, _forecast, uf, _product, product_id = cols[:5]
        year = parse_year(season)
        uf = uf.upper()
        if product_id not in COFFEE_PRODUCTS:
            raise PipelineError(f"produto novo ou desconhecido na série de café: {product_id}")
        if year is None or uf not in REGION_MAP:
            continue
        # No arquivo de café, apesar dos nomes das colunas, os valores reais
        # são hectares, mil sacas de 60 kg e sacas por hectare.
        area_ha = parse_number(cols[5])
        production_mil_sacas = parse_number(cols[6])
        productivity_sacas_ha = parse_number(cols[7])
        if area_ha <= 0 and production_mil_sacas <= 0:
            continue
        crop = COFFEE_PRODUCTS[product_id]
        if product_id == "7090" and uf in ROBUSTA_STATES:
            crop = "Café Robusta"
        records.append({
            "id": f"conab-cafe-{uf}-{year}-{product_id}",
            "year": year,
            "season": season.strip(),
            "state": uf,
            "region": REGION_MAP[uf],
            "crop": crop,
            # Normalização comum do snapshot: mil toneladas.
            "production": round2(production_mil_sacas * 0.06),
            "productivity": round2(productivity_sacas_ha * 60),
            "area": round2(area_ha / 1000),
            "timestamp": collected_at,
            "sourceId": "cafe",
            **product_fields(product_id),
        })
    if not records:
        raise PipelineError("nenhum registro válido na Série Histórica Café")
    return aggregate(records)


def parse_graos(raw: bytes, collected_at: str) -> list[dict]:
    records = []
    for cols in parse_rows(raw):
        if len(cols) < 8:
            continue
        season, _forecast, uf, _product, product_id = cols[:5]
        year = parse_year(season)
        uf = uf.upper()
        crop = GRAIN_PRODUCTS.get(product_id)
        if crop is None:
            raise PipelineError(f"produto novo ou desconhecido na série de grãos: {product_id}")
        if year is None or uf not in REGION_MAP:
            continue
        area_mil_ha = parse_number(cols[5])
        production_mil_t = parse_number(cols[6])
        productivity_t_ha = parse_number(cols[7])
        if area_mil_ha <= 0 and production_mil_t <= 0:
            continue
        records.append({
            "id": f"conab-graos-{product_id}-{uf}-{year}",
            "year": year,
            "season": season.strip(),
            "state": uf,
            "region": REGION_MAP[uf],
            "crop": crop,
            "production": round2(production_mil_t),
            "productivity": round2(productivity_t_ha * 1000),
            "area": round2(area_mil_ha),
            "timestamp": collected_at,
            "sourceId": "graos",
            **product_fields(product_id),
        })
    if not records:
        raise PipelineError("nenhum registro válido na Série Histórica Grãos")
    return aggregate(records)


def _sheet_number(value) -> float:
    if value in ("", None):
        return 0.0
    if isinstance(value, (int, float)):
        return float(value)
    return parse_number(str(value))


def parse_cana_workbook(workbook, collected_at: str) -> list[dict]:
    """Lê as três abas agrícolas oficiais: Área, Produtividade e Produção."""
    expected_units = {
        "Área": "mil hectares",
        "Produtividade": "kg/ha",
        "Produção": "mil toneladas",
    }
    sheets = {}
    seasons: list[str] | None = None
    values: dict[tuple[str, str], dict[str, float]] = {}
    for sheet_name, unit in expected_units.items():
        try:
            sheet = workbook.sheet_by_name(sheet_name)
        except Exception as exc:
            raise PipelineError(f"aba da cana ausente: {sheet_name}") from exc
        sheets[sheet_name] = sheet
        title = " ".join(str(sheet.cell_value(1, 0)).split()).lower()
        unit_text = " ".join(str(sheet.cell_value(4, 0)).split()).lower()
        if "cana-de-açúcar" not in title or unit not in unit_text:
            raise PipelineError(f"cabeçalho inesperado na aba da cana: {sheet_name}")
        header = [str(sheet.cell_value(5, col)).strip() for col in range(sheet.ncols)]
        if not header or header[0] != "REGIÃO/UF":
            raise PipelineError(f"coluna REGIÃO/UF ausente na aba da cana: {sheet_name}")
        sheet_seasons = [
            value.split()[0] for value in header[1:] if parse_year(value)
        ]
        if len(sheet_seasons) < 10:
            raise PipelineError(f"safras insuficientes na aba da cana: {sheet_name}")
        if seasons is None:
            seasons = sheet_seasons
        elif sheet_seasons != seasons:
            raise PipelineError("safras divergem entre abas da cana")
        for row in range(6, sheet.nrows):
            uf = str(sheet.cell_value(row, 0)).strip().upper()
            if uf not in REGION_MAP:
                continue
            for index, season in enumerate(seasons, start=1):
                values.setdefault((uf, season), {})[sheet_name] = _sheet_number(
                    sheet.cell_value(row, index)
                )
    records = []
    for (uf, season), item in sorted(values.items()):
        area = item.get("Área", 0.0)
        production = item.get("Produção", 0.0)
        productivity = item.get("Produtividade", 0.0)
        if area <= 0 and production <= 0:
            continue
        year = parse_year(season)
        if year is None:
            continue
        if productivity <= 0 and area > 0:
            productivity = production / area * 1000
        records.append({
            "id": f"conab-cana-{uf}-{year}",
            "year": year,
            "season": season,
            "state": uf,
            "region": REGION_MAP[uf],
            "crop": "Cana-de-açúcar",
            "production": round2(production),
            "productivity": round2(productivity),
            "area": round2(area),
            "timestamp": collected_at,
            "sourceId": "cana",
            **product_fields("cana-agricola"),
        })
    if not records:
        raise PipelineError("nenhum registro válido na Série Histórica Cana Agrícola")
    return aggregate(records)


def parse_cana(raw: bytes, collected_at: str) -> list[dict]:
    try:
        import xlrd
    except ImportError as exc:
        raise PipelineError(
            "xlrd ausente; instale requirements-data.txt para ler o XLS da cana"
        ) from exc
    try:
        workbook = xlrd.open_workbook(file_contents=raw)
    except Exception as exc:
        raise PipelineError(f"XLS da cana inválido: {exc}") from exc
    return parse_cana_workbook(workbook, collected_at)


PARSERS = {"cafe": parse_cafe, "graos": parse_graos, "cana": parse_cana}


RETRYABLE_HTTP_STATUS = {408, 425, 429, 500, 502, 503, 504}


def retry_delay(exc: BaseException, attempt: int) -> float:
    if isinstance(exc, urllib.error.HTTPError):
        retry_after = exc.headers.get("Retry-After") if exc.headers else None
        if retry_after:
            try:
                return min(max(float(retry_after), 0.0), 60.0)
            except ValueError:
                pass
    return min(5.0 * (2 ** (attempt - 1)), 60.0)


def fetch(
    source: Source,
    timeout: int = 60,
    attempts: int = 5,
    sleep=time.sleep,
) -> bytes:
    if attempts < 1:
        raise ValueError("attempts deve ser pelo menos 1")
    last_error: BaseException | None = None
    for attempt in range(1, attempts + 1):
        request = urllib.request.Request(
            source.url,
            headers={
                "User-Agent": "SantoGraal/1.0 (+https://github.com/levementesalgado/santo-graal)",
                "Accept": "text/plain,application/vnd.ms-excel,*/*;q=0.8",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                if response.status != 200:
                    raise urllib.error.HTTPError(
                        source.url, response.status, "resposta não OK", response.headers, None
                    )
                return response.read()
        except urllib.error.HTTPError as exc:
            last_error = exc
            if exc.code not in RETRYABLE_HTTP_STATUS:
                raise PipelineError(
                    f"{source.name}: falha ao baixar {source.url}: HTTP {exc.code}"
                ) from exc
            detail = f"HTTP {exc.code}"
        except (
            urllib.error.URLError,
            TimeoutError,
            ConnectionError,
            http.client.HTTPException,
            OSError,
        ) as exc:
            last_error = exc
            detail = str(exc) or exc.__class__.__name__
            if "CERTIFICATE_VERIFY_FAILED" in detail:
                detail += "; verificação TLS continua ligada"

        if attempt == attempts:
            break
        delay = retry_delay(last_error, attempt)
        print(
            f"aviso: {source.name}: tentativa {attempt}/{attempts} falhou "
            f"({detail}); nova tentativa em {delay:g}s",
            file=sys.stderr,
        )
        sleep(delay)

    raise PipelineError(
        f"{source.name}: falha ao baixar {source.url} após {attempts} tentativas: {last_error}"
    ) from last_error


def catalog_with_counts(records: list[dict]) -> list[dict]:
    catalog = []
    for product in PRODUCTS:
        own = [record for record in records if record["productId"] == product["id"]]
        catalog.append({
            **product,
            "recordCount": len(own),
            "firstYear": min((record["year"] for record in own), default=None),
            "lastYear": max((record["year"] for record in own), default=None),
            "stateCount": len({record["state"] for record in own}),
        })
    return catalog


def validate_catalog(records: list[dict]) -> list[dict]:
    catalog = catalog_with_counts(records)
    missing = [product["name"] for product in catalog if product["recordCount"] == 0]
    if missing:
        raise PipelineError(f"produtos do catálogo sem registros: {', '.join(missing)}")
    unknown = sorted({record["productId"] for record in records} - set(PRODUCT_BY_ID))
    if unknown:
        raise PipelineError(f"produtos fora do catálogo: {', '.join(unknown)}")
    return catalog


def content_hash(sources: list[dict], records: list[dict]) -> str:
    canonical = {
        "schemaVersion": SCHEMA_VERSION,
        "products": sorted(catalog_with_counts(records), key=lambda product: product["id"]),
        "sources": [
            {key: source[key] for key in ("id", "name", "url", "sha256", "bytes", "recordCount")}
            for source in sorted(sources, key=lambda source: source["id"])
        ],
        "records": [
            {key: record[key] for key in (
                "id", "year", "season", "state", "region", "crop",
                "production", "productivity", "area", "sourceId", "productId",
                "category", "aggregationGroup", "includeInTotals",
            )}
            for record in sorted(records, key=lambda record: record["id"])
        ],
    }
    payload = json.dumps(canonical, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def create_database(path: Path, sources: list[dict], records: list[dict], generated_at: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        path.unlink()
    digest = content_hash(sources, records)
    with sqlite3.connect(path) as db:
        db.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
        db.executescript(
            """
            CREATE TABLE metadata (
              key TEXT PRIMARY KEY,
              value TEXT NOT NULL
            );
            CREATE TABLE sources (
              id TEXT PRIMARY KEY,
              name TEXT NOT NULL,
              url TEXT NOT NULL,
              sha256 TEXT NOT NULL,
              bytes INTEGER NOT NULL CHECK (bytes > 0),
              fetched_at TEXT NOT NULL,
              record_count INTEGER NOT NULL CHECK (record_count > 0)
            );
            CREATE TABLE products (
              id TEXT PRIMARY KEY,
              name TEXT NOT NULL,
              category TEXT NOT NULL,
              aggregation_group TEXT NOT NULL,
              include_in_totals INTEGER NOT NULL CHECK (include_in_totals IN (0, 1)),
              source_id TEXT NOT NULL REFERENCES sources(id),
              note TEXT NOT NULL,
              record_count INTEGER NOT NULL CHECK (record_count > 0),
              first_year INTEGER NOT NULL,
              last_year INTEGER NOT NULL,
              state_count INTEGER NOT NULL CHECK (state_count > 0)
            );
            CREATE TABLE records (
              id TEXT PRIMARY KEY,
              year INTEGER NOT NULL CHECK (year BETWEEN 1900 AND 2100),
              season TEXT NOT NULL,
              state TEXT NOT NULL,
              region TEXT NOT NULL,
              crop TEXT NOT NULL,
              production_mil_t REAL NOT NULL CHECK (production_mil_t >= 0),
              productivity_kg_ha REAL NOT NULL CHECK (productivity_kg_ha >= 0),
              area_mil_ha REAL NOT NULL CHECK (area_mil_ha >= 0),
              source_id TEXT NOT NULL REFERENCES sources(id),
              product_id TEXT NOT NULL REFERENCES products(id),
              category TEXT NOT NULL,
              aggregation_group TEXT NOT NULL,
              include_in_totals INTEGER NOT NULL CHECK (include_in_totals IN (0, 1)),
              collected_at TEXT NOT NULL
            );
            CREATE INDEX idx_records_year ON records(year);
            CREATE INDEX idx_records_state ON records(state);
            CREATE INDEX idx_records_crop ON records(crop);
            CREATE INDEX idx_records_product ON records(product_id);
            CREATE INDEX idx_records_category ON records(category);
            CREATE INDEX idx_records_year_state_crop ON records(year, state, crop);
            """
        )
        db.executemany(
            "INSERT INTO metadata(key, value) VALUES (?, ?)",
            [
                ("schema_version", str(SCHEMA_VERSION)),
                ("generated_at", generated_at),
                ("content_hash", digest),
                ("production_unit", "mil toneladas"),
                ("productivity_unit", "kg/ha"),
                ("area_unit", "mil hectares"),
            ],
        )
        db.executemany(
            """
            INSERT INTO sources(id, name, url, sha256, bytes, fetched_at, record_count)
            VALUES (:id, :name, :url, :sha256, :bytes, :fetchedAt, :recordCount)
            """,
            sources,
        )
        db.executemany(
            """
            INSERT INTO products(
              id, name, category, aggregation_group, include_in_totals,
              source_id, note, record_count, first_year, last_year, state_count
            ) VALUES (
              :id, :name, :category, :aggregationGroup, :includeInTotals,
              :sourceId, :note, :recordCount, :firstYear, :lastYear, :stateCount
            )
            """,
            [
                {**product, "includeInTotals": int(product["includeInTotals"])}
                for product in validate_catalog(records)
            ],
        )
        db.executemany(
            """
            INSERT INTO records(
              id, year, season, state, region, crop, production_mil_t,
              productivity_kg_ha, area_mil_ha, source_id, product_id,
              category, aggregation_group, include_in_totals, collected_at
            ) VALUES (
              :id, :year, :season, :state, :region, :crop, :production,
              :productivity, :area, :sourceId, :productId, :category,
              :aggregationGroup, :includeInTotals, :timestamp
            )
            """,
            [
                {**record, "includeInTotals": int(record["includeInTotals"])}
                for record in records
            ],
        )
        db.commit()
        db.execute("VACUUM")


def read_database(path: Path) -> dict:
    if not path.exists():
        raise PipelineError(f"SQLite não encontrado: {path}")
    with sqlite3.connect(f"file:{path}?mode=ro", uri=True) as db:
        db.row_factory = sqlite3.Row
        metadata = {row["key"]: row["value"] for row in db.execute("SELECT key, value FROM metadata")}
        if metadata.get("schema_version") != str(SCHEMA_VERSION):
            raise PipelineError(f"schema SQLite incompatível: {metadata.get('schema_version')!r}")
        sources = [
            {
                "id": row["id"], "name": row["name"], "url": row["url"],
                "sha256": row["sha256"], "bytes": row["bytes"],
                "fetchedAt": row["fetched_at"], "recordCount": row["record_count"],
            }
            for row in db.execute("SELECT * FROM sources ORDER BY id")
        ]
        products = [
            {
                "id": row["id"], "name": row["name"], "category": row["category"],
                "aggregationGroup": row["aggregation_group"],
                "includeInTotals": bool(row["include_in_totals"]),
                "sourceId": row["source_id"], "note": row["note"],
                "recordCount": row["record_count"], "firstYear": row["first_year"],
                "lastYear": row["last_year"], "stateCount": row["state_count"],
            }
            for row in db.execute("SELECT * FROM products ORDER BY category, name, id")
        ]
        records = [
            {
                "id": row["id"], "year": row["year"], "season": row["season"],
                "state": row["state"], "region": row["region"], "crop": row["crop"],
                "production": row["production_mil_t"],
                "productivity": row["productivity_kg_ha"],
                "area": row["area_mil_ha"], "timestamp": row["collected_at"],
                "sourceId": row["source_id"], "productId": row["product_id"],
                "category": row["category"],
                "aggregationGroup": row["aggregation_group"],
                "includeInTotals": bool(row["include_in_totals"]),
            }
            for row in db.execute("SELECT * FROM records ORDER BY year, state, crop, id")
        ]
        if products != sorted(catalog_with_counts(records), key=lambda p: (p["category"], p["name"], p["id"])):
            raise PipelineError("catálogo de produtos do SQLite diverge dos registros")
    expected = metadata.get("content_hash")
    actual = content_hash(sources, records)
    if expected != actual:
        raise PipelineError("hash de conteúdo do SQLite não confere")
    return {
        "schemaVersion": SCHEMA_VERSION,
        "generatedAt": metadata["generated_at"],
        "contentHash": actual,
        "units": {
            "production": metadata["production_unit"],
            "productivity": metadata["productivity_unit"],
            "area": metadata["area_unit"],
        },
        "sources": sources,
        "products": products,
        "records": records,
    }


def write_json(path: Path, snapshot: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(
        json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    os.replace(tmp, path)


def export_database(db_path: Path, json_path: Path, public_db_path: Path | None) -> dict:
    snapshot = read_database(db_path)
    write_json(json_path, snapshot)
    if public_db_path is not None:
        public_db_path.parent.mkdir(parents=True, exist_ok=True)
        tmp = public_db_path.with_suffix(public_db_path.suffix + ".tmp")
        shutil.copyfile(db_path, tmp)
        os.replace(tmp, public_db_path)
    return snapshot


def collect(
    db_path: Path,
    json_path: Path,
    public_db_path: Path | None,
    local_files: dict[str, Path] | None = None,
    collected_at: str | None = None,
) -> tuple[bool, dict]:
    collected_at = collected_at or utc_now()
    source_rows: list[dict] = []
    records: list[dict] = []
    for source in SOURCES:
        if local_files and source.id in local_files:
            raw = local_files[source.id].read_bytes()
        else:
            raw = fetch(source)
        parsed = PARSERS[source.kind](raw, collected_at)
        source_rows.append({
            "id": source.id,
            "name": source.name,
            "url": source.url,
            "sha256": hashlib.sha256(raw).hexdigest(),
            "bytes": len(raw),
            "fetchedAt": collected_at,
            "recordCount": len(parsed),
        })
        records.extend(parsed)
    records = aggregate(records)
    validate_catalog(records)
    # A contagem por fonte continua sendo a do parser antes da soma entre fontes.
    digest = content_hash(source_rows, records)

    if db_path.exists():
        try:
            current = read_database(db_path)
        except (PipelineError, sqlite3.Error):
            current = None
        if current and current["contentHash"] == digest:
            # Garante exportações coerentes sem tocar timestamps nem binário.
            export_database(db_path, json_path, public_db_path)
            return False, current

    db_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="conab-", dir=db_path.parent) as tmpdir:
        candidate = Path(tmpdir) / "conab.sqlite"
        create_database(candidate, source_rows, records, collected_at)
        snapshot = read_database(candidate)
        os.replace(candidate, db_path)
    export_database(db_path, json_path, public_db_path)
    return True, snapshot


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--json", type=Path, default=DEFAULT_JSON)
    parser.add_argument("--public-db", type=Path, default=DEFAULT_PUBLIC_DB)
    parser.add_argument("--cafe-file", type=Path, help="usa arquivo local da série de café")
    parser.add_argument("--graos-file", type=Path, help="usa arquivo local da série de grãos")
    parser.add_argument("--cana-file", type=Path, help="usa XLS local da série agrícola de cana")
    parser.add_argument("--export-only", action="store_true", help="exporta do SQLite existente")
    parser.add_argument("--check", action="store_true", help="valida SQLite e JSON existente")
    args = parser.parse_args(argv)

    try:
        if args.check:
            snapshot = read_database(args.db)
            exported = json.loads(args.json.read_text(encoding="utf-8"))
            if exported != snapshot:
                raise PipelineError("JSON exportado diverge do SQLite")
            if args.public_db.read_bytes() != args.db.read_bytes():
                raise PipelineError("SQLite público diverge do SQLite fonte")
            print(f"ok: {len(snapshot['records'])} registros, hash {snapshot['contentHash']}")
            return 0
        if args.export_only:
            snapshot = export_database(args.db, args.json, args.public_db)
            print(f"exportado: {len(snapshot['records'])} registros")
            return 0
        local_files = {}
        if args.cafe_file:
            local_files["cafe"] = args.cafe_file
        if args.graos_file:
            local_files["graos"] = args.graos_file
        if args.cana_file:
            local_files["cana"] = args.cana_file
        changed, snapshot = collect(args.db, args.json, args.public_db, local_files)
        state = "atualizado" if changed else "sem mudança"
        print(
            f"{state}: {len(snapshot['records'])} registros, "
            f"fontes {len(snapshot['sources'])}, hash {snapshot['contentHash']}"
        )
        return 0
    except (PipelineError, OSError, sqlite3.Error, json.JSONDecodeError) as exc:
        print(f"erro: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
