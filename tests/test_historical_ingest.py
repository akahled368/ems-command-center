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
    _report_digest,
    inspect_package,
    main,
    redacted_report,
    render_report,
)


FIXTURE = Path(__file__).parent / "fixtures" / "historical_package_synthetic"


class _PackageCase(unittest.TestCase):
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



class HistoricalIngestionDryRunTests(_PackageCase):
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

    def test_report_digest_is_stable_and_covers_the_redacted_report(self):
        result = inspect_package(self.package)
        redacted = redacted_report(result)
        digest = redacted.pop("report_sha256")
        canonical = json.dumps(
            redacted, sort_keys=True, separators=(",", ":"), ensure_ascii=True,
            allow_nan=False,
        ).encode("ascii")
        self.assertRegex(digest, r"^[a-f0-9]{64}$")
        self.assertEqual(digest, hashlib.sha256(canonical).hexdigest())
        self.assertEqual(
            digest,
            redacted_report(inspect_package(self.package))["report_sha256"],
        )
        rendered = render_report(result)
        self.assertIn(digest, rendered)
        self.assertIn("unsigned; not an approval", rendered)

        with (self.package / "records.jsonl").open("a", encoding="utf-8") as handle:
            handle.write("not json\n")
        changed_digest = redacted_report(inspect_package(self.package))["report_sha256"]
        self.assertNotEqual(digest, changed_digest)

    def test_report_digest_sorts_keys_and_preserves_optional_field_semantics(self):
        first = {
            "counts": {"warning": 1, "error": 0},
            "issues": [{"code": "sample", "where": None}],
            "optional": None,
        }
        reordered = {
            "optional": None,
            "issues": [{"where": None, "code": "sample"}],
            "counts": {"error": 0, "warning": 1},
        }
        self.assertEqual(_report_digest(first), _report_digest(reordered))
        self.assertNotEqual(
            _report_digest(first),
            _report_digest({"counts": first["counts"], "issues": first["issues"]}),
        )
        self.assertNotEqual(
            _report_digest(first),
            _report_digest({**first, "optional": False}),
        )
        with self.assertRaises(ValueError):
            _report_digest({"invalid": float("nan")})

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


class HistoricalIngestionHardeningTests(_PackageCase):
    """Regression tests for review defects on PR #3 (inherits the fixture helpers)."""

    def outcomes(self, result):
        return {o["row"]: o for o in result["report"]["record_outcomes"]}

    def rel(self, rec, target):
        rec["relationships"] = rec.get("relationships", []) + [
            {"target_record_id": target, "relation_type": "supports", "evidence_source_refs": ["SYN-SOURCE-1"]}]

    def test_duplicate_source_id_makes_every_reference_ambiguous_not_first_wins(self):
        sp = self.package / "sources.json"
        data = json.loads(sp.read_text(encoding="utf-8"))
        clone = dict(data["sources"][0]); clone["original_title"] = "Different"
        data["sources"].append(clone)
        sp.write_text(json.dumps(data), encoding="utf-8")
        dup = data["sources"][0]["source_id"]
        records = self.records()
        affected = [i for i, r in enumerate(records) if dup in r["source_refs"]]
        self.assertTrue(affected)
        result = inspect_package(self.package)
        out = self.outcomes(result)
        for i in affected:
            o = out[i + 1]
            self.assertIn("ambiguous-source-reference", o["issue_codes"])
            self.assertEqual(o["outcome"], "rejected")
        unaffected = [i for i, r in enumerate(records) if dup not in r["source_refs"]]
        for i in unaffected:
            self.assertNotIn("ambiguous-source-reference", out[i + 1]["issue_codes"])
        self.assertIn("duplicate-source-id", self.issue_codes(result))

    def test_duplicate_source_id_makes_relationship_evidence_and_artifacts_ambiguous(self):
        sp = self.package / "sources.json"
        data = json.loads(sp.read_text(encoding="utf-8"))
        data["sources"].append(dict(data["sources"][0]))
        sp.write_text(json.dumps(data), encoding="utf-8")
        records = self.records()
        records[2]["relationships"] = [{"target_record_id": records[3]["record_id"], "relation_type": "supports",
                                        "evidence_source_refs": [data["sources"][0]["source_id"]]}]
        self.write_records(records)
        result = inspect_package(self.package)
        self.assertIn("ambiguous-source-reference", self.outcomes(result)[3]["issue_codes"])
        self.assertFalse(result["report"]["relationships"][0]["has_evidence"])
        artifact_issue = [i for i in result["report"]["issues"] if i["code"] == "ambiguous-source-reference" and "artifact_index" in i]
        self.assertTrue(artifact_issue)

    def _cycle_codes(self, edges):
        records = self.records()
        ids = {"A": records[0], "B": records[1], "C": records[2]}
        for r in records:
            r["relationships"] = []
        for a, b in edges:
            self.rel(ids[a], ids[b]["record_id"])
        self.write_records(records)
        out = self.outcomes(inspect_package(self.package))
        return {name: "relationship-cycle" in out[i + 1]["issue_codes"] for i, name in enumerate("ABC")}

    def test_cycle_marks_only_real_cycle_edges(self):
        # A->B, B->C, C->B : only B and C own cycle edges; A only leads into the cycle.
        self.assertEqual(self._cycle_codes([("A", "B"), ("B", "C"), ("C", "B")]), {"A": False, "B": True, "C": True})

    def test_acyclic_chain_has_no_cycle(self):
        self.assertEqual(self._cycle_codes([("A", "B"), ("B", "C")]), {"A": False, "B": False, "C": False})

    def test_full_triangle_and_self_loop_are_cycles(self):
        self.assertEqual(self._cycle_codes([("A", "B"), ("B", "C"), ("C", "A")]), {"A": True, "B": True, "C": True})
        self.assertEqual(self._cycle_codes([("A", "A")]), {"A": True, "B": False, "C": False})

    def test_long_chain_cycle_detection_does_not_recurse(self):
        records = self.records()
        base = records[2]
        n = 3000
        rows = []
        for i in range(n):
            r = json.loads(json.dumps(base))
            r["record_id"] = f"CHAIN-{i}"; r["title"] = f"zz{i}alpha"
            r["relationships"] = [{"target_record_id": f"CHAIN-{(i + 1) % n}", "relation_type": "supports",
                                   "evidence_source_refs": ["SYN-SOURCE-1"]}]
            rows.append(r)
        self.write_records(rows)
        result = inspect_package(self.package)
        self.assertIn("relationship-cycle", result["report"]["record_outcomes"][0]["issue_codes"])

    def test_same_id_identical_content_is_duplicate_candidate_not_rejected_or_merged(self):
        records = self.records()
        records.append(json.loads(json.dumps(records[2])))
        self.write_records(records)
        result = inspect_package(self.package)
        out = self.outcomes(result)
        for row in (3, 5):
            self.assertEqual(out[row]["outcome"], "duplicate_candidate", out[row])
        self.assertEqual(len(result["records"]), 5)  # nothing merged or dropped
        self.assertFalse(result["report"]["live_store_modified"])

    def test_same_id_different_content_is_conflict(self):
        records = self.records()
        other = json.loads(json.dumps(records[2])); other["title"] = "A totally different title"
        records.append(other)
        self.write_records(records)
        out = self.outcomes(inspect_package(self.package))
        for row in (3, 5):
            self.assertEqual(out[row]["outcome"], "conflicting", out[row])
            self.assertIn("same-id-content-conflict", out[row]["issue_codes"])

    def test_relationship_to_ambiguous_record_id_is_not_resolved_to_first(self):
        records = self.records()
        records.append(json.loads(json.dumps(records[2])))
        records[0]["relationships"] = [{"target_record_id": records[2]["record_id"], "relation_type": "supports",
                                        "evidence_source_refs": ["SYN-SOURCE-1"]}]
        self.write_records(records)
        result = inspect_package(self.package)
        rel = result["report"]["relationships"][0]
        self.assertFalse(rel["resolved"]); self.assertTrue(rel["ambiguous"]); self.assertIsNone(rel["to_record_row"])
        self.assertIn("ambiguous-relationship-target", self.outcomes(result)[1]["issue_codes"])

    def _assert_safe_failure(self, fn_or_args):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = main(fn_or_args)
        text = out.getvalue()
        self.assertEqual(code, 2)
        self.assertNotIn("Traceback", text)
        self.assertNotIn(str(self.package), text)
        return text

    def test_deeply_nested_record_is_rejected_row_not_crash(self):
        deep = "[" * 5000 + "]" * 5000
        (self.package / "records.jsonl").write_text(
            '{"record_id":"X","title":"t","content":' + deep + "}\n", encoding="utf-8")
        result = inspect_package(self.package)
        self.assertEqual(result["report"]["record_outcomes"][0]["outcome"], "rejected")
        self.assertIn("invalid-jsonl-row", result["report"]["record_outcomes"][0]["issue_codes"])

    def test_moderately_deep_record_is_rejected_by_depth_limit(self):
        deep = "[" * 100 + "]" * 100
        (self.package / "records.jsonl").write_text('{"record_id":"X","content":' + deep + "}\n", encoding="utf-8")
        result = inspect_package(self.package)
        self.assertEqual(result["report"]["record_outcomes"][0]["outcome"], "rejected")

    def test_deep_manifest_json_is_safe_fatal(self):
        (self.package / "manifest.json").write_text("[" * 100000, encoding="utf-8")
        with self.assertRaises(PackageError) as ctx:
            inspect_package(self.package)
        self.assertEqual(ctx.exception.code, "invalid-manifest")
        text = self._assert_safe_failure([str(self.package)])
        self.assertIn("invalid-manifest", text)

    def test_deep_source_manifest_and_artifact_are_safe(self):
        (self.package / "sources.json").write_text('{"sources":' + "[" * 100000 + "}", encoding="utf-8")
        with self.assertRaises(PackageError) as ctx:
            inspect_package(self.package)
        self.assertEqual(ctx.exception.code, "invalid-source-manifest")

    def test_deep_json_artifact_is_reported_not_crash(self):
        art = self.package / "artifacts" / "sample.json"
        art.write_text("[" * 100000, encoding="utf-8")
        manifest = self.manifest()
        for a in manifest["artifacts"]:
            if a["path"].endswith("sample.json"):
                a["sha256"] = hashlib.sha256(art.read_bytes()).hexdigest()
        self.write_manifest(manifest)
        result = inspect_package(self.package)
        self.assertIn("invalid-artifact-json", self.issue_codes(result))

    def test_nul_and_invalid_paths_are_coded_errors(self):
        for bad in ("a\0b", "", "/abs", "..", "x" * 5000, 5, None):
            manifest = self.manifest()
            manifest["artifacts"][0]["path"] = bad
            self.write_manifest(manifest)
            result = inspect_package(self.package)
            codes = self.issue_codes(result)
            self.assertTrue({"unsafe-package-path", "invalid-or-duplicate-artifact-path"} & codes, (bad, codes))
        manifest = self.manifest(); manifest["records"] = "rec\0.jsonl"; self.write_manifest(manifest)
        with self.assertRaises(PackageError) as ctx:
            inspect_package(self.package)
        self.assertEqual(ctx.exception.code, "unsafe-package-path")
        with self.assertRaises(PackageError) as ctx:
            inspect_package("pack\0age")
        self.assertEqual(ctx.exception.code, "package-directory-unavailable")

    def test_nonexistent_and_file_package_paths_are_coded(self):
        for bad in (self.package / "nope", self.package / "manifest.json"):
            with self.assertRaises(PackageError) as ctx:
                inspect_package(bad)
            self.assertTrue(ctx.exception.code.startswith("package-directory"))

    def test_cli_json_adds_digest_without_removing_existing_report_fields(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            self.assertEqual(main([str(self.package), "--json"]), 0)
        report = json.loads(out.getvalue())
        self.assertTrue({
            "dry_run_only", "live_store_modified", "package_version",
            "records_seen", "records_parsed", "counts", "record_outcomes",
            "duplicate_candidates", "relationships", "issues",
        }.issubset(report))
        self.assertRegex(report["report_sha256"], r"^[a-f0-9]{64}$")
        self.assertIs(report["dry_run_only"], True)
        self.assertIs(report["live_store_modified"], False)

    def test_invalid_utf8_surrogates_and_huge_numbers_do_not_crash(self):
        lines = [
            b'{"record_id":"R1","title":"\xff\xfe bad bytes"}\n',
            '{"record_id":"R2","title":"lone \\ud800 surrogate","content":"\\udfff"}\n'.encode(),
            b'{"record_id":"R3","title":"big","n":' + b"9" * 6000 + b"}\n",
            b"\x00\x00\n",
        ]
        (self.package / "records.jsonl").write_bytes(b"".join(lines))
        result = inspect_package(self.package)
        self.assertEqual(result["report"]["records_seen"], 4)
        text = json.dumps(redacted_report(result))
        self.assertNotIn("surrogate", text)
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            self.assertEqual(main([str(self.package), "--json"]), 0)
        self.assertNotIn("Traceback", out.getvalue())

    def test_unexpected_exception_is_masked_without_traceback_or_path(self):
        from unittest import mock
        import tools.historical_ingest.dry_run as dr
        with mock.patch.object(dr, "_validate_records", side_effect=RuntimeError("SECRET-CONTENT /private/path")):
            with self.assertRaises(PackageError) as ctx:
                inspect_package(self.package)
            self.assertEqual(ctx.exception.code, "unexpected-internal-error")
            self.assertNotIn("SECRET", str(ctx.exception))
            text = self._assert_safe_failure([str(self.package)])
            self.assertNotIn("SECRET", text)
            self.assertIn("unexpected-internal-error", text)

    def test_recursion_and_value_errors_are_masked(self):
        from unittest import mock
        import tools.historical_ingest.dry_run as dr
        for exc, code in ((RecursionError("x"), "package-too-deeply-nested"), (ValueError("embedded null byte"), "invalid-package-input"),
                          (MemoryError(), "resource-limit-exceeded")):
            with mock.patch.object(dr, "_validate_records", side_effect=exc):
                with self.assertRaises(PackageError) as ctx:
                    inspect_package(self.package)
                self.assertEqual(ctx.exception.code, code)

    def test_records_file_size_limit(self):
        from unittest import mock
        import tools.historical_ingest.dry_run as dr
        with mock.patch.object(dr, "MAX_RECORDS_FILE_BYTES", 100):
            with self.assertRaises(PackageError) as ctx:
                inspect_package(self.package)
        self.assertEqual(ctx.exception.code, "records-file-too-large")

    def test_record_count_limit(self):
        from unittest import mock
        import tools.historical_ingest.dry_run as dr
        with mock.patch.object(dr, "MAX_RECORD_LINES", 2):
            with self.assertRaises(PackageError) as ctx:
                inspect_package(self.package)
        self.assertEqual(ctx.exception.code, "too-many-records")

    def test_per_record_relationship_limit_rejects_record_only(self):
        from unittest import mock
        import tools.historical_ingest.dry_run as dr
        records = self.records()
        records[0]["relationships"] = [{"target_record_id": records[1]["record_id"], "relation_type": "supports",
                                        "evidence_source_refs": ["SYN-SOURCE-1"]}] * 5
        self.write_records(records)
        with mock.patch.object(dr, "MAX_RELATIONSHIPS_PER_RECORD", 3):
            result = inspect_package(self.package)
        self.assertEqual(self.outcomes(result)[1]["outcome"], "rejected")
        self.assertIn("too-many-relationships", self.outcomes(result)[1]["issue_codes"])

    def test_source_artifact_and_issue_limits(self):
        from unittest import mock
        import tools.historical_ingest.dry_run as dr
        with mock.patch.object(dr, "MAX_SOURCES", 1):
            with self.assertRaises(PackageError) as ctx:
                inspect_package(self.package)
        self.assertEqual(ctx.exception.code, "too-many-sources")
        with mock.patch.object(dr, "MAX_ARTIFACTS", 1):
            with self.assertRaises(PackageError) as ctx:
                inspect_package(self.package)
        self.assertEqual(ctx.exception.code, "too-many-artifacts")
        with mock.patch.object(dr, "MAX_ISSUES", 2):
            result = inspect_package(self.package)
        self.assertEqual(len(result["report"]["issues"]), 2)
        self.assertTrue(result["report"]["issues_truncated"])
        with mock.patch.object(dr, "MAX_PACKAGE_FILES", 1):
            with self.assertRaises(PackageError) as ctx:
                inspect_package(self.package)
        self.assertEqual(ctx.exception.code, "too-many-package-files")

    def test_many_similar_titles_stay_within_resource_budget(self):
        import time
        records = self.records()
        rows = []
        for i in range(3000):
            r = json.loads(json.dumps(records[2])); r["record_id"] = f"SIM-{i}"; r["title"] = f"Chain node {i} unique{i}"
            rows.append(r)
        self.write_records(rows)
        start = time.time()
        result = inspect_package(self.package)
        self.assertLess(time.time() - start, 12)
        self.assertEqual(result["report"]["records_seen"], 3000)

    def _source_case(self, mutate):
        sp = self.package / "sources.json"
        data = json.loads(sp.read_text(encoding="utf-8"))
        mutate(data["sources"][0])
        sp.write_text(json.dumps(data), encoding="utf-8")
        sid = data["sources"][0]["source_id"]
        records = self.records()
        row = next(i for i, r in enumerate(records) if sid in r["source_refs"]) + 1
        result = inspect_package(self.package)
        return result, self.outcomes(result)[row], sid

    def test_source_known_with_date_has_no_date_warning(self):
        result, out, _ = self._source_case(lambda src: None)
        self.assertNotIn("missing-provenance", out["issue_codes"])
        self.assertNotIn("source-date-unknown", out["issue_codes"])

    def test_source_identifiable_without_date_is_warning_not_rejection(self):
        for mutate in (lambda s_: s_.update(source_date=None), lambda s_: s_.pop("source_date")):
            result, out, _ = self._source_case(mutate)
            self.assertNotEqual(out["outcome"], "rejected", out)
            self.assertNotIn("missing-provenance", out["issue_codes"])
            self.assertIn("source-date-unknown", out["issue_codes"])
            issues = [i for i in result["report"]["issues"] if i["code"] == "source-date-unknown"]
            self.assertTrue(issues and all(i["severity"] == "warning" for i in issues))
            self.assertNotIn("source-missing-fields", self.issue_codes(result))

    def test_malformed_non_null_source_date_is_still_a_data_error(self):
        result, out, _ = self._source_case(lambda s_: s_.update(source_date="31/02/2020"))
        self.assertEqual(out["outcome"], "rejected")

    def test_unidentifiable_source_is_rejected_even_without_date_question(self):
        for mutate in (lambda s_: s_.update(original_identifier="", source_date=None),
                       lambda s_: s_.update(original_title=None, source_date=None),
                       lambda s_: s_.update(source_type="", source_date=None),
                       lambda s_: s_.pop("original_identifier")):
            result, out, _ = self._source_case(mutate)
            self.assertEqual(out["outcome"], "rejected", out)
            self.assertIn("missing-provenance", out["issue_codes"])

    def test_unknown_source_reference_is_rejected(self):
        records = self.records()
        records[0]["source_refs"] = ["NO-SUCH-SOURCE"]
        self.write_records(records)
        out = self.outcomes(inspect_package(self.package))[1]
        self.assertEqual(out["outcome"], "rejected")
        self.assertIn("unknown-source-reference", out["issue_codes"])

    def test_dry_run_proves_no_write_and_has_no_apply_path(self):
        import hashlib as h
        def tree():
            return {str(p.relative_to(self.package)): h.sha256(p.read_bytes()).hexdigest()
                    for p in sorted(self.package.rglob("*")) if p.is_file()}
        before = tree()
        result = inspect_package(self.package)
        self.assertEqual(tree(), before)
        self.assertIs(result["report"]["live_store_modified"], False)
        self.assertIs(result["report"]["dry_run_only"], True)
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            main([str(self.package), "--json"])
        cli_report = json.loads(out.getvalue())
        self.assertIs(cli_report["live_store_modified"], False)
        self.assertRegex(cli_report["report_sha256"], r"^[a-f0-9]{64}$")
        import tools.historical_ingest.dry_run as dr
        self.assertFalse([n for n in dir(dr) if n.lower() in ("apply", "import_package", "write_store", "commit")])
        src = Path(dr.__file__).read_text(encoding="utf-8")
        for forbidden in ("open(\"w", ".write_text(", ".write_bytes(", "os.remove", "shutil", "unlink(", "mkdir("):
            self.assertNotIn(forbidden, src)


if __name__ == "__main__":
    unittest.main()


class ReconstructedPackageTests(unittest.TestCase):
    """The committed reconstructed GitHub-history package must keep dry-running cleanly and match its checksums."""

    ROOT = Path(__file__).resolve().parents[1] / "history-packages" / "reconstructed-github-pr-history-2026-12-17"

    def test_checksums_match(self):
        for line in (self.ROOT / "SHA256SUMS").read_text(encoding="utf-8").splitlines():
            digest, name = line.split("  ", 1)
            self.assertEqual(hashlib.sha256((self.ROOT / name).read_bytes()).hexdigest(), digest, name)

    def test_dry_run_is_clean_and_labelled_reconstructed(self):
        result = inspect_package(self.ROOT)
        report = redacted_report(result)
        self.assertEqual(report["records_seen"], 18)
        self.assertEqual(report["records_parsed"], 18)
        self.assertEqual(report["counts"]["accepted_for_review"], 18)
        self.assertTrue(report["dry_run_only"])
        self.assertFalse(report["live_store_modified"])
        self.assertEqual(report["counts"]["rejected"], 0)
        self.assertEqual(report["counts"]["conflicting"], 0)
        self.assertIn("RECONSTRUCTED", (self.ROOT / "README.md").read_text(encoding="utf-8"))
