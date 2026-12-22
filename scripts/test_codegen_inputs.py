"""Offline tests for scripts/codegen-inputs.py in the monorepo layout."""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

_spec = importlib.util.spec_from_file_location(
    "codegen_inputs", Path(__file__).with_name("codegen-inputs.py")
)
codegen_inputs = importlib.util.module_from_spec(_spec)  # type: ignore[arg-type]
sys.modules["codegen_inputs"] = codegen_inputs
_spec.loader.exec_module(codegen_inputs)  # type: ignore[union-attr]

Document = codegen_inputs.Document


def test_every_openapi_document_has_a_row() -> None:
    assert codegen_inputs.rule_a() == []


def test_every_consumer_matches_the_table() -> None:
    assert codegen_inputs.rule_b() == []


def test_unlisted_document_fails_rule_a(tmp_path: Path) -> None:
    openapi = tmp_path / "openapi"
    openapi.mkdir(parents=True)
    (openapi / "a.yaml").write_text("openapi: 3.1.0\n", encoding="utf-8")
    (openapi / "b.yaml").write_text("openapi: 3.1.0\n", encoding="utf-8")
    table = {"openapi/a.yaml": Document(consumers=("ui",))}
    problems = codegen_inputs.rule_a(tmp_path, table=table, consumers=("ui",))
    assert any("openapi/b.yaml" in p for p in problems)
