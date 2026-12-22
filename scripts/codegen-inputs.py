"""Verify that every OpenAPI document under contracts/openapi/ is accounted for
in workspace code generation (`scripts/codegen.py` and `packages/ui/scripts/codegen.mjs`).

Rule A: every `openapi/*.yaml` and `openapi/components/*.yaml` under `contracts/`
has a row in `TABLE`, and every row names a file that exists and is reached or
explains why nobody generates it.

Rule B: every consumer's configured OpenAPI inputs match `TABLE` exactly.
"""

from __future__ import annotations

import ast
import re
import sys
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTRACTS = ROOT / "contracts"


@dataclass(frozen=True)
class Document:
    consumers: tuple[str, ...] = ()
    reached_through: tuple[str, ...] = ()
    why_not: str = ""


CONSUMERS: tuple[str, ...] = (
    "agent",
    "control",
    "gateway",
    "inference-driver",
    "library",
    "site-host",
    "store",
    "tool-driver",
    "ui",
    "workbench",
)

TABLE: dict[str, Document] = {
    "openapi/agent.yaml": Document(consumers=("agent", "control", "ui")),
    "openapi/control.yaml": Document(consumers=("control", "ui")),
    "openapi/gateway.yaml": Document(consumers=("gateway", "ui")),
    "openapi/inference-driver.yaml": Document(consumers=("gateway", "inference-driver", "ui")),
    "openapi/library.yaml": Document(consumers=("gateway", "library", "ui")),
    "openapi/site-host.yaml": Document(consumers=("agent", "site-host")),
    "openapi/store.yaml": Document(consumers=("gateway", "store", "ui")),
    "openapi/tool-driver.yaml": Document(consumers=("gateway", "tool-driver", "ui")),
    "openapi/workbench-ag-ui.yaml": Document(
        why_not="Workbench writes its AG-UI adapters by hand against this prose contract"
    ),
    "openapi/workbench-interactions.yaml": Document(
        why_not="Workbench implements its request models by hand in interactions_api.py"
    ),
    "openapi/components/common.yaml": Document(
        consumers=("agent", "workbench"),
        reached_through=(
            "openapi/agent.yaml",
            "openapi/control.yaml",
            "openapi/gateway.yaml",
            "openapi/inference-driver.yaml",
            "openapi/library.yaml",
            "openapi/store.yaml",
            "openapi/tool-driver.yaml",
        ),
    ),
    "openapi/components/client-keys.yaml": Document(
        consumers=("gateway",),
        reached_through=("openapi/agent.yaml", "openapi/control.yaml"),
    ),
    "openapi/components/job-sites.yaml": Document(reached_through=("openapi/control.yaml",)),
    "openapi/components/sign-in.yaml": Document(reached_through=("openapi/control.yaml",)),
    "openapi/components/sites.yaml": Document(
        reached_through=(
            "openapi/control.yaml",
            "openapi/components/job-sites.yaml",
            "openapi/site-host.yaml",
        )
    ),
}


def documents_in(contracts: Path = CONTRACTS) -> set[str]:
    found = {p.relative_to(contracts).as_posix() for p in (contracts / "openapi").glob("*.yaml")}
    found |= {
        p.relative_to(contracts).as_posix()
        for p in (contracts / "openapi" / "components").glob("*.yaml")
    }
    return found


def rule_a(
    contracts: Path = CONTRACTS,
    table: dict[str, Document] = TABLE,
    consumers: tuple[str, ...] = CONSUMERS,
) -> list[str]:
    problems: list[str] = []
    present = documents_in(contracts)
    for name in sorted(present - set(table)):
        problems.append(f"{name} has no row in scripts/codegen-inputs.py.")
    for name in sorted(set(table) - present):
        problems.append(f"scripts/codegen-inputs.py lists {name}, which does not exist.")
    for name, row in sorted(table.items()):
        if not (row.consumers or row.reached_through or row.why_not):
            problems.append(f"{name}: lists no consumer, reaching document, or reason.")
        for consumer in row.consumers:
            if consumer not in consumers:
                problems.append(f"{name}: names unknown consumer {consumer!r}.")
        for reaching in row.reached_through:
            if reaching not in present:
                problems.append(f"{name}: reached through {reaching}, which does not exist.")
                continue
            text = (contracts / reaching).read_text(encoding="utf-8")
            base = re.escape(Path(name).name)
            if re.search(rf"""\$ref:\s*['"]?[^'"\s#]*{base}""", text) is None:
                problems.append(f"{name}: {reaching} does not $ref it.")
    return problems


def configured_inputs(root: Path = ROOT) -> dict[str, set[str]]:
    result: dict[str, set[str]] = {}
    py_codegen = (root / "scripts" / "codegen.py").read_text(encoding="utf-8")
    tree = ast.parse(py_codegen)
    for node in tree.body:
        target_name = None
        val = None
        if isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name):
            target_name, val = node.target.id, node.value
        elif isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
            target_name, val = node.targets[0].id, node.value
        if target_name == "PYTHON_TARGETS" and isinstance(val, ast.Dict):
            for k, v in zip(val.keys, val.values, strict=False):
                if isinstance(k, ast.Constant) and isinstance(k.value, str):
                    docs = {
                        n.value
                        for n in ast.walk(v)
                        if isinstance(n, ast.Constant)
                        and isinstance(n.value, str)
                        and n.value.startswith("openapi/")
                    }
                    result[k.value] = docs

    ui_codegen = (root / "packages" / "ui" / "scripts" / "codegen.mjs").read_text(encoding="utf-8")
    result["ui"] = set(re.findall(r"""\binput:\s*["'](openapi/[^"']+)["']""", ui_codegen))
    return result


def rule_b(
    root: Path = ROOT,
    table: dict[str, Document] = TABLE,
    consumers: tuple[str, ...] = CONSUMERS,
) -> list[str]:
    problems: list[str] = []
    configured = configured_inputs(root)
    for consumer in consumers:
        named = configured.get(consumer)
        if named is None:
            problems.append(f"consumer {consumer!r} has no configured inputs in codegen scripts.")
            continue
        expected = {doc for doc, row in table.items() if consumer in row.consumers}
        for missing in sorted(expected - named):
            problems.append(f"{consumer} should generate {missing} per TABLE, but does not.")
        for extra in sorted(named - expected):
            problems.append(f"{consumer} generates {extra}, which TABLE does not assign to it.")
    return problems


def main() -> int:
    problems = [*rule_a(), *rule_b()]
    for problem in problems:
        print(f"error: {problem}", file=sys.stderr)
    if problems:
        return 1
    print(f"ok: {len(TABLE)} OpenAPI documents verified across {len(CONSUMERS)} monorepo consumers")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
