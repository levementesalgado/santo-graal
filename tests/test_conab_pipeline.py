import json
import sqlite3
import sys
import tempfile
import unittest
import urllib.error
from email.message import Message
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import conab_pipeline as pipeline

HEADER = (
    "ano_agricola;dsc_safra_previsao;uf;produto;id_produto;"
    "area_plantada_mil_ha;producao_mil_t;produtividade_mil_ha_mil_t\n"
)
CAFE = (
    HEADER
    + "2026;UNICA;MG;CAFE;7498;1135926;34962.7;30.8\n"
    + "2026;UNICA;ES;CAFE;7090;269449;12131;45\n"
    + "2026;UNICA;RO;CAFE;7090;43155;2876.3;66.6\n"
    + "2026;UNICA;NI;CAFE;7498;2869;33.7;11.7\n"
).encode()
GRAOS_BASE = (
    HEADER
    + "2026/27;1A SAFRA;MT;SOJA;4744;1000;3500;3.5\n"
    + "2026/27;1A SAFRA;PR;MILHO;4742;100;600;6\n"
    + "2026/27;2A SAFRA;PR;MILHO;4742;50;200;4\n"
    + "2026/27;UNICA;TO;ALGODAO EM CAROCO;4585;10;30;3\n"
    + "2026/27;UNICA;TO;ALGODAO EM PLUMA;4586;10;18;1.8\n"
    + "2026/27;UNICA;TO;CAROCO DE ALGODAO;4724;10;12;1.2\n"
)
GRAOS = (
    GRAOS_BASE
    + "".join(
        f"2026/27;UNICA;GO;PRODUTO;{product_id};10;20;2\n"
        for product_id in pipeline.GRAIN_PRODUCTS
        if product_id not in {"4744", "4742", "4585", "4586", "4724"}
    )
).encode()
CANA_RECORD = {
    "id": "conab-cana-SP-2026",
    "year": 2026,
    "season": "2026/27",
    "state": "SP",
    "region": "SUDESTE",
    "crop": "Cana-de-açúcar",
    "production": 300000.0,
    "productivity": 75000.0,
    "area": 4000.0,
    "timestamp": "2026-12-21T00:00:00Z",
    "sourceId": "cana",
    **pipeline.product_fields("cana-agricola"),
}


class FakeSheet:
    def __init__(self, unit, values):
        seasons = [f"{year}/{str(year + 1)[-2:]}" for year in range(2017, 2027)]
        self.rows = [
            [""],
            ["CANA-DE-AÇÚCAR - BRASIL"],
            ["Série Histórica"],
            ["Safras 2017/18 a 2026/27"],
            [f"Em {unit}"],
            ["REGIÃO/UF", *seasons],
            ["SUDESTE", *([0] * 10)],
            ["SP", *values],
        ]
        self.nrows = len(self.rows)
        self.ncols = len(self.rows[5])

    def cell_value(self, row, col):
        return self.rows[row][col] if col < len(self.rows[row]) else ""


class FakeWorkbook:
    def __init__(self):
        self.sheets = {
            "Área": FakeSheet("mil hectares", [4000] * 10),
            "Produtividade": FakeSheet("kg/ha", [75000] * 10),
            "Produção": FakeSheet("mil toneladas", [300000] * 10),
        }

    def sheet_by_name(self, name):
        return self.sheets[name]


class ParserTest(unittest.TestCase):
    def test_cafe_units_and_product_mapping(self):
        records = pipeline.parse_cafe(CAFE, "2026-12-21T00:00:00Z")
        by_id = {record["id"]: record for record in records}
        mg = by_id["conab-cafe-MG-2026-7498"]
        self.assertEqual(mg["crop"], "Café Arábica")
        self.assertEqual(mg["area"], 1135.93)
        self.assertEqual(mg["production"], 2097.76)
        self.assertEqual(mg["productivity"], 1848)
        self.assertEqual(by_id["conab-cafe-ES-2026-7090"]["crop"], "Café Conillon")
        self.assertEqual(by_id["conab-cafe-RO-2026-7090"]["crop"], "Café Robusta")
        self.assertNotIn("conab-cafe-NI-2026-7498", by_id)

    def test_graos_all_products_aggregation_and_cotton_forms(self):
        records = pipeline.parse_graos(GRAOS, "2026-12-21T00:00:00Z")
        by_id = {record["id"]: record for record in records}
        self.assertEqual(by_id["conab-graos-4744-MT-2026"]["productivity"], 3500)
        milho = by_id["conab-graos-4742-PR-2026"]
        self.assertEqual(milho["area"], 150)
        self.assertEqual(milho["production"], 800)
        self.assertEqual(milho["productivity"], 5333.33)
        self.assertEqual(
            {record["productId"] for record in records},
            set(pipeline.GRAIN_PRODUCTS),
        )
        self.assertEqual(len(records), 18)
        self.assertTrue(by_id["conab-graos-4586-TO-2026"]["includeInTotals"])
        self.assertFalse(by_id["conab-graos-4585-TO-2026"]["includeInTotals"])
        self.assertFalse(by_id["conab-graos-4724-TO-2026"]["includeInTotals"])

    def test_unknown_product_fails_instead_of_being_omitted(self):
        raw = (HEADER + "2026/27;UNICA;GO;NOVO;9999;10;20;2\n").encode()
        with self.assertRaises(pipeline.PipelineError):
            pipeline.parse_graos(raw, "2026-12-21T00:00:00Z")

    def test_cana_workbook_units_and_uf_only(self):
        records = pipeline.parse_cana_workbook(FakeWorkbook(), "2026-12-21T00:00:00Z")
        self.assertEqual(len(records), 10)
        latest = records[-1]
        self.assertEqual(latest["id"], "conab-cana-SP-2026")
        self.assertEqual(latest["production"], 300000)
        self.assertEqual(latest["area"], 4000)
        self.assertEqual(latest["productivity"], 75000)
        self.assertEqual(latest["category"], "Cana-de-açúcar")

    def test_bad_header_fails(self):
        with self.assertRaises(pipeline.PipelineError):
            pipeline.parse_cafe(b"foo;bar\n1;2\n", "2026-12-21T00:00:00Z")


class FakeResponse:
    status = 200
    headers = Message()

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read(self):
        return b"dados oficiais"


class FetchTest(unittest.TestCase):
    def setUp(self):
        self.source = pipeline.SOURCES[0]
        self.delays = []

    def test_timeout_is_retried_until_source_responds(self):
        outcomes = [
            urllib.error.URLError(TimeoutError("timed out")),
            urllib.error.URLError(ConnectionResetError("connection reset")),
            FakeResponse(),
        ]
        with patch.object(pipeline.urllib.request, "urlopen", side_effect=outcomes) as urlopen:
            raw = pipeline.fetch(self.source, sleep=self.delays.append)
        self.assertEqual(raw, b"dados oficiais")
        self.assertEqual(urlopen.call_count, 3)
        self.assertEqual(self.delays, [5.0, 10.0])

    def test_persistent_timeout_fails_after_all_attempts(self):
        error = urllib.error.URLError(TimeoutError("timed out"))
        with patch.object(pipeline.urllib.request, "urlopen", side_effect=error) as urlopen:
            with self.assertRaisesRegex(pipeline.PipelineError, "após 5 tentativas"):
                pipeline.fetch(self.source, sleep=self.delays.append)
        self.assertEqual(urlopen.call_count, 5)
        self.assertEqual(self.delays, [5.0, 10.0, 20.0, 40.0])

    def test_transient_http_status_is_retried(self):
        headers = Message()
        headers["Retry-After"] = "2"
        outcomes = [
            urllib.error.HTTPError(self.source.url, 503, "indisponível", headers, None),
            FakeResponse(),
        ]
        with patch.object(pipeline.urllib.request, "urlopen", side_effect=outcomes):
            raw = pipeline.fetch(self.source, sleep=self.delays.append)
        self.assertEqual(raw, b"dados oficiais")
        self.assertEqual(self.delays, [2.0])

    def test_certificate_mismatch_is_retried_without_disabling_tls(self):
        error = urllib.error.URLError(
            "[SSL: CERTIFICATE_VERIFY_FAILED] Hostname mismatch"
        )
        with patch.object(
            pipeline.urllib.request, "urlopen", side_effect=[error, FakeResponse()]
        ):
            self.assertEqual(pipeline.fetch(self.source, sleep=self.delays.append), b"dados oficiais")
        self.assertEqual(self.delays, [5.0])

    def test_permanent_http_status_is_not_retried(self):
        error = urllib.error.HTTPError(self.source.url, 404, "não encontrado", Message(), None)
        with patch.object(pipeline.urllib.request, "urlopen", side_effect=error) as urlopen:
            with self.assertRaisesRegex(pipeline.PipelineError, "HTTP 404"):
                pipeline.fetch(self.source, sleep=self.delays.append)
        self.assertEqual(urlopen.call_count, 1)
        self.assertEqual(self.delays, [])


class SnapshotTest(unittest.TestCase):
    def collect_fixture(self, root, collected_at="2026-12-21T00:00:00Z"):
        cafe = root / "cafe.txt"
        graos = root / "graos.txt"
        cana = root / "cana.xls"
        cafe.write_bytes(CAFE)
        graos.write_bytes(GRAOS)
        cana.write_bytes(b"fixture-xls")
        db = root / "data" / "conab.sqlite"
        exported = root / "public" / "data" / "conab-snapshot.json"
        public_db = root / "public" / "data" / "conab.sqlite"
        with patch.dict(pipeline.PARSERS, {"cana": lambda raw, at: [dict(CANA_RECORD)]}):
            result = pipeline.collect(
                db, exported, public_db,
                {"cafe": cafe, "graos": graos, "cana": cana},
                collected_at,
            )
        return result, db, exported, public_db, cafe, graos, cana

    def test_collect_export_check_and_no_change(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (changed, snapshot), db, exported, public_db, *_ = self.collect_fixture(root)
            self.assertTrue(changed)
            self.assertEqual(snapshot["schemaVersion"], 2)
            self.assertEqual(len(snapshot["products"]), 21)
            self.assertEqual(len(snapshot["records"]), 22)
            self.assertEqual(json.loads(exported.read_text()), snapshot)
            self.assertEqual(public_db.read_bytes(), db.read_bytes())

            with sqlite3.connect(db) as conn:
                self.assertEqual(conn.execute("PRAGMA user_version").fetchone()[0], 2)
                self.assertEqual(conn.execute("SELECT COUNT(*) FROM sources").fetchone()[0], 3)
                self.assertEqual(conn.execute("SELECT COUNT(*) FROM products").fetchone()[0], 21)
                self.assertEqual(conn.execute("SELECT COUNT(*) FROM records").fetchone()[0], 22)
                indexes = {row[1] for row in conn.execute("PRAGMA index_list(records)")}
                self.assertIn("idx_records_year_state_crop", indexes)
                self.assertIn("idx_records_product", indexes)

            before = db.read_bytes()
            (changed, _), *_ = self.collect_fixture(root, "2026-12-22T00:00:00Z")
            self.assertFalse(changed)
            self.assertEqual(db.read_bytes(), before)

    def test_failed_collect_preserves_snapshot(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _, db, exported, public_db, cafe, graos, cana = self.collect_fixture(root)
            before = (db.read_bytes(), exported.read_bytes(), public_db.read_bytes())
            graos.write_bytes(b"quebrado")
            with patch.dict(pipeline.PARSERS, {"cana": lambda raw, at: [dict(CANA_RECORD)]}):
                with self.assertRaises(pipeline.PipelineError):
                    pipeline.collect(
                        db, exported, public_db,
                        {"cafe": cafe, "graos": graos, "cana": cana},
                        "2026-12-22T00:00:00Z",
                    )
            self.assertEqual(
                before,
                (db.read_bytes(), exported.read_bytes(), public_db.read_bytes()),
            )


if __name__ == "__main__":
    unittest.main()
