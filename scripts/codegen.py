"""Workspace-wide offline OpenAPI code generation for Eugene Plexus.

Generates Pydantic v2 models for all Python packages and TypeScript types for
`packages/ui` directly from `contracts/openapi/` with zero network access.

Usage:
    python scripts/codegen.py              # regenerate all Python + UI targets
    python scripts/codegen.py --check      # regenerate and fail if git diff is non-empty
    python scripts/codegen.py gateway ui   # regenerate selected packages only
"""

from __future__ import annotations

import argparse
import concurrent.futures
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTRACTS = ROOT / "contracts"

PYTHON_TARGETS: dict[str, tuple[str, list[tuple[str, str]]]] = {
    "agent": (
        "packages/agent/src/eugene_plexus_agent/_generated",
        [
            ("openapi/agent.yaml", "models.py"),
            ("openapi/components/common.yaml", "common_models.py"),
            ("openapi/site-host.yaml", "site_host_models.py"),
        ],
    ),
    "control": (
        "packages/control/src/eugene_plexus_control/_generated",
        [
            ("openapi/control.yaml", "models.py"),
            ("openapi/agent.yaml", "agent_models.py"),
        ],
    ),
    "gateway": (
        "packages/gateway/src/eugene_plexus_gateway/_generated",
        [
            ("openapi/gateway.yaml", "models.py"),
            ("openapi/inference-driver.yaml", "driver_models.py"),
            ("openapi/library.yaml", "library_models.py"),
            ("openapi/components/client-keys.yaml", "client_key_models.py"),
            ("openapi/tool-driver.yaml", "tool_driver_models.py"),
            ("openapi/store.yaml", "store_models.py"),
        ],
    ),
    "inference-driver": (
        "packages/inference-driver/src/eugene_plexus_inference_driver/_generated",
        [
            ("openapi/inference-driver.yaml", "models.py"),
        ],
    ),
    "library": (
        "packages/library/src/eugene_plexus_library/_generated",
        [
            ("openapi/library.yaml", "models.py"),
        ],
    ),
    "site-host": (
        "packages/site-host/src/eugene_plexus_site_host/_generated",
        [
            ("openapi/site-host.yaml", "models.py"),
        ],
    ),
    "store": (
        "packages/store/src/eugene_plexus_store/_generated",
        [
            ("openapi/store.yaml", "models.py"),
        ],
    ),
    "tool-driver": (
        "packages/tool-driver/src/eugene_plexus_tool_driver/_generated",
        [
            ("openapi/tool-driver.yaml", "models.py"),
        ],
    ),
    "workbench": (
        "packages/workbench/src/eugene_plexus_workbench/_generated",
        [
            ("openapi/components/common.yaml", "models.py"),
        ],
    ),
}


def _generate_one_spec(args: tuple[Path, Path]) -> str:
    input_path, output_path = args
    cmd = [
        sys.executable,
        "-m",
        "datamodel_code_generator",
        "--input",
        str(input_path),
        "--input-file-type",
        "openapi",
        "--output",
        str(output_path),
        "--output-model-type",
        "pydantic_v2.BaseModel",
        "--target-python-version",
        "3.12",
        "--use-standard-collections",
        "--use-union-operator",
        "--use-schema-description",
        "--field-constraints",
        "--collapse-root-models",
        "--disable-timestamp",
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(
            f"codegen failed for {input_path} -> {output_path}:\n{res.stdout}\n{res.stderr}"
        )
    # Normalize to LF for cross-OS git determinism
    output_path.write_text(output_path.read_text(encoding="utf-8"), encoding="utf-8", newline="\n")
    return f"{output_path.relative_to(ROOT)} <- {input_path.relative_to(ROOT)}"


def generate_python(selected: set[str]) -> None:
    jobs: list[tuple[Path, Path]] = []
    for pkg, (gen_rel, specs) in PYTHON_TARGETS.items():
        if pkg not in selected:
            continue
        gen_dir = ROOT / gen_rel
        if gen_dir.exists():
            shutil.rmtree(gen_dir)
        gen_dir.mkdir(parents=True, exist_ok=True)
        init_text = (
            '"""Generated Pydantic v2 models — DO NOT EDIT BY HAND.\n\n'
            "Regenerate with:\n"
            "    python scripts/codegen.py\n"
            '"""\n\n'
            'SPECS_REF = "monorepo"\n'
        )
        (gen_dir / "__init__.py").write_text(init_text, encoding="utf-8", newline="\n")
        for spec_rel, out_name in specs:
            input_path = CONTRACTS / spec_rel
            if not input_path.is_file():
                raise FileNotFoundError(f"Missing contract file: {input_path}")
            jobs.append((input_path, gen_dir / out_name))

        if pkg == "workbench":
            wb_src = ROOT / "packages" / "workbench" / "src" / "eugene_plexus_workbench"
            proto_dir = CONTRACTS / "protocols"
            if (proto_dir / "a2ui").is_dir():
                shutil.copytree(
                    proto_dir / "a2ui", wb_src / "a2ui_schema", dirs_exist_ok=True
                )
            if (proto_dir / "ag-ui").is_dir():
                shutil.copytree(
                    proto_dir / "ag-ui", wb_src / "agui_schema", dirs_exist_ok=True
                )

    if not jobs:
        return

    with concurrent.futures.ThreadPoolExecutor(max_workers=min(8, len(jobs))) as pool:
        for msg in pool.map(_generate_one_spec, jobs):
            print(f"  [py] {msg}")

    if "library" in selected:
        _refresh_run_operations_snapshot()


def _refresh_run_operations_snapshot() -> None:
    import json

    from eugene_plexus_library.routes.run_operations import router
    from fastapi import FastAPI

    snap_path = CONTRACTS / "openapi" / "run-operations.json"
    existing = json.loads(snap_path.read_text(encoding="utf-8")) if snap_path.exists() else {}
    app = FastAPI()
    app.include_router(router)
    actual = app.openapi()
    existing["paths"] = actual["paths"]
    existing["components"] = actual["components"]
    snap_path.write_text(json.dumps(existing, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"  [py] {snap_path.relative_to(ROOT)} <- library run_operations router")


def generate_ui() -> None:
    ui_dir = ROOT / "packages" / "ui"
    if not (ui_dir / "node_modules").is_dir():
        print("  [ui] skipping TypeScript codegen (packages/ui/node_modules not installed)")
        return
    subprocess.run(["node", "scripts/codegen.mjs"], cwd=ui_dir, check=True)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Offline OpenAPI codegen for the Eugene Plexus monorepo."
    )
    parser.add_argument(
        "targets", nargs="*", help="Optional subset of targets (e.g. gateway ui)"
    )
    parser.add_argument(
        "--check", action="store_true", help="Fail if generated files differ from git"
    )
    parser.add_argument(
        "--python-only", action="store_true", help="Only generate Python targets"
    )
    parser.add_argument(
        "--ui-only", action="store_true", help="Only generate UI TypeScript targets"
    )
    args = parser.parse_args(argv)

    all_names = set(PYTHON_TARGETS) | {"ui"}
    chosen = set(args.targets) if args.targets else set(all_names)
    unknown = chosen - all_names
    if unknown:
        print(f"error: unknown codegen targets: {', '.join(sorted(unknown))}", file=sys.stderr)
        return 2

    if not args.ui_only:
        generate_python(chosen & set(PYTHON_TARGETS))
    if not args.python_only and "ui" in chosen:
        generate_ui()

    if args.check:
        gen_paths = [rel for rel, _ in PYTHON_TARGETS.values()] + ["packages/ui/src/generated"]
        res = subprocess.run(["git", "diff", "--exit-code", "--", *gen_paths], cwd=ROOT)
        if res.returncode != 0:
            print(
                "error: generated OpenAPI models are out of date. Run `python scripts/codegen.py`.",
                file=sys.stderr,
            )
            return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
