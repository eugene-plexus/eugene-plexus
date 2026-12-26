"""Unified local and CI verification runner for Eugene Plexus.

Automatically clears all ``EUGENE_PLEXUS_*`` environment variables before
invoking any check or test subprocess so local operator settings never leak
into verification runs.

Usage:
    python scripts/verify.py                      # fast full-stack gate
    python scripts/verify.py --full               # + all package unit & UI tests
    python scripts/verify.py --package agent      # + pytest in packages/agent
    python scripts/verify.py --only ruff,mypy     # run selected steps only
    python scripts/verify.py --skip-frontend      # Python-only verification
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import time
from collections.abc import Callable
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

RUFF_TARGETS: tuple[str, ...] = (
    "src",
    "tests",
    "packages",
    "scripts/codegen.py",
    "scripts/build_wheels.py",
    "scripts/run_ci_tests.py",
    "scripts/verify.py",
)

MYPY_PACKAGES: tuple[str, ...] = (
    "common",
    "store",
    "tool-driver",
    "site-host",
    "control",
    "library",
    "inference-driver",
    "gateway",
    "workbench",
    "agent",
)

ALL_STEPS: tuple[str, ...] = (
    "openapi",
    "codegen-inputs",
    "codegen",
    "lint-imports",
    "ruff",
    "mypy",
    "frontend-typecheck",
    "frontend-tests",
    "pytest",
    "pytest-all",
)


def _clean_env() -> dict[str, str]:
    """Return a copy of the environment with all EUGENE_PLEXUS_* vars removed."""
    return {k: v for k, v in os.environ.items() if not k.startswith("EUGENE_PLEXUS_")}


def _venv_python() -> str:
    """Resolve the workspace virtualenv Python, falling back to sys.executable."""
    candidates = [
        ROOT / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python"),
        Path(sys.executable).resolve(),
    ]
    for path in candidates:
        if path.is_file():
            return str(path)
    return sys.executable


def _venv_tool(name: str) -> str:
    """Resolve a console script in the workspace .venv, next to Python, or on PATH."""
    exe_names = [f"{name}.exe", name] if os.name == "nt" else [name]
    search_dirs = [
        ROOT / ".venv" / ("Scripts" if os.name == "nt" else "bin"),
        Path(sys.executable).resolve().parent,
    ]
    for directory in search_dirs:
        for candidate in exe_names:
            path = directory / candidate
            if path.is_file():
                return str(path)
    found = shutil.which(name)
    if found:
        return found
    raise FileNotFoundError(
        f"Required tool {name!r} was not found in {search_dirs[0]} or on PATH. "
        "Run `uv sync --locked --dev` first."
    )


def _npm_exe() -> str:
    found = shutil.which("npm.cmd" if os.name == "nt" else "npm") or shutil.which("npm")
    if found:
        return found
    raise FileNotFoundError("`npm` was not found on PATH.")


def _run(cmd: list[str], *, cwd: Path = ROOT, env: dict[str, str]) -> None:
    print(f"$ {' '.join(cmd)}", flush=True)
    subprocess.run(cmd, cwd=cwd, env=env, check=True)


def _step_openapi(env: dict[str, str]) -> None:
    code = (
        "from pathlib import Path\n"
        "import yaml\n"
        "from openapi_spec_validator import validate\n"
        "specs = sorted(Path('contracts/openapi').glob('*.yaml'))\n"
        "assert specs, 'No OpenAPI specs found in contracts/openapi'\n"
        "for spec in specs:\n"
        "    if spec.name == 'common.yaml':\n"
        "        continue\n"
        "    doc = yaml.safe_load(spec.read_text(encoding='utf-8'))\n"
        "    validate(doc, base_uri=spec.resolve().as_uri())\n"
        "    print(f'Validated {spec}')\n"
    )
    _run([_venv_python(), "-c", code], env=env)


def _step_codegen_inputs(env: dict[str, str]) -> None:
    _run([_venv_python(), "scripts/codegen-inputs.py"], env=env)


def _step_codegen(env: dict[str, str]) -> None:
    _run([_venv_python(), "scripts/codegen.py", "--check"], env=env)


def _step_lint_imports(env: dict[str, str]) -> None:
    _run([_venv_tool("lint-imports")], env=env)


def _step_ruff(env: dict[str, str]) -> None:
    _run([_venv_tool("ruff"), "check", *RUFF_TARGETS], env=env)


def _step_mypy(env: dict[str, str]) -> None:
    mypy = _venv_tool("mypy")
    for pkg in MYPY_PACKAGES:
        _run(
            [mypy, f"packages/{pkg}/src", "--config-file", f"packages/{pkg}/pyproject.toml"],
            env=env,
        )
    _run([mypy, "src"], env=env)


def _step_frontend_typecheck(env: dict[str, str]) -> None:
    npm = _npm_exe()
    _run([npm, "--prefix", "packages/ui", "run", "typecheck"], env=env)
    _run([npm, "--prefix", "packages/workbench/web", "run", "typecheck"], env=env)
    _run([npm, "--prefix", "website", "run", "check"], env=env)


def _step_frontend_tests(env: dict[str, str]) -> None:
    npm = _npm_exe()
    _run([npm, "--prefix", "packages/ui", "run", "test"], env=env)
    _run([npm, "--prefix", "packages/workbench/web", "run", "test"], env=env)


def _step_pytest_fast(env: dict[str, str], packages: list[str]) -> None:
    for pkg in packages:
        pkg_dir = ROOT / "packages" / pkg
        if not pkg_dir.is_dir():
            raise FileNotFoundError(f"Unknown package {pkg!r}: {pkg_dir} does not exist.")
        _run([sys.executable, "-m", "pytest", "-n", "8", "-q"], cwd=pkg_dir, env=env)
    _run(
        [sys.executable, "-m", "pytest", "--import-mode=importlib", "-q", "tests/integration"],
        env=env,
    )


def _step_pytest_all(env: dict[str, str]) -> None:
    _run([sys.executable, "scripts/run_ci_tests.py", "--group", "all"], env=env)


def _parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Run unified Eugene Plexus verification checks with EUGENE_PLEXUS_* cleared."
    )
    parser.add_argument(
        "--full",
        action="store_true",
        help="Also run all workspace Python unit test suites and frontend unit tests.",
    )
    parser.add_argument(
        "--only",
        type=str,
        default="",
        help=(
            "Comma-separated list of steps to run. "
            f"Valid steps: {', '.join(ALL_STEPS)}."
        ),
    )
    parser.add_argument(
        "--package",
        action="append",
        default=[],
        help="Package name under packages/ whose unit tests should also run (repeatable).",
    )
    parser.add_argument("--skip-frontend", action="store_true", help="Skip frontend checks.")
    parser.add_argument("--skip-mypy", action="store_true", help="Skip mypy typechecks.")
    parser.add_argument("--skip-tests", action="store_true", help="Skip pytest and UI unit tests.")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = _parse_args(argv)
    env = _clean_env()

    handlers: dict[str, Callable[[], None]] = {
        "openapi": lambda: _step_openapi(env),
        "codegen-inputs": lambda: _step_codegen_inputs(env),
        "codegen": lambda: _step_codegen(env),
        "lint-imports": lambda: _step_lint_imports(env),
        "ruff": lambda: _step_ruff(env),
        "mypy": lambda: _step_mypy(env),
        "frontend-typecheck": lambda: _step_frontend_typecheck(env),
        "frontend-tests": lambda: _step_frontend_tests(env),
        "pytest": lambda: _step_pytest_fast(env, args.package),
        "pytest-all": lambda: _step_pytest_all(env),
    }

    if args.only:
        selected = [item.strip() for item in args.only.split(",") if item.strip()]
        unknown = [name for name in selected if name not in handlers]
        if unknown:
            print(
                f"Unknown step(s): {', '.join(unknown)}. Valid steps: {', '.join(ALL_STEPS)}",
                file=sys.stderr,
            )
            return 2
    else:
        selected = [
            "openapi",
            "codegen-inputs",
            "codegen",
            "lint-imports",
            "ruff",
        ]
        if not args.skip_mypy:
            selected.append("mypy")
        if not args.skip_frontend:
            selected.append("frontend-typecheck")
        if not args.skip_tests:
            if args.full:
                if not args.skip_frontend:
                    selected.append("frontend-tests")
                selected.append("pytest-all")
            else:
                selected.append("pytest")

    total_started = time.perf_counter()
    results: list[tuple[str, float]] = []

    for name in selected:
        print(f"\n=== [verify] {name} ===", flush=True)
        started = time.perf_counter()
        try:
            handlers[name]()
        except subprocess.CalledProcessError as exc:
            elapsed = time.perf_counter() - started
            print(
                f"\nFAILED: {name} exited with status {exc.returncode} after {elapsed:.1f}s",
                file=sys.stderr,
                flush=True,
            )
            return exc.returncode or 1
        elapsed = time.perf_counter() - started
        results.append((name, elapsed))
        print(f"OK: {name} ({elapsed:.1f}s)", flush=True)

    total_elapsed = time.perf_counter() - total_started
    print(f"\n=== [verify] ALL PASSED ({total_elapsed:.1f}s) ===", flush=True)
    for name, elapsed in results:
        print(f"  - {name}: {elapsed:.1f}s", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
