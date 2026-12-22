"""Run monorepo Python test suites under the active virtualenv interpreter.

Clears `EUGENE_PLEXUS_*` environment variables before invoking pytest so runner
or operator settings never leak into test fixtures.
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

GROUPS: dict[str, tuple[str, ...]] = {
    "control-and-library": (
        "packages/store",
        "packages/tool-driver",
        "packages/site-host",
        "packages/control",
        "packages/library",
    ),
    "gateway-and-drivers": (
        "packages/inference-driver",
        "packages/gateway",
        "tests/integration",
    ),
    "workbench": (
        "packages/workbench",
    ),
    "agent": (
        "packages/agent",
    ),
}


def _clean_env() -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if not k.startswith("EUGENE_PLEXUS_")}
    runner_temp = env.get("RUNNER_TEMP")
    if os.name == "nt" and runner_temp and Path(runner_temp).is_dir():
        env["TEMP"] = runner_temp
        env["TMP"] = runner_temp
    return env


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run Eugene Plexus CI test suites.")
    parser.add_argument(
        "--group",
        choices=("all", *GROUPS.keys()),
        default="all",
        help="Test shard to execute (default: all).",
    )
    args = parser.parse_args(argv)

    targets: list[str] = []
    if args.group == "all":
        for items in GROUPS.values():
            targets.extend(items)
    else:
        targets.extend(GROUPS[args.group])

    env = _clean_env()
    for rel in targets:
        print(f"\n=== Running test suite: {rel} (Python {sys.version.split()[0]}) ===", flush=True)
        if rel == "tests/integration":
            cmd = [sys.executable, "-m", "pytest", "--import-mode=importlib", "-v", rel]
            subprocess.run(cmd, cwd=ROOT, env=env, check=True)
        else:
            cmd = [sys.executable, "-m", "pytest", "-n", "auto", "-q", "--tb=short"]
            subprocess.run(cmd, cwd=ROOT / rel, env=env, check=True)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
