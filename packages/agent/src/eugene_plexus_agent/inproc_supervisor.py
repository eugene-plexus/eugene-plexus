"""In-process ASGI supervision for Eugene Plexus control-plane components.

Hosts `control`, `gateway`, `library`, `store`, multiplexed `inference-driver`
instances, and multiplexed `tool-driver` instances inside the unified per-host
daemon on a shared asyncio event loop:

- Internal HTTP traffic (`agent` <-> `control` <-> `gateway` <-> `library` <->
  `store` <-> `inference-driver` <-> `tool-driver`, plus `/api/proxy/*` and
  `:8083` `MachinePort` forwarding) routes directly in memory through
  `eugene_plexus_common._machine_transport.register_inproc_app` with zero child
  processes and zero loopback TCP sockets.
- When `listen_tcp=True` (enabled by `build_server`), `gateway` also opens its
  external TCP socket via an embedded `uvicorn.Server` (mirroring
  `machine_port._Inner`, with `lifespan="off"` and no signal-handler takeover)
  so external OpenAI, Anthropic, Gemini, and MCP clients connect to `:8080` as
  normal.
- Every component retains its own FastAPI app, `app.state`, `ConfigStore`, YAML
  config file, auth state, and crash/safe-mode isolation. Third-party native
  inference engines (`RuntimeSupervisor`), `Workbench` (`AppManager`), and
  `site-host` (`SiteHostSupervisor`) remain separate OS processes.
"""

from __future__ import annotations

import asyncio
import contextlib
import importlib
import logging
import os
import socket
import time
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx

from . import ports
from ._generated.models import ComponentEntry, ComponentKind
from ._http import shared_internal_client
from ._machine_transport import (
    register_inproc_app,
    unregister_inproc_app,
)
from .auth_state import AuthState
from .supervisor import (
    _COMPONENT_SPECS,
    _CRASH_BACKOFF_THRESHOLD,
    _DRAIN_DEFAULT_SECONDS,
    _DRAIN_POLL_SECONDS,
    _STABLE_READY_SECONDS,
    DRAIN_KILL_GRACE_SECONDS,
    ProcessState,
    SpawnPlan,
    SpawnPlanError,
    _ComponentPlanner,
    _seconds_until,
)


class _EmbeddedTcpListener:
    """Embedded uvicorn TCP listener without signal-handler or logger takeover."""

    def __init__(self, app: Any, *, host: str, port: int) -> None:
        import uvicorn

        family = socket.AF_INET6 if ":" in host else socket.AF_INET
        sock = socket.socket(family, socket.SOCK_STREAM)
        try:
            if os.name != "nt":
                sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            sock.bind((host, port))
        except BaseException:
            sock.close()
            raise
        self.sock = sock
        self.host = host
        self.port = int(sock.getsockname()[1])

        config = uvicorn.Config(
            app,
            lifespan="off",
            log_config=None,
            log_level=None,
            proxy_headers=False,
            forwarded_allow_ips=[],
            timeout_keep_alive=30,
        )
        config.access_log = False
        config.load()
        self.server = uvicorn.Server(config)
        self.server.lifespan = config.lifespan_class(config)

    async def start(self) -> None:
        await self.server.startup(sockets=[self.sock])

    async def stop(self) -> None:
        with contextlib.suppress(Exception):
            await self.server.shutdown(sockets=[self.sock])
        with contextlib.suppress(Exception):
            self.sock.close()


def _build_component_settings(module_name: str, env_prefix: str, env: dict[str, str]) -> Any:
    """Instantiate `<module>.settings.Settings` purely from `plan.env` without
    mutating `os.environ`, anchoring relative data files beside `config_file`."""
    settings_mod = importlib.import_module(f"{module_name}.settings")
    settings_cls = settings_mod.Settings

    kwargs: dict[str, Any] = {}
    prefix = f"{env_prefix}_"
    for field_name, field_info in settings_cls.model_fields.items():
        alias = field_info.validation_alias
        if isinstance(alias, str) and alias in env:
            kwargs[alias] = env[alias]
            continue
        env_key = f"{prefix}{field_name.upper()}"
        if env_key in env:
            kwargs[field_name] = env[env_key]
        elif env_key in os.environ:
            # `_ComponentPlanner` explicitly removed this key (e.g. MASTER_KEY
            # while locked); prevent `BaseSettings` from reading stale outer env.
            kwargs[field_name] = field_info.default

    # Always pin `managed_keys` per driver instance so companion drivers and
    # operator-added drivers multiplexed in one process never share state.
    if "managed_keys" in settings_cls.model_fields and "managed_keys" not in kwargs:
        kwargs["managed_keys"] = ""

    instance = settings_cls(**kwargs)
    config_file = getattr(instance, "config_file", None)
    if isinstance(config_file, Path):
        config_dir = config_file.resolve().parent
        if hasattr(instance, "metrics_file") and "metrics_file" not in kwargs:
            instance.metrics_file = config_dir / "metrics.sqlite3"
        if hasattr(instance, "state_dir") and "state_dir" not in kwargs:
            instance.state_dir = config_dir / "control-state"
        if hasattr(instance, "state_file") and "state_file" not in kwargs:
            instance.state_file = config_dir / "library-state.json"
    return instance


class InProcessComponent:
    """Supervises one Eugene Plexus Python component in-process via ASGI."""

    def __init__(
        self,
        planner: _ComponentPlanner,
        log: logging.Logger,
        *,
        listen_tcp: bool = False,
    ) -> None:
        self._planner = planner
        self._log = log
        self._listen_tcp = listen_tcp
        self._task: asyncio.Task[None] | None = None
        self._exit_event: asyncio.Event | None = None
        self._running = False
        self._stop_requested = False
        self._expected_exit = False
        self._consecutive_crashes = 0
        self._was_ready = False
        self._ready_since: float | None = None
        self._last_port: int | None = None
        self._drained = False
        self._restart_task: asyncio.Task[None] | None = None
        self._restarts_wanted = 0

        self.state: ProcessState = ProcessState.starting
        self.degraded = False
        self.last_argv: list[str] | None = None
        self.last_bind_host: str | None = None
        self.last_error: str | None = None
        self.last_restart: datetime | None = None
        self.spawns = 0
        self.last_launch_settings: dict[str, object] | None = None

    @classmethod
    def for_component(
        cls,
        entry: ComponentEntry,
        log: logging.Logger,
        auth_state: AuthState | None = None,
        shared_child_env: Callable[..., dict[str, str]] | None = None,
        standby_env: Callable[[], dict[str, str]] | None = None,
        *,
        listen_tcp: bool = False,
    ) -> InProcessComponent:
        return cls(
            _ComponentPlanner(entry, log, auth_state, shared_child_env, standby_env),
            log,
            listen_tcp=listen_tcp,
        )

    @property
    def name(self) -> str:
        return self._planner.name

    @property
    def pid(self) -> int | None:
        return os.getpid() if self._running else None

    @property
    def supervising(self) -> bool:
        return self._task is not None and not self._task.done()

    @property
    def stopping(self) -> bool:
        return False

    def _drains(self) -> bool:
        return self._planner.entry.kind is ComponentKind.gateway

    def start(self) -> None:
        self._stop_requested = False
        self._consecutive_crashes = 0
        self._task = asyncio.create_task(self._run(), name=f"inproc:{self.name}")

    async def restart(self) -> None:
        self._consecutive_crashes = 0
        self._planner.reset()
        exit_ev = self._exit_event
        if self._running and exit_ev is not None and self._drains():
            self._expected_exit = True
            self._restarts_wanted += 1
            if self._restart_task is None or self._restart_task.done():
                self._restart_task = asyncio.create_task(
                    self._restart_gateway_in_background(),
                    name=f"inproc-restart:{self.name}",
                )
            return
        if self._running and exit_ev is not None:
            self._expected_exit = True
            exit_ev.set()
        elif self._task is None or self._task.done():
            self.start()

    async def _restart_gateway_in_background(self) -> None:
        try:
            done = 0
            seen_spawns = -1
            while done < self._restarts_wanted and not self._stop_requested:
                done = self._restarts_wanted
                deadline = time.perf_counter() + 30.0
                while time.perf_counter() < deadline and not self._stop_requested:
                    if self._running and self.spawns != seen_spawns:
                        seen_spawns = self.spawns
                        break
                    await asyncio.sleep(0.05)
                else:
                    return
                await self.drain_first()
                if self._running and self.spawns == seen_spawns and self._exit_event is not None:
                    self._expected_exit = True
                    self._exit_event.set()
        except Exception:
            self._log.exception("in-process restart of %s failed", self.name)

    async def drain_first(self, cap: float | None = None) -> None:
        if (
            self._drained
            or self._planner.entry.kind is not ComponentKind.gateway
            or not self._running
        ):
            return
        self._drained = True
        url = str(self._planner.entry.url).rstrip("/")
        began = time.perf_counter()
        limit = cap if cap is not None else _DRAIN_DEFAULT_SECONDS + DRAIN_KILL_GRACE_SECONDS
        try:
            client = shared_internal_client("gateway-drain", timeout=5.0)
            headers = self._planner.agent_headers()
            answer = await client.post(f"{url}/v1/admin/drain", headers=headers)
            if answer.status_code in (404, 405) or answer.status_code >= 400:
                return
            left = _seconds_until(answer.json().get("deadline"))
            if left is not None:
                own = time.perf_counter() - began + left + DRAIN_KILL_GRACE_SECONDS
                limit = own if cap is None else min(cap, own)
            while self._running and time.perf_counter() - began < limit:
                await asyncio.sleep(_DRAIN_POLL_SECONDS)
                with contextlib.suppress(httpx.HTTPError, ValueError):
                    view = await client.get(f"{url}/v1/admin/drain", headers=headers)
                    if view.status_code == 200 and view.json().get("state") == "exiting":
                        return
        except (httpx.HTTPError, ValueError) as exc:
            self._log.info("could not drain in-process %s before its stop: %s", self.name, exc)

    async def stop(self, *, drain_cap: float | None = None) -> None:
        self._stop_requested = True
        self._expected_exit = True
        restarting = self._restart_task
        if restarting is not None and not restarting.done():
            limit = (
                drain_cap
                if drain_cap is not None
                else _DRAIN_DEFAULT_SECONDS + DRAIN_KILL_GRACE_SECONDS
            )
            with contextlib.suppress(TimeoutError):
                await asyncio.wait_for(asyncio.shield(restarting), limit)
            restarting.cancel()
            await asyncio.gather(restarting, return_exceptions=True)
        await self.drain_first(drain_cap)
        if self._exit_event is not None:
            self._exit_event.set()
        if self._task is not None:
            with contextlib.suppress(TimeoutError):
                await asyncio.wait_for(self._task, timeout=10.0)
            if not self._task.done():
                self._task.cancel()
                with contextlib.suppress(asyncio.CancelledError, BaseException):
                    await self._task

    def observe_readiness(self, ready: bool) -> None:
        if ready:
            self._was_ready = True
            if self._ready_since is None:
                self._ready_since = time.perf_counter()
        else:
            self._ready_since = None

    async def _run(self) -> None:
        while not self._stop_requested:
            await self._spawn_once()
            if self._stop_requested or self.state == ProcessState.not_spawnable:
                return
            if self._consecutive_crashes >= _CRASH_BACKOFF_THRESHOLD:
                self._log.error(
                    "%s crash threshold reached (last error: %s)",
                    self.name,
                    self.last_error,
                )
                if not self._planner.on_crash_threshold():
                    self.state = ProcessState.crashed
                    return
                self._consecutive_crashes = 0
            if self._consecutive_crashes > 0:
                await asyncio.sleep(min(2.0 * self._consecutive_crashes, 10.0))

    async def _spawn_once(self) -> None:
        self._was_ready = False
        self._ready_since = None
        try:
            plan = self._planner.plan()
        except SpawnPlanError as e:
            self._log.error("refusing to host %s in-process: %s", self.name, e)
            self.state = ProcessState.crashed
            self.last_error = str(e)
            self._consecutive_crashes += 1
            return
        except Exception as e:
            self._log.exception("planner for %s raised; treating as a crash", self.name)
            self.state = ProcessState.crashed
            self.last_error = f"planner raised {type(e).__name__}: {e}"
            self._consecutive_crashes += 1
            return

        if plan is None:
            self.state = ProcessState.not_spawnable
            return

        await self._host_plan(plan)

    async def _host_plan(self, plan: SpawnPlan) -> None:
        entry = self._planner.entry
        spec = _COMPONENT_SPECS[entry.kind]
        prefix = spec.env_prefix

        exit_event = asyncio.Event()
        self._exit_event = exit_event

        def _request_self_exit() -> None:
            self._expected_exit = True
            exit_event.set()

        self.state = ProcessState.starting
        self.degraded = plan.degraded
        self._last_port = plan.port
        self.last_argv = [f"inproc:{spec.module}"]
        self.last_bind_host = plan.env.get(f"{prefix}_BIND_HOST")
        self.last_restart = datetime.now(UTC)
        self.spawns += 1
        self._drained = False
        self.last_error = None

        registered_urls: list[str] = []
        listener: _EmbeddedTcpListener | None = None
        app: Any = None
        started_at = time.perf_counter()

        try:
            comp_settings = _build_component_settings(spec.module, prefix, plan.env)
            app_mod = importlib.import_module(f"{spec.module}.app")
            app = app_mod.create_app(comp_settings)
            app.state.request_exit = _request_self_exit

            entry_url = str(entry.url).rstrip("/")
            bind_host = str(getattr(comp_settings, "bind_host", None) or "127.0.0.1")
            bind_port_raw = plan.env.get(f"{prefix}_BIND_PORT")
            bind_port = (
                int(bind_port_raw) if bind_port_raw else urlparse(entry_url).port
            )

            async with app.router.lifespan_context(app):
                register_inproc_app(entry_url, app)
                registered_urls.append(entry_url)
                if bind_port is not None:
                    inner_url = f"http://127.0.0.1:{bind_port}"
                    if inner_url != entry_url:
                        register_inproc_app(inner_url, app)
                        registered_urls.append(inner_url)

                if (
                    self._listen_tcp
                    and entry.kind is ComponentKind.gateway
                    and bind_port is not None
                ):
                    self._last_port = bind_port
                    listener = _EmbeddedTcpListener(app, host=bind_host, port=bind_port)
                    await listener.start()
                    self._log.info(
                        "hosting %s in-process (ASGI + TCP %s:%d)",
                        self.name,
                        bind_host,
                        listener.port,
                    )
                else:
                    self._log.info("hosting %s in-process (ASGI)", self.name)

                self._running = True
                await exit_event.wait()
        except OSError as exc:
            exited_at = time.perf_counter()
            if (
                self._ready_since is not None
                and exited_at - self._ready_since >= _STABLE_READY_SECONDS
            ):
                self._consecutive_crashes = 0
            self._consecutive_crashes += 1
            collision = ports.explain_collision(self._last_port, str(exc))
            self.last_error = collision or f"{type(exc).__name__}: {exc}"
            self.state = ProcessState.crashed
            self._log.warning(
                "%s failed in-process (consecutive crashes: %d): %s",
                self.name,
                self._consecutive_crashes,
                self.last_error,
            )
            return
        except Exception as exc:
            exited_at = time.perf_counter()
            if (
                self._ready_since is not None
                and exited_at - self._ready_since >= _STABLE_READY_SECONDS
            ):
                self._consecutive_crashes = 0
            self._consecutive_crashes += 1
            self.last_error = f"{type(exc).__name__}: {exc}"
            self.state = ProcessState.crashed
            self._log.warning(
                "%s failed in-process after %.2fs (consecutive crashes: %d): %s",
                self.name,
                exited_at - started_at,
                self._consecutive_crashes,
                self.last_error,
            )
            return
        finally:
            self._running = False
            if self._exit_event is exit_event:
                self._exit_event = None
            if listener is not None:
                await listener.stop()
            for url in registered_urls:
                unregister_inproc_app(url, app)

        if self._stop_requested:
            self.state = ProcessState.exited
            return

        self._expected_exit = False
        self.state = ProcessState.exited
        self._consecutive_crashes = 0
        self._log.info("%s restarting in-process", self.name)
