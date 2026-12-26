# Agent Rules — Eugene Plexus

Antigravity (Gemini) is the primary engineering agent for Eugene Plexus (`eugene-plexus/eugene-plexus`). These rules govern all work in this monorepo.

## Workspace Topology

Eugene Plexus is a unified Python 3.12 (`uv` workspace) + TypeScript/Node monorepo:

- `pyproject.toml` / `src/eugene_plexus/` — Umbrella `eugene-plexus` distribution and unified `eugene` / `eugene-plexus` CLI (`eugene up`, `eugene status`, `eugene doctor`, `eugene join`, `eugene site`).
- `contracts/openapi/` — OpenAPI 3.1 contracts (`agent.yaml`, `control.yaml`, `gateway.yaml`, `inference-driver.yaml`, `library.yaml`, `site-host.yaml`, `store.yaml`, `tool-driver.yaml`, `components/common.yaml`, and `run-operations.json`).
- `packages/common/` — Leaf runtime primitives (`_http.py`, `_machine_transport.py`, `tokens.py`, `security.py`, `gpu_probe.py`, `egress_guard.py`, `body_limit.py`, `client_admission.py`, `_private_files.py`, `_build.py`).
- `packages/agent/` — Per-host supervisor, engine lifecycle (`RuntimeSupervisor`), hardware admission, machine port (`:8083`), client TLS doors, UI asset serving (`:8079`), and `InProcessComponent` ASGI hosting.
- `packages/control/` — Install trust root, node registry, replicated state log, warm standby, and People/SSO directory.
- `packages/gateway/` — Unified routing front door (`:8080`: OpenAI Chat/Embeddings/Responses/Audio/Images, Anthropic Messages, Gemini `generateContent`, and MCP), cache-aware load balancing, fair queueing, and priority failover.
- `packages/inference-driver/` — Per-backend inference adapter (local engines via `runtimeName`, OpenAI-compatible HTTP, Gemini API, ElevenLabs, and local CLI backends). Multiplexed N times in-process.
- `packages/library/` — Zero-copy recursive model scanner (GGUF, safetensors, diffusion/Flux bundles, LoRAs), launch profiles, Hugging Face discovery, resumable downloads, and hardware-fit scoring.
- `packages/store/` — Managed file/blob store backing the gateway's `/v1/files` platform door.
- `packages/tool-driver/` — Server-run web-search and remote MCP tool accounts. Multiplexed M times in-process.
- `packages/ui/` — Next.js static web console packaged into the `eugene-plexus-ui` Python wheel.
- `packages/workbench/` — First-party chat, document RAG, memory, and media app (`eugene-plexus-workbench`), running as an isolated spoke process that reaches the hub strictly over HTTP/OIDC doors.
- `packages/site-host/` — Per-machine Job Site enrollment and per-user OS-account tool workers.
- `installers/` — Windows (`install.ps1`), Linux/macOS (`install.sh`), Docker (`installers/docker/Dockerfile` + Compose files), and Unraid templates.
- `website/` — Astro public documentation and landing site (`eugeneplexus.com`).
- `tests/integration/` — Cross-component integration tests for the unified single-process daemon and CLI.

## Host, Hardware & Live-Install Boundaries (Non-Negotiable)

- **Never touch the live Eugene installation** on Troy's workstation (`C:\ProgramData\EugenePlexus`, Windows service `EugenePlexusAgent`, or live ports `8079–8084`).
- **Never bind default ports `8079–8084`** in tests, scripts, or manual checks. Always allocate ephemeral ports outside `8079–8090`.
- **Always clear `EUGENE_PLEXUS_*` environment variables** in any subshell running tests or spawning an agent:
  `Get-ChildItem Env:EUGENE_PLEXUS_* | Remove-Item -ErrorAction SilentlyContinue`
- **Never touch active CLLM training workspaces or datasets** (`D:\py\cllm`, `D:\py\cllm-v1.5`, `D:\py\precision-weighted-training`, `D:\datasets`) and **never use the RTX 5090 GPU** (or invoke CUDA workloads) without asking Troy first.
- **Ask before elevation:** never trigger UAC elevation or modify system services/firewall rules without Troy's explicit approval.
- **Version ceiling:** keep package versions and tags within `v0.7.x` (currently `0.7.6`). Never bump to `0.8.0+` or `1.0.0` without Troy's explicit call.

## Architecture Invariants

- **Unified single-process control plane, isolated untrusted boundaries:**
  - By default (`Settings.supervisor_mode == "inproc"`), `agent` hosts `control`, `gateway`, `library`, `store`, N `inference-driver` instances, and M `tool-driver` instances in-process on one event loop via `InProcessComponent`, routing internal HTTP calls directly through `ASGITransport` in `eugene_plexus_common._machine_transport.MachineTransport` with zero child Python processes and zero loopback TCP sockets.
  - Third-party native inference engines (`llama-server`, `sd-server`, `vllm`), `Workbench` (isolated app account & venv), and `site-host` (person's own OS account) MUST remain separate OS processes.
- **Strict layer boundaries (`uv run lint-imports`):**
  1. `eugene_plexus_gateway` MUST NEVER import `eugene_plexus_inference_driver`, `eugene_plexus_tool_driver`, `eugene_plexus_agent`, or `eugene_plexus_workbench`. Keep the routing gateway cleanly separated above per-backend drivers.
  2. `eugene_plexus_common` MUST remain a pure leaf package importing no other `eugene_plexus*` package.
  3. `eugene_plexus_workbench` MUST reach the control plane only over HTTP/OIDC doors, never by importing hub packages.
- **Contract-first OpenAPI 3.1:**
  - Edit `contracts/openapi/*.yaml` first, then run `python scripts/codegen.py` to regenerate all Python Pydantic models and TypeScript schemas offline in one atomic commit.
  - Codegen uses `datamodel-code-generator` (Python) and `openapi-typescript` (TypeScript). Never use the Java `openapi-generator`.
- **Standard Config Trio:** every component serves `GET /v1/config`, `GET /v1/config/schema`, and `PATCH /v1/config`.
- **HTTP clients & timing:** build every internal/egress HTTP client through `_http.py` (`eugene_plexus_common._http`), and always use `time.perf_counter()` for elapsed durations (never `time.monotonic()`).

## Product Rules (Every Change)

- **Settings never lie:** a setting never displays a value other than the one currently in effect.
- **Observed failure causes:** every error names its observed cause and actionable fix.
- **Easy defaults, expert overrides:** zero-terminal defaults for non-technical users, with clean overrides for experts. What an operator can configure, the web UI can configure.
- **Degraded mode required:** a malformed or incomplete config file never prevents a component from starting; `/healthz` reports the cause and `/v1/config` stays reachable for repair.
- **Single-console multi-machine management:** once a worker machine joins, the operator manages it entirely from the main console without opening a second machine's UI.
- **Direct UI copy (ASD-STE100 spirit):** lead with the state or action in one clear sentence; avoid internal jargon.

## Development, Testing & Git Discipline

- **Toolchain:** use the workspace virtualenv (`d:\py\eugene-plexus\.venv\Scripts\python.exe`, CPython 3.12) and `uv`. On Windows PowerShell 5.1, do not use `&&` or `||`, and never write UTF-8 files with `Set-Content -Encoding utf8` (which writes a UTF-8 BOM); write UTF-8 without BOM and LF (`\n`) line endings.
- **Local verification before committing:**
  - Unified fast gate (clears `EUGENE_PLEXUS_*`, validates OpenAPI 3.1 contracts, checks `codegen-inputs` & `codegen --check`, runs `lint-imports`, `ruff check`, `mypy` across all 10 Python packages, frontend typechecks for `packages/ui`, `packages/workbench/web`, and `website`, and `tests/integration`):
    - PowerShell: `.\scripts\verify.ps1` (add `--package <pkg>` for targeted package unit tests, or `--full` for all workspace Python + frontend unit tests)
    - Cross-platform: `uv run python scripts/verify.py` (supports `--full`, `--package <pkg>`, `--only <steps>`, `--skip-frontend`, `--skip-mypy`, `--skip-tests`)
  - Targeted unit tests (when iterating on a single package): run `pytest -n 8 -q` from `packages/<pkg>` (with `EUGENE_PLEXUS_*` cleared).
  - Local git hooks: `.pre-commit-config.yaml` mirrors CI guardrails (UTF-8 without BOM, LF line endings, `ruff`, `lint-imports`, OpenAPI codegen checks, and DCO `Signed-off-by:` verification on `commit-msg`).
- **Commits:** sign off every commit with `git commit -s` (DCO). Stage files explicitly by path (never `git add -A` where runtime files or `docs/private/` could sit).
