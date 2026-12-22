# Hand-off: review Eugene Plexus, then design the CLLM trainer app

You are continuing work that started in the CLLM repository (`D:\py\cllm-v1.5\cllm-v1.5-dev`, a from-scratch
LLM trainer in PyTorch) and now moves to the Eugene Plexus repos checked out under `D:\py\eugene-plexus\`
(one folder per repo: agent, control, gateway, inference-driver, library, site-host, store, tool-driver,
ui, website, workbench, specs; `smoke-test` is leftover May-2026 logs, not a repo). Troy owns both. The
decision, agreed on 2026-11-21, is to fold CLLM into Plexus as an installable app that anyone with Plexus
can install and train on, the way Workbench is an app. Plexus should eventually supervise training the
way it supervises inference engines; cluster training comes last and is out of scope here.

## What you are asked to do, in order

### 1. A full code review of Plexus

The same standard that was just applied to CLLM: is the code clean, extensible, well commented, a
textbook example of good practice? Produce an honest verdict and an ordered plan, not a list of nits.
Cover every Python repo and `specs`; the Next.js UI and the Astro website get a lighter pass. Look
specifically for: dead or unreachable code; live bugs (verify each before reporting, by reading the
code paths, running the tests, or a CPU-only repro); secrets or tokens in the tree or git history;
auth and privilege boundaries (the control root, JWT verification, app isolation, the admin token);
inconsistent defaults; contracts in `specs/openapi` that drift from the code; generated code that is
stale; test gaps around the supervisor, installers and migrations; and anything that makes a new
contributor's life hard. Read `specs/CLAUDE.md`, `specs/AGENTS.md` and the root `AGENTS.md` first and
follow their rules. Do not change code during the review; the output is the report. Troy decides what
to act on. When he does, work goes through the row workflow (below), one row per change.

### 2. The app contract for a CLLM trainer

A design document, in the style of `specs/docs/design/rows/row-NN.md`, plus the OpenAPI changes it
needs, proposed as a roadmap row and not implemented until Troy approves it. It must answer:

- **Install.** How the trainer app is packaged and installed by the agent (today an app is a catalogue
  entry installed into a uv venv per version). A trainer needs a CUDA PyTorch build, GPU detection and
  several hundred megabytes of wheels; say how that fits the catalogue and the installer.
- **Supervision.** A trainer is a job, not a server: what `/healthz` means for it, how a graceful stop
  works (CLLM honours a stop file and saves a full checkpoint after the current step), what the restart
  policy must be (a diverged or crashed run must not be restarted blindly; today CLLM's watchdog resumes
  only after an outside interruption, never after a clean finish or a crash), and how that maps onto
  `SupervisedProcess` and the app lifecycle endpoints.
- **Where things live.** Runs, checkpoints (13 GB each for the current 1.6B model), the HF export, logs
  and datasets (hundreds of gigabytes, today on `D:\datasets`) relative to `EUGENE_PLEXUS_APP_DATA_DIR`
  and the Library. The Library's reserved deposit endpoint is the natural home for checkpoints and
  exports; the export is a standard Qwen3 folder that Plexus's llama.cpp and vLLM drivers already serve.
- **Configuration.** The trainer's settings exposed through the app config trio and rendered by the
  generic `ConfigEditor`. CLLM's typed config can emit one row per setting (dotted path, type, default,
  description); the contract needs the mapping from those rows to `ConfigField`.
- **Events and metrics.** How the trainer's event stream and per-step metrics reach the agent: the OTLP
  ingest at `POST /v1/logs`, the Prometheus scrape, or both; what the UI shows for a running job.
- **Authority.** Who may start, stop and resume a run, in terms of the existing powers and tokens.
- **The first workflow.** Fine-tuning an existing checkpoint (CLLM's own or any Hugging Face Qwen3
  checkpoint) on the user's data is the common case; pretraining from scratch is the research case. Align
  with row 61 (LoRA adapters as Library items) where it makes sense.
- **Resources.** GPU admission for a training job alongside inference engines (the reservations ledger
  and the reserved `resources: gpu` idea in `apps-and-spokes.md`).

Keep multi-machine training out of scope but do not design anything that would prevent it.

## What is already known about Plexus (verified on 2026-11-21; re-check anything you rely on)

- **Stack.** Python 3.12, FastAPI, hatchling, uv, pytest with pytest-asyncio, ruff for lint and format,
  mypy, pre-commit, gitleaks, GitHub Actions `ci.yml` and `integration.yml` per repo. `ui` is Next.js 16
  shipped as a Python wheel; `website` is Astro; `workbench` has a React/Vite front end in `workbench/web`.
- **Contracts.** OpenAPI 3.1 YAML in `specs/openapi`, shared schemas in `specs/openapi/components/common.yaml`.
  Each consumer pins a specs commit in `SPECS_REF`; `scripts/codegen.py` runs datamodel-code-generator
  (pydantic v2) into `src/<pkg>/_generated/`; the UI uses openapi-typescript. CI fails on stale generated
  code. A few modules are vendored byte-for-byte across repos (`specs/platform/manifest.json`,
  `VENDORED.json`). `openapi/run-operations.json` is exported from the library's FastAPI code.
- **Row workflow.** `specs/docs/design/roadmap.md` feeds `roadmap-rows.json`; `scripts/roadmap-issues.py`
  turns rows into GitHub issues labelled `row` with lane, risk and status labels; a change is a branch
  `r<row>-<slug>` made with `scripts/worktree.py`, contract first, re-pin `SPECS_REF`, regenerate, green CI
  in every touched repo, fast-forward merge, then `scripts/ship.py`. Long designs go in
  `docs/design/rows/row-NN.md`. The rules are in `specs/AGENTS.md`.
- **Apps.** An app is a catalogue entry (`agent/src/eugene_plexus_agent/apps_catalogue.yaml`, validated
  against `AppManifest` in `specs/openapi/agent.yaml`), not a component. Install builds a uv venv per app
  version under `apps/<id>/versions/<version>/venv`, test-imports the entry and writes `install.json`
  (`agent/.../apps.py`). Run is `python -m <entry>` or `module:attr` plus args. An app must bind
  `EUGENE_PLEXUS_APP_BIND_PORT` (8190 to 8289), answer `GET /healthz` (or `healthPath`), read its client key
  from `EUGENE_PLEXUS_APP_KEY_FILE`, the gateway from `EUGENE_PLEXUS_APP_GATEWAY_URL`, keep state in
  `EUGENE_PLEXUS_APP_DATA_DIR`, and with `configTrio: true` serve `GET`/`PATCH /v1/config` and
  `GET /v1/config/schema` gated by `EUGENE_PLEXUS_APP_ADMIN_TOKEN`. Every other `EUGENE_PLEXUS_*` variable is
  stripped. Control endpoints: `/v1/apps/{id}/install|start|stop|restart|rollback|config`. The UI opens an
  app on its own port in a new tab; settings render through the generic `ConfigEditor`
  (`ui/src/components/ConfigEditor.tsx`). `localActions: true` apps run in their own OS account with a
  launcher forwarding output to `POST /v1/logs`. Open WebUI installs from PyPI with a templated
  environment map; Hindsight is experimental. Workbench reads its variables with pydantic-settings.
- **Engines.** There is no plug-in driver for start and stop; `EngineAdapter` in
  `agent/src/eugene_plexus_agent/engines/base.py` (abstract `build_argv`, `probe_readiness`, `flag_schema`;
  optional `default_env`, `explain_exit`, `validate_flags`, `read_load`, `fit_model`) is code inside the
  agent. The process loop is `SupervisedProcess` with `SpawnPlanner` and `ProcessState` in `supervisor.py`;
  orphans are prevented with PDEATHSIG and Windows Job Objects (`orphan_kill.py`). Runtime declarations
  (`RuntimeSpec`) live in `agent.yaml` via `state.py`; GPU memory is reserved in an admission ledger
  (`reservations.py`). Each adapter hand-builds `ConfigField(default=..., description=...)` lists.
- **Logs, metrics, jobs.** One stamped log stream (`logs/agent.log`, `logs.py`), `GET /v1/logs`, SSE at
  `/v1/logs/stream`, OTLP-over-HTTP ingest at `POST /v1/logs` (`log_ingress.py`). Prometheus `GET /metrics`
  scrapes engines (`engine_metrics.py`); the gateway keeps request metrics in SQLite; host hardware history
  in SQLite (`host_history.py`). No event bus, no WebSocket; the UI polls. Job-like concepts: the library's
  run operations (a SQLite journal with 120 s leases claimed by the assigned node's agent,
  `library/.../run_operations.py`, `agent/.../run_worker.py`), benchmarks and profile builds with
  `preflight` and `cancel`, and an audited operations log (`operations.py`).
- **Config conventions.** Wire models are generated pydantic v2; bootstrap settings use pydantic-settings
  with attribute docstrings; runtime config is YAML exposed through the config trio with hand-written
  `ConfigField` lists; internal values are frozen dataclasses. `ConfigSchema` (`component` plus `fields`)
  is Plexus's own UI-metadata format, not JSON Schema.
- **Auth.** Every issuer signs EdDSA JWTs with its own Ed25519 key; verifiers trust only keys in a bundle
  signed by the control root, checking `typ`, `kid`, `aud`, grants and epoch (`agent/.../tokens.py`).
  Runtime start and stop need the owner's session or a ten-minute `ep-operations+jwt` with the
  `operate-models` power (`operations.py`, `dependencies.py`). Apps hold a revocable client key minted at
  install; the agent calls their config trio with a per-spawn admin token.
- **Training history.** `TrainingProject`, `TrainingRun` and `Checkpoint` schemas plus coordinator,
  trainer, data, eval and cluster contracts existed as schemas only and were deleted in specs commit
  `06ee589`; they survive at `113559a` (`specs/CHANGELOG.md`, the kill list in
  `docs/design/local-inference-control-plane.md`). `apps-and-spokes.md` section 8 reserves `resources: gpu`
  admission and a `POST /v1/deposits` library endpoint with a `library:deposit` scope, deferred until a
  trainer exists; `AppHubSurface` today has only `inference` and `memory-server`. Row 61 plans LoRA
  adapters as Library items; the scanner already detects LoRA folders. Multi-host means enrolled nodes
  under one control root with warm standbys; nothing coordinates one job across machines.

## What CLLM offers the contract (merged to its main on 2026-11-21)

- `src/runs.py`: `list_runs`, `run_info` (config, checkpoints, counters read from the checkpoint header),
  `create_run`, `train(TrainOptions)`, `request_stop` (writes `logs/STOP_TRAINING`; the trainer saves after
  its current step and exits), `last_event`, `export_hf`. Importing it needs torch but not transformers.
- `src/config.py`: pydantic v2 models for the run config, the trainer config and the datasets file; every
  field has a default and a description; `describe(RunConfig)` returns `(dotted path, type, default,
  description)` rows, and `python -m src.config` prints them. This is the source for the config trio.
- `src/training/events.py`: `logs/trainer_events.jsonl`, one JSON object per line, kinds `started`,
  `step` (every metrics interval), `checkpoint` (`save` full or emergency), `eval`, `stopping` (with a
  reason), `finished`, `error` (with the traceback); a console sink prints the human log lines.
- Checkpoints: `models/<run>/<run>_step_N.pt` (full, resumable), `_step_N_weights.pt` (bf16 milestones),
  `latest_model.pt` (a hard link to the newest full one). `src/export.py` writes a standard Qwen3 Hugging
  Face folder; `scripts/export_gguf.py` converts it for llama.cpp.
- Command line: `python -m src.training.training [--refine] [--restore_step N] [--config path]
  [--model dir] [--gpus ...]`. Per-step metrics go to a Postgres table through an optional eval-DB logger
  (the trainer runs without Postgres); a Flask eval browser over that database is the current UI and is
  expected to be replaced by Plexus.
- Known gaps for installability: the package is named `src` and imported through path inserts (rename at
  fold-in, once the app name is decided), scripts default to drive-letter paths, two venvs on the training
  machine. The model is a plain Hugging Face Qwen3 layout, about 1.6B parameters; run 031 is training on
  an RTX 5090 until about February 2027.

## Working rules

- Read before you judge; cite file paths for every claim in the review. Verify a suspected bug before
  reporting it.
- Make no changes without asking. Any change later goes through the row workflow on a branch in a
  worktree, with green CI, and Troy merges.
- Never touch `D:\py\cllm-v1.5\cllm-v1.5-dev` (a training run is live there) and never run anything on
  the GPU; CPU-only checks are fine.
- Troy's email address is private; never put it in requests to outside services.
- In chat replies use lists, not markdown tables (his panel shows raw pipes). He values depth and
  research-backed reasoning; when correcting a mistaken assumption of his, be short and lead with the
  surprise.
