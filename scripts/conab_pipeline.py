#!/usr/bin/env python3
"""Coleta CONAB, grava SQLite e exporta snapshot estático.

Sem dependências externas. A coleta é atômica: se qualquer fonte obrigatória
falhar, nenhum arquivo do snapshot anterior é substituído.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import sqlite3
import sys
import tempfile
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

SCHEMA_VERSION = 1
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
        "Série Histórica Grãos",
        "https://portaldeinformacoes.conab.gov.br/downloads/arquivos/SerieHistoricaGraos.txt",
        "graos",
    ),
]

# Produto CONAB -> nome exibido. Algodão em pluma é a série comercial;
# caroço e algodão em caroço duplicariam a mesma área.
GRAIN_PRODUCTS = {
    "4744": "Soja",
    "4742": "Milho",
    "4747": "Trigo",
    "4684": "Arroz",
    "8380": "Feijão",
    "4586": "Algodão em pluma",
}
COFFEE_PRODUCTS = {"7498": "Café Arábica", "7090": "Café Conillon"}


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
        if year is None or uf not in REGION_MAP or product_id not in COFFEE_PRODUCTS:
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
        if year is None or uf not in REGION_MAP or crop is None:
            continue
        area_mil_ha = parse_number(cols[5])
        production_mil_t = parse_number(cols[6])
        productivity_t_ha = parse_number(cols[7])
        if area_mil_ha <= 0 and production_mil_t <= 0:
            continue
        crop_id = {
            "Soja": "soja", "Milho": "milho", "Trigo": "trigo",
            "Arroz": "arroz", "Feijão": "feijao", "Algodão em pluma": "algodao",
        }[crop]
        records.append({
            "id": f"conab-{crop_id}-{uf}-{year}",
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
        })
    if not records:
        raise PipelineError("nenhum registro válido na Série Histórica Grãos")
    return aggregate(records)


PARSERS = {"cafe": parse_cafe, "graos": parse_graos}


def fetch(source: Source, timeout: int = 60) -> bytes:
    request = urllib.request.Request(
        source.url,
        headers={
            "User-Agent": "SantoGraal/1.0 (+https://github.com/levementesalgado/santo-graal)",
            "Accept": "text/plain,*/*;q=0.8",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            if response.status != 200:
                raise PipelineError(f"{source.name}: HTTP {response.status}")
            return response.read()
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise PipelineError(f"{source.name}: falha ao baixar {source.url}: {exc}") from exc


def content_hash(sources: list[dict], records: list[dict]) -> str:
    canonical = {
        "schemaVersion": SCHEMA_VERSION,
        "sources": [
            {key: source[key] for key in ("id", "name", "url", "sha256", "bytes", "recordCount")}
            for source in sources
        ],
        "records": [
            {key: record[key] for key in (
                "id", "year", "season", "state", "region", "crop",
                "production", "productivity", "area", "sourceId",
            )}
            for record in records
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
              collected_at TEXT NOT NULL
            );
            CREATE INDEX idx_records_year ON records(year);
            CREATE INDEX idx_records_state ON records(state);
            CREATE INDEX idx_records_crop ON records(crop);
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
            INSERT INTO records(
              id, year, season, state, region, crop, production_mil_t,
              productivity_kg_ha, area_mil_ha, source_id, collected_at
            ) VALUES (
              :id, :year, :season, :state, :region, :crop, :production,
              :productivity, :area, :sourceId, :timestamp
            )
            """,
            records,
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
        records = [
            {
                "id": row["id"], "year": row["year"], "season": row["season"],
                "state": row["state"], "region": row["region"], "crop": row["crop"],
                "production": row["production_mil_t"],
                "productivity": row["productivity_kg_ha"],
                "area": row["area_mil_ha"], "timestamp": row["collected_at"],
                "sourceId": row["source_id"],
            }
            for row in db.execute("SELECT * FROM records ORDER BY year, state, crop, id")
        ]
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
