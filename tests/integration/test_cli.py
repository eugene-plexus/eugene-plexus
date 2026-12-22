"""Tests for the unified `eugene` / `eugene-plexus` CLI."""

from __future__ import annotations

import json
import os
from pathlib import Path

import pytest

from eugene_plexus import __version__
from eugene_plexus.cli import _build_parser, _resolve_agent_settings, main


@pytest.fixture(autouse=True)
def _clean_eugene_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for key in list(os.environ):
        if key.startswith("EUGENE_PLEXUS_"):
            monkeypatch.delenv(key, raising=False)


def test_cli_version_json(capsys: pytest.CaptureFixture[str]) -> None:
    with pytest.raises(SystemExit) as exc:
        main(["version", "--json"])
    assert exc.value.code == 0
    payload = json.loads(capsys.readouterr().out)
    assert payload["version"] == __version__
    assert payload["python"].startswith("3.")


def test_cli_doctor_json(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from datetime import UTC, datetime

    from eugene_plexus_agent.engines import devices as dev_mod

    fake_snapshot = dev_mod.DeviceSnapshot(
        devices=(),
        warnings=(),
        ram_total_bytes=16 * 1024**3,
        ram_available_bytes=12 * 1024**3,
        detected_at=datetime.now(UTC),
    )
    monkeypatch.setattr(dev_mod, "detect_devices", lambda: fake_snapshot)

    data_dir = tmp_path / "doctor-data"
    with pytest.raises(SystemExit) as exc:
        main(["doctor", "--data-dir", str(data_dir), "--port", "19279", "--json"])
    assert exc.value.code == 0
    payload = json.loads(capsys.readouterr().out)
    assert payload["version"] == __version__
    assert payload["dataDir"]["writable"] is True
    assert Path(payload["dataDir"]["path"]) == data_dir.resolve()
    assert "console" in payload["ports"]


def test_cli_status_unreachable_exits_nonzero(capsys: pytest.CaptureFixture[str]) -> None:
    with pytest.raises(SystemExit) as exc:
        main(["status", "--url", "http://127.0.0.1:59996", "--json"])
    assert exc.value.code == 1
    payload = json.loads(capsys.readouterr().out)
    assert payload["reachable"] is False


def test_cli_resolve_settings_defaults_to_inproc_and_shifts_machine_port(
    tmp_path: Path,
) -> None:
    models_a = tmp_path / "models-a"
    models_a.mkdir()
    args = _build_parser().parse_args(
        [
            "up",
            "--data-dir",
            str(tmp_path / "state"),
            "--port",
            "19379",
            "--lan",
            "--models-dir",
            str(models_a),
        ]
    )
    settings = _resolve_agent_settings(args)
    assert settings.supervisor_mode == "inproc"
    assert settings.bind_host == "0.0.0.0"
    assert settings.bind_port == 19379
    assert settings.machine_port != 8083
    assert settings.config_file == (tmp_path / "state" / "agent.yaml").resolve()
    assert str(models_a.resolve()) in os.environ["EUGENE_PLEXUS_LIBRARY_DEFAULT_MODEL_ROOTS"]
