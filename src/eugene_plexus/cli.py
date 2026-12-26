"""Unified command-line interface (`eugene` / `eugene-plexus`).

Supports instant zero-admin launches (`uvx eugene-plexus`, `eugene`, `eugene up`),
health inspection (`eugene status`), local hardware/preflight diagnostics
(`eugene doctor`), multi-machine enrollment (`eugene join`), and job-site
administration (`eugene site`).
"""

from __future__ import annotations

import argparse
import json
import logging
import os
import platform
import sys
import threading
import time
import webbrowser
from pathlib import Path
from typing import Any

from . import __version__


def default_user_data_dir() -> Path:
    """Platform-appropriate per-user state directory when none is configured."""
    if sys.platform == "win32":
        base = os.environ.get("LOCALAPPDATA")
        root = Path(base) if base else (Path.home() / "AppData" / "Local")
        return root / "EugenePlexus"
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "EugenePlexus"
    xdg = os.environ.get("XDG_DATA_HOME")
    root = Path(xdg) if xdg else (Path.home() / ".local" / "share")
    return root / "eugene-plexus"


def _add_up_flags(parser: argparse.ArgumentParser) -> None:
    parser.add_argument(
        "--data-dir",
        type=Path,
        metavar="DIR",
        help=(
            "Folder for agent.yaml, component state, logs, and downloaded engines. "
            "Defaults to the OS user data folder unless EUGENE_PLEXUS_AGENT_CONFIG_FILE is set."
        ),
    )
    parser.add_argument(
        "--config-file",
        type=Path,
        metavar="FILE",
        help="Explicit path to agent.yaml (overrides --data-dir).",
    )
    parser.add_argument(
        "--port",
        type=int,
        metavar="PORT",
        help="Port for the web console and node agent (default: 8079).",
    )
    parser.add_argument(
        "--machine-port",
        type=int,
        metavar="PORT",
        help="Port for encrypted machine-to-machine links (default: 8083).",
    )
    parser.add_argument(
        "--host",
        metavar="HOST",
        help="Interface to bind (default: 127.0.0.1; use 0.0.0.0 or --lan for LAN/Tailscale).",
    )
    parser.add_argument(
        "--lan",
        action="store_true",
        help="Bind 0.0.0.0 so other devices on your LAN or Tailscale tailnet can connect.",
    )
    parser.add_argument(
        "--models-dir",
        action="append",
        type=Path,
        metavar="DIR",
        help="Existing model folder to scan on startup (repeatable; zero-copy, read in place).",
    )
    parser.add_argument(
        "--open",
        action=argparse.BooleanOptionalAction,
        default=False,
        help="Open the Eugene web console in your default browser once listening.",
    )
    parser.add_argument(
        "--subprocess",
        action="store_true",
        help=(
            "Spawn separate Python child processes per control-plane component "
            "instead of unified ASGI hosting."
        ),
    )
    parser.add_argument(
        "--unattended",
        action="store_true",
        help="Start immediately without asking the interactive first-boot join question.",
    )


def _build_parser() -> argparse.ArgumentParser:
    from eugene_plexus_agent import site_cli

    parser = argparse.ArgumentParser(
        prog="eugene",
        description=(
            "Eugene Plexus: self-hosted control plane for organized local AI inference."
        ),
    )
    parser.add_argument(
        "-V",
        "--version",
        action="version",
        version=f"eugene-plexus {__version__}",
    )
    _add_up_flags(parser)

    sub = parser.add_subparsers(dest="command")

    up = sub.add_parser(
        "up",
        help=(
            "Start the unified Eugene Plexus control-plane daemon "
            "(default when no command is given)."
        ),
    )
    _add_up_flags(up)

    status = sub.add_parser(
        "status",
        help="Check a running Eugene Plexus node and print its health and URLs.",
    )
    status.add_argument(
        "--url",
        default=None,
        metavar="URL",
        help=(
            "Console/agent URL to query "
            "(default: http://127.0.0.1:8079 or EUGENE_PLEXUS_AGENT_BIND_PORT)."
        ),
    )
    status.add_argument("--json", action="store_true", help="Print machine-readable JSON.")

    doctor = sub.add_parser(
        "doctor",
        help="Inspect Python, GPUs/accelerators, UI assets, data folder, and default ports.",
    )
    doctor.add_argument(
        "--data-dir",
        type=Path,
        default=None,
        metavar="DIR",
        help="Data folder to check write access on.",
    )
    doctor.add_argument(
        "--port",
        type=int,
        default=8079,
        metavar="PORT",
        help="Base console port to check (default: 8079).",
    )
    doctor.add_argument("--json", action="store_true", help="Print machine-readable JSON.")

    ver = sub.add_parser("version", help="Show version and runtime details.")
    ver.add_argument("--json", action="store_true", help="Print machine-readable JSON.")

    join = sub.add_parser(
        "join",
        help="Enroll this machine as a worker node in an existing Eugene Plexus install.",
    )
    join.add_argument("--control", required=True, metavar="URL", help="Control root URL.")
    join.add_argument(
        "--token",
        required=True,
        metavar="JWT",
        help="Join token minted on the control root (Machines -> Add a machine).",
    )
    join.add_argument(
        "--name",
        metavar="NAME",
        help="Machine identity name (defaults to hostname).",
    )
    join.add_argument("--label", metavar="LABEL", help="Display label in the console.")
    join.add_argument("--advertise", metavar="URL", help="Reachable URL for this machine.")
    join.add_argument(
        "--force",
        action="store_true",
        help="Join even if components are already declared on this machine.",
    )
    join.add_argument(
        "--data-dir",
        type=Path,
        metavar="DIR",
        help="Data folder holding agent.yaml.",
    )
    join.add_argument(
        "--config-file",
        type=Path,
        metavar="FILE",
        help="Explicit path to agent.yaml.",
    )

    site_cli.add_parser(sub)
    return parser


def _resolve_agent_settings(args: argparse.Namespace) -> Any:
    from eugene_plexus_agent import ports as agent_ports
    from eugene_plexus_agent.settings import load_settings

    if getattr(args, "models_dir", None):
        roots = [str(Path(p).expanduser().resolve()) for p in args.models_dir]
        existing = os.environ.get("EUGENE_PLEXUS_LIBRARY_DEFAULT_MODEL_ROOTS", "").strip()
        combined = roots + ([existing] if existing else [])
        os.environ["EUGENE_PLEXUS_LIBRARY_DEFAULT_MODEL_ROOTS"] = os.pathsep.join(combined)

    settings = load_settings()

    config_file = getattr(args, "config_file", None)
    data_dir = getattr(args, "data_dir", None)
    if config_file is not None:
        settings.config_file = Path(config_file).expanduser().resolve()
    elif data_dir is not None:
        settings.config_file = (Path(data_dir).expanduser().resolve()) / "agent.yaml"
    elif "config_file" not in settings.model_fields_set:
        settings.config_file = default_user_data_dir() / "agent.yaml"

    settings.config_file.parent.mkdir(parents=True, exist_ok=True)

    if getattr(args, "lan", False):
        settings.bind_host = "0.0.0.0"
        settings.model_fields_set.add("bind_host")
    elif getattr(args, "host", None):
        settings.bind_host = str(args.host)
        settings.model_fields_set.add("bind_host")

    if getattr(args, "port", None) is not None:
        settings.bind_port = int(args.port)
        settings.model_fields_set.add("bind_port")

    if getattr(args, "machine_port", None) is not None:
        settings.machine_port = int(args.machine_port)
        settings.model_fields_set.add("machine_port")
    elif (
        settings.bind_port != 8079
        and "machine_port" not in settings.model_fields_set
    ):
        settings.machine_port = agent_ports.first_free(
            int(settings.bind_port) + 4,
            reserved={int(settings.bind_port)},
        )
        settings.model_fields_set.add("machine_port")

    if getattr(args, "subprocess", False):
        settings.supervisor_mode = "subprocess"
        settings.model_fields_set.add("supervisor_mode")

    return settings


def _schedule_browser_open(url: str) -> None:
    import httpx

    def _wait_and_open() -> None:
        deadline = time.perf_counter() + 20.0
        while time.perf_counter() < deadline:
            try:
                resp = httpx.get(f"{url}/healthz", timeout=1.0, trust_env=False)
                if resp.status_code < 500:
                    webbrowser.open(url)
                    return
            except httpx.HTTPError:
                pass
            time.sleep(0.25)

    threading.Thread(target=_wait_and_open, name="eugene-open-browser", daemon=True).start()


def _cmd_up(args: argparse.Namespace) -> int:
    from eugene_plexus_agent.__main__ import serve

    settings = _resolve_agent_settings(args)
    display_host = "127.0.0.1" if settings.bind_host in ("0.0.0.0", "::") else settings.bind_host
    console_url = f"http://{display_host}:{int(settings.bind_port)}"
    mode_label = (
        "unified single-process ASGI daemon"
        if settings.supervisor_mode == "inproc"
        else "multi-process supervisor"
    )
    print(
        f"Eugene Plexus v{__version__} ({mode_label})\n"
        f"  Console:  {console_url}\n"
        f"  Data dir: {settings.config_file.parent}",
        flush=True,
    )
    if getattr(args, "open", False):
        _schedule_browser_open(console_url)
    serve(settings, unattended=bool(getattr(args, "unattended", False)))
    return 0


def _cmd_version(args: argparse.Namespace) -> int:
    payload = {
        "version": __version__,
        "python": platform.python_version(),
        "platform": platform.platform(),
        "executable": sys.executable,
    }
    if getattr(args, "json", False):
        print(json.dumps(payload, indent=2))
    else:
        print(
            f"eugene-plexus {payload['version']} "
            f"(Python {payload['python']}, {sys.platform})"
        )
    return 0


def _cmd_status(args: argparse.Namespace) -> int:
    import httpx

    base = args.url
    if not base:
        port = os.environ.get("EUGENE_PLEXUS_AGENT_BIND_PORT", "8079").strip() or "8079"
        base = f"http://127.0.0.1:{port}"
    base = base.rstrip("/")

    try:
        with httpx.Client(timeout=3.0, trust_env=False) as client:
            health_resp = client.get(f"{base}/healthz")
            content_type = health_resp.headers.get("content-type", "")
            health = (
                health_resp.json()
                if content_type.startswith("application/json")
                else {}
            )
    except httpx.HTTPError as exc:
        if getattr(args, "json", False):
            print(json.dumps({"reachable": False, "url": base, "error": str(exc)}, indent=2))
        else:
            print(f"Eugene Plexus is not reachable at {base}: {exc}")
        return 1

    payload: dict[str, Any] = {
        "reachable": health_resp.is_success,
        "url": base,
        "statusCode": health_resp.status_code,
        "health": health,
    }
    if getattr(args, "json", False):
        print(json.dumps(payload, indent=2))
    else:
        status_word = health.get("status", f"HTTP {health_resp.status_code}")
        ver = health.get("version", __version__)
        safe = " (SAFE MODE)" if health.get("safeMode") else ""
        print(f"Eugene Plexus at {base}: {status_word} (v{ver}){safe}")
    return 0 if health_resp.is_success else 1


def _cmd_doctor(args: argparse.Namespace) -> int:
    from eugene_plexus_agent import ports as agent_ports
    from eugene_plexus_agent import ui_assets
    from eugene_plexus_agent.engines.devices import detect_devices

    data_dir = (
        Path(args.data_dir).expanduser().resolve()
        if args.data_dir is not None
        else default_user_data_dir()
    )
    writable = False
    write_error: str | None = None
    try:
        data_dir.mkdir(parents=True, exist_ok=True)
        probe = data_dir / ".doctor-write-check"
        probe.write_text("ok", encoding="utf-8")
        probe.unlink(missing_ok=True)
        writable = True
    except OSError as exc:
        write_error = str(exc)

    snapshot = detect_devices()
    accelerators = [
        {
            "name": d.name,
            "kind": d.kind.value,
            "totalBytes": d.memoryTotalBytes,
            "freeBytes": d.memoryFreeBytes,
        }
        for d in snapshot.accelerators()
    ]

    ui_located = ui_assets.locate(None)
    base_port = int(args.port)
    ports_checked: dict[str, dict[str, Any]] = {}
    for label, p in (
        ("console", base_port),
        ("gateway", 8080 if base_port == 8079 else base_port + 1),
        ("machine_tls", 8083 if base_port == 8079 else base_port + 4),
    ):
        free = agent_ports.is_free(p)
        ports_checked[label] = {
            "port": p,
            "free": free,
            "holder": None if free else agent_ports.describe_holder(p),
        }

    report = {
        "version": __version__,
        "python": platform.python_version(),
        "platform": platform.platform(),
        "dataDir": {"path": str(data_dir), "writable": writable, "error": write_error},
        "uiAssetsBundled": bool(ui_located),
        "accelerators": accelerators,
        "ramTotalBytes": snapshot.ram_total_bytes,
        "ports": ports_checked,
    }
    if getattr(args, "json", False):
        print(json.dumps(report, indent=2))
    else:
        writable_note = "writable" if writable else f"NOT writable: {write_error}"
        print(f"Eugene Plexus Doctor (v{__version__})")
        print(f"  Python:     {report['python']} ({sys.executable})")
        print(f"  Data dir:   {data_dir} ({writable_note})")
        print(f"  Web UI:     {'bundled' if ui_located else f'missing ({ui_located.reason})'}")
        if accelerators:
            for idx, acc in enumerate(accelerators):
                total = acc.get("totalBytes")
                mem = (
                    f", {total / (1024 ** 3):.1f} GiB"
                    if isinstance(total, int) and total > 0
                    else ""
                )
                print(f"  Device [{idx}]: {acc['name']} ({acc['kind']}{mem})")
        else:
            print("  Devices:    CPU only (no GPU accelerator detected)")
        for label, info in ports_checked.items():
            state = "free" if info["free"] else f"in use ({info['holder'] or 'another process'})"
            print(f"  Port {info['port']:<5} ({label}): {state}")
    return 0 if writable else 1


def _cmd_join(args: argparse.Namespace) -> int:
    from eugene_plexus_agent.onboarding import JoinRequest, run_join
    from eugene_plexus_agent.recovery_guard import refuse_quarantined

    settings = _resolve_agent_settings(args)
    refuse_quarantined(settings.config_file)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s", force=True)
    return int(
        run_join(
            JoinRequest(
                control_url=args.control,
                token=args.token,
                name=args.name,
                advertise_url=args.advertise,
                force=args.force,
                label=args.label,
            ),
            settings,
        )
    )


def main(argv: list[str] | None = None) -> None:
    parser = _build_parser()
    args = parser.parse_args(argv if argv is not None else sys.argv[1:])
    cmd = args.command

    if cmd in (None, "up"):
        raise SystemExit(_cmd_up(args))
    if cmd == "version":
        raise SystemExit(_cmd_version(args))
    if cmd == "status":
        raise SystemExit(_cmd_status(args))
    if cmd == "doctor":
        raise SystemExit(_cmd_doctor(args))
    if cmd == "join":
        raise SystemExit(_cmd_join(args))
    if cmd == "site":
        from eugene_plexus_agent import site_cli

        settings = _resolve_agent_settings(args)
        raise SystemExit(site_cli.run(args, settings))

    parser.print_help()
    raise SystemExit(2)
