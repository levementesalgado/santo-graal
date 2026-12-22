import json
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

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
GRAOS = (
    HEADER
    + "2026/27;1A SAFRA;MT;SOJA;4744;1000;3500;3.5\n"
    + "2026/27;1A SAFRA;PR;MILHO;4742;100;600;6\n"
    + "2026/27;2A SAFRA;PR;MILHO;4742;50;200;4\n"
    + "2026/27;UNICA;TO;ALGODAO EM CAROCO;4585;10;30;3\n"
    + "2026/27;UNICA;TO;ALGODAO EM PLUMA;4586;10;18;1.8\n"
).encode()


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

    def test_graos_units_aggregation_and_cotton_choice(self):
        records = pipeline.parse_graos(GRAOS, "2026-12-21T00:00:00Z")
        by_id = {record["id"]: record for record in records}
        self.assertEqual(by_id["conab-soja-MT-2026"]["productivity"], 3500)
        milho = by_id["conab-milho-PR-2026"]
        self.assertEqual(milho["area"], 150)
        self.assertEqual(milho["production"], 800)
        self.assertEqual(milho["productivity"], 5333.33)
        self.assertEqual(by_id["conab-algodao-TO-2026"]["crop"], "Algodão em pluma")
        self.assertEqual(len(records), 3)

    def test_bad_header_fails(self):
        with self.assertRaises(pipeline.PipelineError):
            pipeline.parse_cafe(b"foo;bar\n1;2\n", "2026-12-21T00:00:00Z")


class SnapshotTest(unittest.TestCase):
    def test_collect_export_check_and_no_change(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            cafe = root / "cafe.txt"
            graos = root / "graos.txt"
            cafe.write_bytes(CAFE)
            graos.write_bytes(GRAOS)
            db = root / "data" / "conab.sqlite"
            exported = root / "public" / "data" / "conab-snapshot.json"
            public_db = root / "public" / "data" / "conab.sqlite"

            changed, snapshot = pipeline.collect(
                db, exported, public_db,
                {"cafe": cafe, "graos": graos},
                "2026-12-21T00:00:00Z",
            )
            self.assertTrue(changed)
            self.assertEqual(len(snapshot["records"]), 6)
            self.assertEqual(json.loads(exported.read_text()), snapshot)
            self.assertEqual(public_db.read_bytes(), db.read_bytes())

            with sqlite3.connect(db) as conn:
                self.assertEqual(conn.execute("PRAGMA user_version").fetchone()[0], 1)
                self.assertEqual(conn.execute("SELECT COUNT(*) FROM sources").fetchone()[0], 2)
                self.assertEqual(conn.execute("SELECT COUNT(*) FROM records").fetchone()[0], 6)
                indexes = {row[1] for row in conn.execute("PRAGMA index_list(records)")}
                self.assertIn("idx_records_year_state_crop", indexes)

            before = db.read_bytes()
            changed, _ = pipeline.collect(
                db, exported, public_db,
                {"cafe": cafe, "graos": graos},
                "2026-12-22T00:00:00Z",
            )
            self.assertFalse(changed)
            self.assertEqual(db.read_bytes(), before)

    def test_failed_collect_preserves_snapshot(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            cafe = root / "cafe.txt"
            graos = root / "graos.txt"
            cafe.write_bytes(CAFE)
            graos.write_bytes(GRAOS)
            db = root / "conab.sqlite"
            exported = root / "snapshot.json"
            public_db = root / "public.sqlite"
            pipeline.collect(
                db, exported, public_db,
                {"cafe": cafe, "graos": graos},
                "2026-12-21T00:00:00Z",
            )
            before = (db.read_bytes(), exported.read_bytes(), public_db.read_bytes())
            graos.write_bytes(b"quebrado")
            with self.assertRaises(pipeline.PipelineError):
                pipeline.collect(
                    db, exported, public_db,
                    {"cafe": cafe, "graos": graos},
                    "2026-12-22T00:00:00Z",
                )
            self.assertEqual(
                before,
                (db.read_bytes(), exported.read_bytes(), public_db.read_bytes()),
            )


if __name__ == "__main__":
    unittest.main()
