import contextlib
import hashlib
import io
import json
import shutil
import tempfile
import unittest
from pathlib import Path

from tools.historical_ingest.dry_run import (
    PackageError,
    inspect_package,
    main,
    redacted_report,
    render_report,
)


FIXTURE = Path(__file__).parent / "fixtures" / "historical_package_synthetic"


class HistoricalIngestionDryRunTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.package = Path(self.temp_dir.name) / "package"
        shutil.copytree(FIXTURE, self.package)

    def tearDown(self):
        self.temp_dir.cleanup()

    def manifest(self):
        path = self.package / "manifest.json"
        return json.loads(path.read_text(encoding="utf-8"))

    def write_manifest(self, manifest):
        (self.package / "manifest.json").write_text(
            json.dumps(manifest), encoding="utf-8"
        )

    def records(self):
        path = self.package / "records.jsonl"
        return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]

    def write_records(self, records):
        (self.package / "records.jsonl").write_text(
            "".join(json.dumps(record) + "\n" for record in records),
            encoding="utf-8",
        )

    def issue_codes(self, result):
        return {issue["code"] for issue in result["report"]["issues"]}

    def test_synthetic_fixture_reports_duplicates_conflicts_and_relationships(self):
        result = inspect_package(self.package)
        report = result["report"]
        self.assertTrue(report["dry_run_only"])
        self.assertFalse(report["live_store_modified"])
        self.assertEqual(report["records_seen"], 4)
        self.assertEqual(report["counts"]["conflicting_records"], 2)
        self.assertEqual(report["counts"]["duplicate_candidate_records"], 2)
        self.assertEqual(report["counts"]["relationships_resolved"], 1)
        self.assertEqual(report["counts"]["supported_artifacts"], 4)
        self.assertIn("exact-duplicate-artifact", self.issue_codes(result))
        self.assertEqual(result["records"][0]["record"]["decision_status"], "proposed")
        self.assertEqual(result["records"][0]["record"]["temporal_status"], "historical")
        self.assertEqual(
            result["records"][2]["record"]["verification_status"], "verified"
        )

    def test_dry_run_does_not_modify_package_and_report_is_redacted(self):
        def snapshot():
            return {
                path.relative_to(self.package).as_posix(): path.read_bytes()
                for path in self.package.rglob("*")
                if path.is_file()
            }

        before = snapshot()
        result = inspect_package(self.package)
        rendered = render_report(result)
        after = snapshot()
        self.assertEqual(before, after)
        self.assertNotIn("Synthetic planning note", rendered)
        self.assertNotIn("SYN-SOURCE-1", json.dumps(redacted_report(result)))
        self.assertIn("no application data modified", rendered)

    def test_invalid_jsonl_and_missing_provenance_are_reported(self):
        records = self.records()
        records[2]["source_refs"] = ["SYNTH-MISSING-SOURCE"]
        self.write_records(records)
        with (self.package / "records.jsonl").open("a", encoding="utf-8") as handle:
            handle.write('{"record_id":\n')

        result = inspect_package(self.package)
        outcomes = result["report"]["record_outcomes"]
        self.assertEqual(outcomes[2]["outcome"], "rejected")
        self.assertEqual(outcomes[-1]["outcome"], "rejected")
        self.assertIn("unknown-source-reference", self.issue_codes(result))
        self.assertIn("invalid-jsonl-row", self.issue_codes(result))

    def test_broken_relationship_is_retained_and_reported(self):
        records = self.records()
        records[0]["relationships"] = [{
            "target_record_id": "SYNTH-MISSING-RECORD",
            "relation_type": "derived-from",
            "evidence_source_refs": [],
        }]
        self.write_records(records)

        result = inspect_package(self.package)
        self.assertIn("broken-reference", self.issue_codes(result))
        self.assertIn("relationship-evidence-missing", self.issue_codes(result))
        self.assertFalse(result["report"]["relationships"][0]["resolved"])
        self.assertEqual(result["report"]["counts"]["relationships_missing_evidence"], 1)

    def test_same_record_id_with_date_or_status_difference_is_conflicting(self):
        records = self.records()
        records[1]["record_id"] = records[0]["record_id"]
        records[1]["title"] = records[0]["title"]
        records[1]["content"] = records[0]["content"]
        self.write_records(records)

        result = inspect_package(self.package)
        codes = self.issue_codes(result)
        self.assertIn("duplicate-record-id", codes)
        self.assertIn("date-or-status-conflict", codes)
        self.assertEqual(result["report"]["counts"]["conflicting_records"], 2)

    def test_restricted_records_are_flagged_without_exposing_content(self):
        records = self.records()
        records[2]["privacy_class"] = "hum-private"
        fake_token = "ghp_" + "1" * 24
        records[2]["content"] = "Synthetic private text " + fake_token
        self.write_records(records)

        result = inspect_package(self.package)
        report_text = json.dumps(redacted_report(result))
        self.assertIn("privacy-review-required", report_text)
        self.assertIn("sensitive-content-review-required", report_text)
        self.assertNotIn("Synthetic private text", report_text)
        self.assertNotIn(fake_token, report_text)

    def test_artifact_checksum_and_unsupported_format_are_reported(self):
        artifact = self.package / "artifacts" / "sample-a.md"
        artifact.write_text("changed bytes", encoding="utf-8")
        unsupported = self.package / "artifacts" / "opaque.pdf"
        unsupported.write_bytes(b"synthetic opaque fixture")
        digest = hashlib.sha256(unsupported.read_bytes()).hexdigest()
        manifest = self.manifest()
        manifest["artifacts"].append({
            "artifact_id": "SYN-ARTIFACT-5",
            "path": "artifacts/opaque.pdf",
            "source_id": "SYN-SOURCE-1",
            "media_type": "application/pdf",
            "sha256": digest,
        })
        self.write_manifest(manifest)

        result = inspect_package(self.package)
        self.assertIn("artifact-checksum-mismatch", self.issue_codes(result))
        self.assertIn("unsupported-artifact-format", self.issue_codes(result))
        self.assertEqual(result["report"]["counts"]["unsupported_artifacts"], 1)

    def test_source_manifest_artifact_links_are_validated(self):
        source_path = self.package / "sources.json"
        data = json.loads(source_path.read_text(encoding="utf-8"))
        data["sources"][0]["artifact_ids"] = ["SYNTH-MISSING-ARTIFACT"]
        data["sources"][1]["artifact_ids"] = ["SYN-ARTIFACT-1"]
        source_path.write_text(json.dumps(data), encoding="utf-8")

        result = inspect_package(self.package)
        codes = self.issue_codes(result)
        self.assertIn("broken-artifact-reference", codes)
        self.assertIn("mismatched-artifact-source", codes)

    def test_repeated_source_identifier_is_flagged_without_merging(self):
        source_path = self.package / "sources.json"
        data = json.loads(source_path.read_text(encoding="utf-8"))
        data["sources"][1]["original_identifier"] = data["sources"][0]["original_identifier"]
        data["sources"][1]["original_title"] = data["sources"][0]["original_title"]
        data["sources"][1]["source_date"] = data["sources"][0]["source_date"]
        source_path.write_text(json.dumps(data), encoding="utf-8")

        result = inspect_package(self.package)
        codes = self.issue_codes(result)
        self.assertIn("duplicate-source-identifier-candidate", codes)
        self.assertEqual(len(result["sources"]), 4)

    def test_malformed_typed_values_do_not_crash_validator(self):
        manifest = self.manifest()
        manifest["artifacts"][0]["source_id"] = ["not", "an", "id"]
        self.write_manifest(manifest)

        result = inspect_package(self.package)
        self.assertIn("artifact-source-not-found", self.issue_codes(result))

    def test_unsafe_artifact_path_is_reported_without_reading_outside_package(self):
        manifest = self.manifest()
        manifest["artifacts"][0]["path"] = "../outside.md"
        self.write_manifest(manifest)

        result = inspect_package(self.package)
        self.assertIn("unsafe-package-path", self.issue_codes(result))

    def test_manifest_path_collision_is_package_fatal_and_cli_reports_failure(self):
        manifest = self.manifest()
        manifest["records"] = "manifest.json"
        self.write_manifest(manifest)
        with self.assertRaises(PackageError) as error:
            inspect_package(self.package)
        self.assertEqual(error.exception.code, "manifest-path-collision")

        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            exit_code = main([str(self.package), "--json"])
        self.assertEqual(exit_code, 2)
        self.assertIn('"fatal_error": "manifest-path-collision"', output.getvalue())


if __name__ == "__main__":
    unittest.main()
