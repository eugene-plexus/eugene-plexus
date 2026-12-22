"""Build and verify all Eugene Plexus Python wheels from the monorepo workspace.

Usage:
    python scripts/build_wheels.py                       # build frontends + all 12 wheels
    python scripts/build_wheels.py --frontend-if-missing # skip npm build if static exists
    python scripts/build_wheels.py --skip-frontend       # build Python wheels only
    python scripts/build_wheels.py --stamp --checksums   # stamp _build.py + SHA256SUMS
"""

from __future__ import annotations

import argparse
import hashlib
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
COMMON_BUILD_PY = (
    ROOT / "packages" / "common" / "src" / "eugene_plexus_common" / "_build.py"
)

PACKAGES: tuple[tuple[str, Path, str | None], ...] = (
    ("eugene-plexus", ROOT, None),
    ("eugene-plexus-common", ROOT / "packages" / "common", None),
    ("eugene-plexus-agent", ROOT / "packages" / "agent", None),
    ("eugene-plexus-control", ROOT / "packages" / "control", None),
    ("eugene-plexus-gateway", ROOT / "packages" / "gateway", None),
    ("eugene-plexus-inference-driver", ROOT / "packages" / "inference-driver", None),
    ("eugene-plexus-library", ROOT / "packages" / "library", None),
    ("eugene-plexus-site-host", ROOT / "packages" / "site-host", None),
    ("eugene-plexus-store", ROOT / "packages" / "store", None),
    ("eugene-plexus-tool-driver", ROOT / "packages" / "tool-driver", None),
    (
        "eugene-plexus-ui",
        ROOT / "packages" / "ui",
        "eugene_plexus_ui/static/index.html",
    ),
    (
        "eugene-plexus-workbench",
        ROOT / "packages" / "workbench",
        "eugene_plexus_workbench/static/index.html",
    ),
)


def _find_uv() -> str:
    found = shutil.which("uv")
    if found:
        return found
    candidate = Path(sys.executable).resolve().parent / (
        "uv.exe" if sys.platform == "win32" else "uv"
    )
    if candidate.exists():
        return str(candidate)
    py_scripts = (
        Path.home()
        / "AppData"
        / "Local"
        / "Programs"
        / "Python"
        / "Python312"
        / "Scripts"
        / "uv.exe"
    )
    if py_scripts.exists():
        return str(py_scripts)
    raise RuntimeError("Could not locate `uv` on PATH.")


def _find_npm() -> str:
    found = shutil.which("npm.cmd" if sys.platform == "win32" else "npm") or shutil.which("npm")
    if not found:
        raise RuntimeError("Could not locate `npm` on PATH.")
    return found


def _run(argv: list[str], *, cwd: Path) -> None:
    print(f"+ ({cwd.relative_to(ROOT) if cwd != ROOT else '.'}) {' '.join(argv)}", flush=True)
    subprocess.run(argv, cwd=cwd, check=True)


def _git_head_info() -> tuple[str, str]:
    sha = subprocess.check_output(
        ["git", "rev-parse", "HEAD"], cwd=ROOT, text=True
    ).strip()
    committed_at = subprocess.check_output(
        ["git", "show", "-s", "--format=%cI", "HEAD"], cwd=ROOT, text=True
    ).strip()
    return sha, committed_at


def _build_frontends(*, only_if_missing: bool) -> None:
    npm = _find_npm()

    ui_index = (
        ROOT
        / "packages"
        / "ui"
        / "python"
        / "eugene_plexus_ui"
        / "static"
        / "index.html"
    )
    if not (only_if_missing and ui_index.is_file()):
        ui_dir = ROOT / "packages" / "ui"
        if not (ui_dir / "node_modules").is_dir():
            _run([npm, "ci"], cwd=ui_dir)
        _run([npm, "run", "build:python"], cwd=ui_dir)

    wb_index = (
        ROOT
        / "packages"
        / "workbench"
        / "src"
        / "eugene_plexus_workbench"
        / "static"
        / "index.html"
    )
    if not (only_if_missing and wb_index.is_file()):
        wb_web = ROOT / "packages" / "workbench" / "web"
        if not (wb_web / "node_modules").is_dir():
            _run([npm, "ci"], cwd=wb_web)
        _run([npm, "run", "build"], cwd=wb_web)


def _verify_wheels(out_dir: Path) -> list[Path]:
    built: list[Path] = []
    for dist_name, _, required_member in PACKAGES:
        wheel_prefix = dist_name.replace("-", "_") + "-"
        matches = sorted(out_dir.glob(f"{wheel_prefix}*.whl"))
        if len(matches) != 1:
            raise RuntimeError(
                f"Expected exactly 1 wheel for {dist_name} in {out_dir}, found {matches}"
            )
        wheel = matches[0]
        with zipfile.ZipFile(wheel) as zf:
            names = set(zf.namelist())
            if required_member and required_member not in names:
                raise RuntimeError(
                    f"Wheel {wheel.name} is missing required static asset {required_member!r}"
                )
        built.append(wheel)
    return built


def _write_checksums(out_dir: Path, wheels: list[Path]) -> Path:
    targets = list(wheels)
    for installer_name in ("install.sh", "install.ps1"):
        src = ROOT / "installers" / installer_name
        if src.is_file():
            dst = out_dir / installer_name
            shutil.copy2(src, dst)
            targets.append(dst)

    lines: list[str] = []
    for path in sorted(targets, key=lambda p: p.name):
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        lines.append(f"{digest}  {path.name}")
    sums_path = out_dir / "SHA256SUMS"
    sums_path.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    return sums_path


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build all Eugene Plexus workspace wheels.")
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=ROOT / "dist",
        help="Output directory for built wheels (default: ./dist).",
    )
    parser.add_argument(
        "--skip-frontend",
        action="store_true",
        help="Skip npm builds for packages/ui and packages/workbench/web.",
    )
    parser.add_argument(
        "--frontend-if-missing",
        action="store_true",
        help="Run npm frontend builds only if static/index.html is missing.",
    )
    parser.add_argument(
        "--stamp",
        action="store_true",
        help="Stamp current git HEAD SHA and commit timestamp into eugene_plexus_common._build.",
    )
    parser.add_argument(
        "--checksums",
        action="store_true",
        help="Copy installers into out-dir and emit SHA256SUMS.",
    )
    args = parser.parse_args(argv)

    if not args.skip_frontend:
        _build_frontends(only_if_missing=args.frontend_if_missing)

    out_dir: Path = args.out_dir.resolve()
    if out_dir.exists():
        for old_whl in out_dir.glob("*.whl"):
            old_whl.unlink()
    else:
        out_dir.mkdir(parents=True, exist_ok=True)

    uv = _find_uv()
    original_build_py = COMMON_BUILD_PY.read_text(encoding="utf-8")
    try:
        if args.stamp:
            sha, committed_at = _git_head_info()
            stamped = (
                '"""Stamped at build time by scripts/build_wheels.py."""\n\n'
                f'COMMIT = "{sha}"\n'
                f'COMMITTED_AT = "{committed_at}"\n'
            )
            COMMON_BUILD_PY.write_text(stamped, encoding="utf-8", newline="\n")

        for _dist_name, pkg_dir, _ in PACKAGES:
            _run(
                [uv, "build", "--wheel", "--out-dir", str(out_dir), str(pkg_dir)],
                cwd=ROOT,
            )
    finally:
        if args.stamp:
            COMMON_BUILD_PY.write_text(
                original_build_py, encoding="utf-8", newline="\n"
            )

    wheels = _verify_wheels(out_dir)
    print(f"\nVerified {len(wheels)} wheels in {out_dir}:")
    for w in wheels:
        print(f"  - {w.name} ({w.stat().st_size / 1024:.1f} KiB)")

    if args.checksums:
        sums = _write_checksums(out_dir, wheels)
        print(f"Wrote checksums to {sums}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
