"""End-to-end integration tests for the unified single-process ASGI daemon.

Verifies that `control`, `gateway`, `library`, `store`, multiplexed
`inference-driver` instances (companion + operator-configured), and
`tool-driver` all run concurrently inside a single Python OS process on
isolated ports (never touching default ports 8079-8084 or any live install).
"""

from __future__ import annotations

import asyncio
import contextlib
import os
import socket
import time
from pathlib import Path
from typing import Any

import httpx
import pytest
import yaml


def _free_port(exclude: set[int]) -> int:
    while True:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.bind(("127.0.0.1", 0))
            port = int(s.getsockname()[1])
        if port not in exclude and not (8079 <= port <= 8090):
            exclude.add(port)
            return port


@pytest.fixture(autouse=True)
def _clean_eugene_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for key in list(os.environ):
        if key.startswith("EUGENE_PLEXUS_"):
            monkeypatch.delenv(key, raising=False)


async def _wait_until(
    predicate: Any,
    *,
    wait_seconds: float = 60.0,
    interval: float = 0.15,
    description: str = "condition",
) -> Any:
    deadline = time.perf_counter() + wait_seconds
    last_exc: Exception | None = None
    while time.perf_counter() < deadline:
        try:
            result = await predicate()
            if result:
                return result
        except Exception as exc:  # pragma: no cover - transient startup retry
            last_exc = exc
        await asyncio.sleep(interval)
    raise AssertionError(f"Timed out waiting for {description} (last_exc={last_exc!r})")


@pytest.mark.asyncio
async def test_unified_single_process_daemon_multiplexes_all_components(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from datetime import UTC, datetime

    from eugene_plexus_agent.__main__ import build_server
    from eugene_plexus_agent.default_topology import RESERVED_PORTS
    from eugene_plexus_agent.engines import devices as dev_mod
    from eugene_plexus_agent.settings import Settings

    monkeypatch.setattr(
        dev_mod,
        "detect_devices",
        lambda: dev_mod.DeviceSnapshot(
            devices=(),
            warnings=(),
            ram_total_bytes=32 * 1024**3,
            ram_available_bytes=24 * 1024**3,
            detected_at=datetime.now(UTC),
        ),
    )

    used = set(RESERVED_PORTS)
    agent_port = _free_port(used)
    machine_port = _free_port(used)
    control_port = _free_port(used)
    gateway_port = _free_port(used)
    library_port = _free_port(used)
    store_port = _free_port(used)
    companion_port = _free_port(used)
    custom_driver_port = _free_port(used)
    tool_driver_port = _free_port(used)

    data_dir = tmp_path / "install-data"
    data_dir.mkdir(parents=True, exist_ok=True)

    # Pre-seed two driver YAML configs so one behaves like an agent-managed
    # companion driver and the other like an operator-owned custom backend.
    companion_cfg = data_dir / "companion-test.yaml"
    companion_cfg.write_text(
        yaml.safe_dump(
            {
                "provider": "custom_openai",
                "baseUrl": "http://127.0.0.1:59998/v1",
                "modelId": "locked-local-model",
            }
        ),
        encoding="utf-8",
    )
    operator_cfg = data_dir / "operator-test.yaml"
    operator_cfg.write_text(
        yaml.safe_dump(
            {
                "provider": "custom_openai",
                "baseUrl": "http://127.0.0.1:59997/v1",
                "modelId": "editable-model-v1",
            }
        ),
        encoding="utf-8",
    )
    tools_cfg = data_dir / "tools-test.yaml"
    tools_cfg.write_text(yaml.safe_dump({}), encoding="utf-8")

    # Seed isolated ports in agent.yaml so default ports 8079-8084 are never touched.
    (data_dir / "agent.yaml").write_text(
        yaml.safe_dump(
            {
                "stateVersion": 2,
                "firstRunComplete": False,
                "components": [
                    {
                        "name": "control",
                        "kind": "control",
                        "url": f"http://127.0.0.1:{control_port}",
                        "spawn": {"configFile": str(data_dir / "control.yaml")},
                        "safeMode": False,
                    },
                    {
                        "name": "gateway",
                        "kind": "gateway",
                        "url": f"http://127.0.0.1:{gateway_port}",
                        "spawn": {"configFile": str(data_dir / "gateway.yaml")},
                        "safeMode": False,
                    },
                    {
                        "name": "library",
                        "kind": "library",
                        "url": f"http://127.0.0.1:{library_port}",
                        "spawn": {"configFile": str(data_dir / "library.yaml")},
                        "safeMode": False,
                    },
                    {
                        "name": "store",
                        "kind": "store",
                        "url": f"http://127.0.0.1:{store_port}",
                        "spawn": {"configFile": str(data_dir / "store.yaml")},
                        "safeMode": False,
                    },
                ],
            }
        ),
        encoding="utf-8",
    )

    settings = Settings(
        config_file=data_dir / "agent.yaml",
        bind_host="127.0.0.1",
        bind_port=agent_port,
        machine_port=machine_port,
        tray_channel_enabled=False,
        default_topology=False,
    )
    assert settings.supervisor_mode == "inproc"

    server = build_server(settings, unattended=True)
    server.install_signal_handlers = lambda: None
    serve_task = asyncio.create_task(server.serve(), name="test-unified-daemon")

    base_url = f"http://127.0.0.1:{agent_port}"
    this_pid = os.getpid()

    try:
        async with httpx.AsyncClient(timeout=5.0, trust_env=False) as client:
            # 1. Wait for agent + default topology (control, gateway, library, store)
            await _wait_until(
                lambda: _agent_ready(client, base_url),
                description="agent /healthz",
            )

            # 2. Initialize operator passphrase on this fresh install
            init_resp = await client.post(
                f"{base_url}/v1/auth/initialize",
                json={"passphrase": "correct-horse-battery-staple"},
            )
            assert init_resp.status_code == 200, init_resp.text
            token = init_resp.json()["sessionToken"]
            headers = {"Authorization": f"Bearer {token}"}

            # 3. Wait for all 4 seeded default components to report running in this PID
            comps = await _wait_until(
                lambda: _components_running(
                    client,
                    base_url,
                    headers,
                    expected={"control", "gateway", "library", "store"},
                ),
                wait_seconds=60.0,
                description="default components running in-process",
            )
            gateway_url = comps["gateway"]["url"].rstrip("/")
            for name in ("control", "gateway", "library", "store"):
                assert comps[name]["pid"] == this_pid, (name, comps[name])

            # 4. Add two multiplexed inference-drivers + one tool-driver in-process
            for payload in (
                {
                    "name": "companion-driver",
                    "kind": "inference-driver",
                    "url": f"http://127.0.0.1:{companion_port}",
                    "spawn": {
                        "configFile": str(companion_cfg),
                        "env": {
                            "EUGENE_PLEXUS_DRIVER_MANAGED_KEYS": "provider,modelId,baseUrl"
                        },
                    },
                },
                {
                    "name": "operator-driver",
                    "kind": "inference-driver",
                    "url": f"http://127.0.0.1:{custom_driver_port}",
                    "spawn": {"configFile": str(operator_cfg)},
                },
                {
                    "name": "search-tools",
                    "kind": "tool-driver",
                    "url": f"http://127.0.0.1:{tool_driver_port}",
                    "spawn": {"configFile": str(tools_cfg)},
                },
            ):
                add_resp = await client.post(
                    f"{base_url}/v1/components",
                    headers=headers,
                    json=payload,
                )
                assert add_resp.status_code == 201, add_resp.text

            all_names = {
                "control",
                "gateway",
                "library",
                "store",
                "companion-driver",
                "operator-driver",
                "search-tools",
            }
            comps = await _wait_until(
                lambda: _components_running(client, base_url, headers, expected=all_names),
                wait_seconds=60.0,
                description="all 7 multiplexed components running",
            )
            pids = {comps[n]["pid"] for n in all_names}
            assert pids == {this_pid}, f"Expected single unified PID {this_pid}, got {comps}"

            # 5. Verify per-instance managed_keys isolation across multiplexed drivers!
            comp_patch = await client.patch(
                f"{base_url}/api/proxy/companion-driver/v1/config",
                headers=headers,
                json={"modelId": "hack-attempt"},
            )
            assert comp_patch.status_code == 200, comp_patch.text
            assert comp_patch.json()["applied"] == []
            assert comp_patch.json()["rejected"][0]["key"] == "modelId"

            op_patch = await client.patch(
                f"{base_url}/api/proxy/operator-driver/v1/config",
                headers=headers,
                json={"modelId": "editable-model-v2"},
            )
            assert op_patch.status_code == 200, op_patch.text
            assert op_patch.json()["applied"] == ["modelId"]
            assert op_patch.json()["rejected"] == []

            # 6. Verify proxy reachability to library, store, control, and gateway
            for target_path in (
                "/api/proxy/library/v1/config",
                "/api/proxy/store/v1/config",
                "/api/proxy/control/healthz",
                "/api/proxy/gateway/healthz",
            ):
                resp = await client.get(f"{base_url}{target_path}", headers=headers)
                assert resp.status_code == 200, (target_path, resp.text)

            # 7. Verify external TCP client access directly to the embedded gateway port
            gw_health = await client.get(f"{gateway_url}/healthz")
            assert gw_health.status_code == 200, gw_health.text

            client_key_resp = await client.post(
                f"{base_url}/v1/auth/client-keys",
                headers=headers,
                json={"name": "integration-sdk-test"},
            )
            assert client_key_resp.status_code == 201, client_key_resp.text
            client_key = client_key_resp.json()["token"]

            gw_models = await client.get(
                f"{gateway_url}/v1/models",
                headers={"Authorization": f"Bearer {client_key}"},
            )
            assert gw_models.status_code == 200, gw_models.text

            # 8. Verify in-process component restart via /v1/admin/restart does NOT exit daemon
            admin_restart = await client.post(
                f"{base_url}/api/proxy/operator-driver/v1/admin/restart",
                headers=headers,
            )
            assert admin_restart.status_code == 202, admin_restart.text
            await asyncio.sleep(0.8)
            comps_after = await _wait_until(
                lambda: _components_running(
                    client, base_url, headers, expected={"operator-driver"}
                ),
                wait_seconds=45.0,
                description="operator-driver restarted in-process",
            )
            assert comps_after["operator-driver"]["pid"] == this_pid

            doc_resp = await client.get(
                f"{base_url}/api/proxy/operator-driver/v1/config",
                headers=headers,
            )
            assert doc_resp.status_code == 200
            assert doc_resp.json()["modelId"] == "editable-model-v2"
    finally:
        server.should_exit = True
        with contextlib.suppress(TimeoutError):
            await asyncio.wait_for(serve_task, timeout=20.0)
        if not serve_task.done():
            serve_task.cancel()
            with contextlib.suppress(asyncio.CancelledError, BaseException):
                await serve_task


async def _agent_ready(client: httpx.AsyncClient, base_url: str) -> bool:
    resp = await client.get(f"{base_url}/healthz")
    return resp.status_code == 200


async def _components_running(
    client: httpx.AsyncClient,
    base_url: str,
    headers: dict[str, str],
    *,
    expected: set[str],
) -> dict[str, Any] | None:
    resp = await client.get(f"{base_url}/v1/components", headers=headers)
    if resp.status_code != 200:
        return None
    by_name = {c["name"]: c for c in resp.json().get("components", [])}
    if not expected.issubset(by_name):
        return None
    if all(by_name[name]["status"] == "running" for name in expected):
        return by_name
    return None
