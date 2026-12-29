# Eugene Plexus

[![CI](https://github.com/eugene-plexus/eugene-plexus/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/eugene-plexus/eugene-plexus/actions/workflows/ci.yml)
[![License: Apache 2.0](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)
[![Python 3.12+](https://img.shields.io/badge/python-3.12%2B-3776AB.svg)](pyproject.toml)
[![OpenAPI 3.1](https://img.shields.io/badge/OpenAPI-3.1-6BA539.svg)](contracts/openapi/)

**Self-hosted control plane for organized local AI inference — zero-copy model folders, hardware-fit scoring, multi-machine GPU mesh, household accounts, and unified OpenAI / Anthropic / Gemini / MCP endpoints.**

[Website & Install Guide](https://eugeneplexus.com/install/) ·
[Workbench Chat & Studio](https://eugeneplexus.com/workbench/) ·
[Architecture](docs/design/local-inference-control-plane.md) ·
[Contributing](CONTRIBUTING.md)

---

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="https://raw.githubusercontent.com/eugene-plexus/eugene-plexus/main/website/public/screenshots/multi-machine-backends.webp">
        <img src="https://raw.githubusercontent.com/eugene-plexus/eugene-plexus/main/website/public/screenshots/multi-machine-backends.webp" alt="Eugene Plexus multi-machine backends showing a container host and an RTX 5090 workstation managed from one console" />
      </a>
      <br />
      <strong>One Console, Multiple Machines</strong> — Keep the control plane &amp; API endpoint on an always-on NAS/Unraid box while running heavy inference on your gaming PC's GPU.
    </td>
    <td width="50%" valign="top">
      <a href="https://raw.githubusercontent.com/eugene-plexus/eugene-plexus/main/website/public/screenshots/discover-fit.webp">
        <img src="https://raw.githubusercontent.com/eugene-plexus/eugene-plexus/main/website/public/screenshots/discover-fit.webp" alt="Eugene Plexus Library Discover view with hardware-fit scoring across quantizations and context sizes" />
      </a>
      <br />
      <strong>Hardware-Fit Scoring Before You Download</strong> — See exact VRAM, RAM offload, and context-length fit for each machine before pulling a 20+ GB file.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="https://raw.githubusercontent.com/eugene-plexus/eugene-plexus/main/website/src/assets/screenshots/workbench-citation.png">
        <img src="https://raw.githubusercontent.com/eugene-plexus/eugene-plexus/main/website/src/assets/screenshots/workbench-citation.png" alt="Eugene Plexus Workbench chat interface with per-person sign-in, cited document search, and personal memory" />
      </a>
      <br />
      <strong>Workbench for the Whole Household</strong> — Per-person sign-in with private chat history, cited document collections, personal memory, and web search.
    </td>
    <td width="50%" valign="top">
      <a href="https://raw.githubusercontent.com/eugene-plexus/eugene-plexus/main/website/public/screenshots/gateway-observability.webp">
        <img src="https://raw.githubusercontent.com/eugene-plexus/eugene-plexus/main/website/public/screenshots/gateway-observability.webp" alt="Eugene Plexus Gateway Observability dashboard showing backend capacity, routing slots, and traffic status" />
      </a>
      <br />
      <strong>Gateway Observability &amp; Fair Queueing</strong> — Live routing slots, capacity gauges, and prompt-cache-aware load balancing across every backend.
    </td>
  </tr>
</table>

---

## Built for Real Home & Multi-Machine Setups

- **Always-on Unraid / NAS front door + Gaming PC GPU worker (with optional cloud failover):** Run the lightweight control plane and unified API endpoint (`:8080`) 24/7 on Unraid, a mini-PC, or a homelab server, then enroll your gaming desktop (e.g., an RTX 5090) as a GPU worker over LAN or Tailscale. When you sit down to game, pause inference in one click from the Windows tray — and choose per route whether requests **fail over automatically to a cloud backup** (OpenRouter, OpenAI, Anthropic, Gemini) or **fail closed** to stay strictly local-only. Sleeping models wake automatically on demand.
- **Serve one local AI stack to everyone in the house:** Use the built-in **People** directory and **Workbench** (one-click install from **Apps**) so every household member gets their own login, private chats, document collections, and memory — 100% Apache 2.0 open source with no per-seat fees or model caps. Fair queueing and cache-aware routing keep concurrent requests smooth, and you can issue per-app keys for Open WebUI, Cursor, Claude Code, or Codex.

  👉 Step-by-step walkthrough: **[Share local AI with your household (NAS + gaming PC + cloud backup)](https://eugeneplexus.com/guides/household-nas-and-gaming-pc)**

---

## Why Eugene Plexus?

Local inference tools frequently force an unpleasant trade-off: either copy your multi-gigabyte weights into an opaque content-addressed blob store wrapped around a single engine, or hand-maintain shell scripts, port numbers, and proxy configs across machines.

**Eugene Plexus (`v0.7.5`) organizes local inference without taking ownership of your files:**

1. **Zero-copy model folders.** Point Eugene at the folders where you already keep GGUF, safetensors, diffusion/Flux checkpoints, and LoRAs. Eugene scans and indexes them in place, downloads resumably from Hugging Face straight into your chosen folder, and leaves every model file untouched if you ever uninstall.
2. **Hardware-fit scoring before launch.** Inspect VRAM/RAM fit across quantizations and cards before downloading or launching, then save per-model launch profiles.
3. **Upstream engines, supervised cleanly.** Install, update, and supervise unmodified upstream `llama.cpp`, `stable-diffusion.cpp`, Apple Silicon `MLX`, or `vLLM` from the browser. Crashed engines restart with diagnostics; idle models unload automatically and wake on demand.
4. **Unified single-process control plane.** A single lightweight Python daemon per machine hosts the node agent, web console, trust root, routing gateway, model library, file store, and multiplexed inference/tool drivers in-process via ASGI — zero loopback socket sprawl and minimal idle RAM — while keeping native C++/CUDA inference engines and apps isolated in their own OS processes.
5. **One front door for every tool.** Point your apps, SDKs, Cursor, Codex, Claude Code, or Open WebUI at `:8080` using per-app revocable client keys:
   - OpenAI `/v1/chat/completions`, `/v1/responses`, `/v1/embeddings`, `/v1/images/*`, `/v1/audio/*`, `/v1/files`, `/v1/models`
   - Anthropic `/v1/messages`
   - Google Gemini `/v1beta/models/{model}:generateContent` & `:streamGenerateContent`
   - Streamable HTTP `/mcp`
6. **Cache-aware routing & multi-machine mesh.** Combine local GPUs across Windows, Linux, macOS, and NAS containers over LAN or Tailscale with pinned-SPKI TLS (`:8083`) and prompt-cache-aware load balancing.
7. **Workbench built in.** Install **Workbench** with one click from **Apps** in the console for everyday chat, grounded document collections, personal memory, image/speech/video generation, and human-approved MCP tools.

---

## Quick Start

### 1. One-Command OS Service Installers (`v0.7.5`, Recommended)

Installs an isolated Python runtime, registers an OS background service that survives reboots without an interactive login (plus the Windows tray pause/resume icon for gaming), and requires no pre-installed Python, Node.js, or Git. Everything after installation happens in your browser at `http://127.0.0.1:8079/`.

**Windows (PowerShell):**

```powershell
irm https://eugeneplexus.com/releases/v0.7.5/install.ps1 | iex
```

**Linux & macOS:**

```sh
curl -fsSL https://eugeneplexus.com/releases/v0.7.5/install.sh | sh
```

See the full [Install & First-Reply Guide](https://eugeneplexus.com/install/) for per-user installs (`-NoService` / `--user`), updates, and clean removal.

### 2. Docker, Unraid & NAS Control Plane

```bash
docker compose -f installers/docker/compose.yaml up -d
```

- **Prebuilt images:** `ghcr.io/eugene-plexus/control-plane:v0.7.5` (and `:edge`). Mount your models directory at `/models` and optional NVIDIA GPU passthrough (`capabilities: [gpu]`) as shown in [`installers/docker/compose.yaml`](installers/docker/compose.yaml).
- **Unraid:** Use the included template at [`installers/unraid/eugene-plexus.xml`](installers/unraid/eugene-plexus.xml) to run the control plane and `:8080` API door 24/7 on your Unraid server.
- **Add your gaming PC's GPU:** Open **Machines → Add a node** in the NAS console to mint a one-time join token, then run the printed command on your desktop to install and join in one step:

  ```powershell
  # Windows GPU worker
  & ([scriptblock]::Create((irm https://eugeneplexus.com/releases/v0.7.5/install.ps1))) -Join 'http://NAS-IP:8283' -Token 'JOIN-TOKEN'
  ```

  ```sh
  # Linux GPU worker
  curl -fsSL https://eugeneplexus.com/releases/v0.7.5/install.sh | sh -s -- --join 'http://NAS-IP:8283' --token 'JOIN-TOKEN'
  ```

  Once joined, manage and launch models on your desktop GPU directly from the NAS console.

---

## Architecture

```
External Apps / SDKs / CLI Tools                 Browser Console (:8079)
 (OpenAI, Anthropic, Gemini, MCP)                          │
               │                                           ▼
               ▼                  ┌──────────────────────────────────────────────┐
      Gateway Door (:8080) ─────▶ │   Unified Control-Plane Daemon (1 Python PID)│
                                  │                                              │
  Other Machines (:8083 TLS) ───▶ │  agent ── control ── gateway ── library      │
                                  │    │                   │          store      │
                                  │    │      in-memory ASGI transport           │
                                  │    └── inference-driver (×N) / tool-driver   │
                                  └───────────┬──────────────────────┬───────────┘
                                              │                      │
                             Separate OS Proc │                      │ Isolated App Account
                                              ▼                      ▼
                                   Upstream Engine Binaries      Workbench / Open WebUI
                                 (llama-server, sd-server,         & Job Site Workers
                                     mlx_lm, vllm, ...)
```

Two layers are strictly separated and enforced in CI via `import-linter`: the routing **gateway** never imports **inference-driver** internals or backend-specific code. Every component owns its own OpenAPI 3.1 contract, schema-driven `/v1/config` surface, and fault-isolated YAML state file.

### Monorepo Layout

```
eugene-plexus/
├── src/eugene_plexus/          Umbrella package & unified `eugene` CLI
├── contracts/openapi/          OpenAPI 3.1 contracts (single source of truth)
├── packages/
│   ├── common/                 Shared transport, JWS tokens, secretbox, GPU probe
│   ├── agent/                  Host supervisor, engine adapters, admission, ASGI host
│   ├── control/                Install trust root, replicated log, warm standby, SSO
│   ├── gateway/                OpenAI/Anthropic/Gemini/MCP router & cache balancer
│   ├── inference-driver/       Multiplexed per-backend inference adapters
│   ├── library/                Zero-copy model scanner, HF downloads, hardware fit
│   ├── store/                  File & blob storage for gateway `/v1/files`
│   ├── tool-driver/            Multiplexed web-search & remote MCP tool drivers
│   ├── site-host/              Job Site enrollment & per-user OS tool workers
│   ├── ui/                     Next.js static web console (`eugene-plexus-ui` wheel)
│   └── workbench/              First-party chat, RAG, memory & media app spoke
├── installers/                 Windows, Linux/macOS, Docker, and Unraid installers
├── website/                    Astro documentation & public site (eugeneplexus.com)
├── scripts/                    Offline codegen (`codegen.py`) & wheel builder (`build_wheels.py`)
└── tests/integration/          End-to-end unified daemon & CLI integration suite
```

---

## Developing from Source

Requirements: **Python 3.12+**, **[`uv`](https://docs.astral.sh/uv/)**, and **Node.js 22+**.

```bash
# 1. Sync the unified Python workspace (all 12 packages editable in .venv)
uv sync --locked --dev

# 2. Build the web console static bundle once (or run `npm --prefix packages/ui run dev`)
npm --prefix packages/ui ci
npm --prefix packages/ui run build:python

# 3. Start Eugene locally on isolated dev ports
uv run eugene up --data-dir ./.dev-install --port 18079 --open
```

### Common Developer Commands

```bash
# Regenerate all Python Pydantic models + TypeScript types after editing contracts/openapi/*.yaml
uv run python scripts/codegen.py
uv run python scripts/codegen.py --check

# Verify architectural layer boundaries
uv run lint-imports

# Run unit tests for a component or the unified daemon integration suite
(cd packages/gateway && uv run pytest -n auto -q)
uv run pytest --import-mode=importlib -v tests/integration

# Build and verify all 12 distributable Python wheels into ./dist
uv run python scripts/build_wheels.py --frontend-if-missing --checksums
```

---

## License

Apache License 2.0 — see [LICENSE](LICENSE) and [NOTICE](NOTICE). Code contributions use Developer Certificate of Origin (`git commit -s`); see [CONTRIBUTING.md](CONTRIBUTING.md).
