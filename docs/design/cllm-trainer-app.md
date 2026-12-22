# Row 76: a trainer app, and jobs for apps

**Proposed 2026-11-21. Not approved, not built.** Lane ENG. High risk (it
changes how apps stop, what an operations token may do, what takes a GPU,
and adds a write door to the Library). Size L, in five parts.

Sources: `apps-and-spokes.md` §8 (the trainer, reserved), the hand-off
`CLLM-TRAINER-HANDOFF.md` (2026-11-21), row 61 (LoRA adapters), row 23
(folder access for apps), row 39 (operations tokens), the code review of
2026-11-21 (`docs/private/code-review-2026-11-21.md`). Code read for this
design: agent `supervisor.py`, `apps.py`, `app_accounts.py`,
`app_launcher.py`, `reservations.py`, `operations.py`,
`routes/log_ingress.py`, `routes/metrics.py`; library
`prepared_uploads.py`, `run_operations.py`; ui `ConfigEditor.tsx`,
`ConfigField.tsx`; `install.sh` (the app unit).

CLLM's own code was **not** read (a training run is live in its folder).
What this says about CLLM comes from the hand-off. Check each such
statement against the code at fold-in.

## 1. What it delivers

- **A trainer in the app catalogue.** The owner clicks Install. Eugene
  builds the app's environment with the PyTorch build for this machine's
  GPU, and says which build it installed and whether it sees the GPUs.
- **Fine-tune a model from the Library** on the person's own data, and
  **train one from nothing**. The form is generated from the trainer's own
  typed settings.
- **A run is watched in the console:** its state, step, tok/s, time left,
  loss curves, saved checkpoints, and its log. Stop saves a checkpoint
  first. Resume continues from it.
- **A run that ends is never started again by itself.** A run that an
  update, a restart or a power cut interrupted continues by itself when the
  GPU is free again.
- **Training and serving do not take each other's GPU.** A run is admitted
  with numbers, as a runtime is, and holds its card while it runs.
- **The result goes into the Library** as a model that llama.cpp and vLLM
  serve. Any other training tool can deposit through the same door with a
  key.

## 2. Where this differs from the hand-off

Each is a decision of this design. Section 10 lists them as calls.

1. **The trainer is a server that runs jobs, not a job that is the app.**
   The hand-off asks what `/healthz` and the restart policy mean for a
   process that is a job. Three facts decide it:
   - Settings must be readable and changeable while no run exists. Only a
     running process can answer the config trio.
   - An app in its own OS account is not run by `SupervisedProcess` at
     all. Windows' service manager or systemd runs it
     (`app_accounts.py:479-496`, `install.sh` `Restart=on-failure`), so a
     "never restart" rule would have to be built three times.
   - `SupervisedProcess` respawns a child that exits 0, at once and
     without a limit (`supervisor.py:1329-1344`; 181 spawns in 5 s in the
     review's repro). That is right for a server. Changing that loop for
     one app is a change to the loop every component runs on.

   So the app stays a small server (no GPU, no PyTorch loaded) that the
   agent supervises exactly as it does Workbench. The training run is a
   process the app starts. No supervisor restarts it.
2. **Checkpoints do not go into the Library.** A full checkpoint is 13 GB,
   is written again every few thousand steps, and holds optimizer state
   that only the trainer reads. The Library is for models an engine can
   serve, and on Troy's install it is on the NAS: each save would send
   13 GB over the network. Checkpoints stay in the trainer's work folder
   on the training machine. **Exports** (the Hugging Face folder, the GGUF)
   go to the Library.
3. **The install is about 3 GB of download, not several hundred
   megabytes.** Measured 2026-11-21 from PyTorch's own server:
   `torch-2.9.1+cu128` for Python 3.12 is 2.86 GB on Windows and 0.90 GB
   on Linux, where the CUDA libraries come as separate wheels (not
   measured; about 2 GB more). Eugene keeps two versions of an app, and
   copies files out of uv's cache (`UV_LINK_MODE=copy`, `apps.py:851`), so
   plan for 15 to 20 GB on the drive apps are kept on.
4. **Per-step numbers go through neither `POST /v1/logs` nor `/metrics`.**
   The log ingress keeps a record's severity and text and drops the rest,
   allows 600 records a minute for a key, and writes to a text log of
   10 MB x 5 (`log_ingress.py`). `/metrics` scrapes engines only
   (`routes/metrics.py:143-165`) and Eugene keeps no history of it. The
   trainer keeps its own numbers and the agent reads them from it (§3.6).
5. **Who may start a run needs a contract change.** Every app route is
   owner only today; an operations token gets 403 on all of them
   (`dependencies.py:390-394`). §3.7.

## 3. Design

### 3.1 Jobs for apps (parts 76a and 76b)

A new, optional part of what an app may serve, beside the config trio:
`jobs: true` in its manifest, and the paths of `openapi/app-jobs.yaml` on
its own port, behind the admin token the agent already gives it at each
spawn.

- **A job** has an id, a kind (`train`, `export`), a state, progress,
  events, numbers over steps, and outputs. The app starts its process and
  reports it. It is not written for training only: an import, an
  evaluation or a quantisation is a job too.
- **The agent serves the same jobs** at `/v1/apps/{id}/jobs`, as it
  serves an app's config: it checks who is asking, then calls the app on
  loopback. Nothing reaches a job except through the agent, so admission
  and the audit record cannot be skipped. The trainer's first version has
  no UI of its own (`ui: false`); the console is its UI.
- **States:** `starting`, `running`, `stopping`, then one of `stopped` (a
  person stopped it), `interrupted` (its process ended and nobody chose
  that), `finished`, `failed`.

**What `/healthz` means.** Unchanged: the app's server answers. It says
nothing about a run. A run's health is its state and
`progress.at`, the time of its last step. The console says "No step for
14 minutes" from that. Nothing kills a run for being slow.

**The restart rule.** One rule, kept by the agent, and the same on every
kind of install:

- The agent resumes a job by itself **only when its state is
  `interrupted`**, after admission passes again, when the app is healthy.
- `finished`, `stopped` and `failed` are never resumed without a person.
  `failed` covers an error the run raised (CLLM's `error` event), a stop
  it chose itself (CLLM's `stopping` with a reason such as a loss that is
  not a number), and a process that died while the app kept running (a
  crash, an out-of-memory kill).
- A job resumed 3 times without one new step becomes `failed`: a machine
  that restarts in a loop must not restart a run in a loop.
- The app never resumes a job by itself. So a resume is always admitted,
  and always in the operations log.

This is CLLM's own rule (resume only after an outside interruption, never
after a clean finish or a crash), moved from its watchdog into the
contract.

**A graceful stop.** Three cases, one mechanism (CLLM's stop file: the run
saves a full checkpoint after its current step and exits):

- *A person stops the run:* the agent calls the app's `stopJob`. The app
  writes the stop file. The job is `stopping`, then `stopped`.
- *The app is stopped, updated or uninstalled, or the agent shuts down:*
  the app gets its stop signal. It writes the stop file, waits for the
  run, and exits. The job is `interrupted`. The console asks first when an
  app has a job that is not ended (`App.activeJobs`), and says: "Training
  run 031 will save a checkpoint and stop. It continues by itself when
  Forge starts again."
- *Power cut, hard kill:* nothing is saved. The job is `interrupted` and
  continues from the last checkpoint the run wrote by itself.

A 13 GB save takes minutes. Today an app has 5 s (the agent's own
supervisor, `supervisor.py:61`), 20 s (the launcher, `app_launcher.py:71`)
or 45 s (the service unit), depending on the install. Part 76a adds
`stopGraceSeconds` to the manifest and makes all three read it. The
trainer declares 900.

**Where the run's process lives.** It is a child of the app's server, in
the app's account. When the app runs as the agent's child (per-user
installs), an agent restart stops the app and so the run: it saves, and
continues after. When the app has its own account (service installs), the
OS runs it and an agent restart does not touch the run; the agent reads
the app's jobs when it starts and takes up its claims again.

### 3.2 Install (part 76a)

- **Catalogue entry**, as Workbench: an archive at a pinned commit of the
  app's repository, Python 3.12, `configTrio: true`, `jobs: true`,
  `resources: gpu`, `ui: false`, `signIn: false`,
  `uses: [library:deposit]`, `stopGraceSeconds: 900`,
  `torchBackend: auto`, `installBytes`.
- **`localActions: false`.** The trainer runs nothing a model chooses. It
  installs everywhere apps install. One thing to settle before the entry
  ships: a full checkpoint is a pickle file, and loading a pickle runs
  code. The trainer loads only checkpoints it wrote itself, from its work
  folder. A model from the Library is loaded from safetensors only, never
  with `trust_remote_code`.
- **The PyTorch build.** `torchBackend: auto` makes the install pass
  `--torch-backend` to `uv pip install`. uv reads the driver and takes
  PyTorch's own index for it: CUDA, ROCm, Intel, or the CPU build when it
  finds no GPU it supports. Both installers already require uv 0.12.18,
  which has the option. An expert picks a build in the app's settings
  (`AppSettings.torchBackend`: `cu126`, `cpu`, ...).
- **Say what was installed.** The install's `verifying` step, which
  imports the entry today, also runs the app's interpreter once to read
  the PyTorch build, whether it can compute on a GPU, and the cards it
  sees. That is `App.accelerator`. The probe makes no context on a card
  and takes no GPU memory, so it is safe while another run or an engine
  holds the card. A known trap it catches: `auto` picks the CUDA 12.8
  build for a card that build no longer supports (compute capability
  under 7.5); the page then names the card and offers the CUDA 12.6 build.
  A CPU build on a machine with a GPU says why, never only "CPU".
- **Disk first.** `installBytes` is checked against free space before any
  download, with both numbers. The `installing` phase reports uv's own
  progress lines, since this install takes minutes.
- **The app's own account** needs to read the datasets and write the work
  folder. Datasets: row 23's folder access, `read`. The work folder: a new
  mode `manage` (create, replace and delete inside the folder), given only
  to a folder that is empty or that the same app's `manage` grant made.
  `write` today has no delete right on Windows, and a trainer must remove
  old checkpoints.

### 3.3 Where things live

| What | Where | Why |
|---|---|---|
| Run records, settings, events, per-step numbers | `EUGENE_PLEXUS_APP_DATA_DIR` (SQLite and JSON lines) | Small. Kept across versions, backed up with the app (`updateBackup`) |
| Checkpoints, logs of a run, the export before it is deposited | The **work folder**: `<data dir>/runs` by default; the owner moves it in the trainer's settings to any folder (a `manage` grant) | 13 GB each. The default works with no setup; the page shows free space and what each run holds. An expert puts it on a fast, large drive |
| Datasets | Where they are (`D:\datasets`). Named in the trainer's settings; `read` grants | Hundreds of GB. Eugene does not copy or move them. Not Library items in this row |
| The model a fine-tune starts from | The Library. The agent resolves it to a path on this machine as it does for a runtime (the node's copy or mount) and gives the app `read` on it for the run | The Library is the home of model files; a node holds a copy |
| The exported model (HF folder, GGUF), an adapter | **The Library**, `Trained/<name>/`, through the deposit door | It is a model an engine serves |

**Retention.** The trainer's settings: keep the newest N full checkpoints
(default 3) and every milestone. The run page shows what will be removed
before a save removes it. Nothing outside the work folder is ever removed.

**Disk before a run.** `preflightJob` answers `diskBytes` (what the run
will write at most, from the checkpoint size and the retention). The agent
adds the free space. A start that cannot hold two more checkpoints is
refused with the numbers.

### 3.4 Library deposits (part 76c)

`POST /v1/deposits`, as `apps-and-spokes.md` §8 reserved, with what the
Library learned since (the chunked upload of LS10) and what the review
found in it:

- **Create, write, commit.** The sender declares each file's size and
  SHA-256, writes bytes at an offset (32 MiB a request, resumable), and
  commits. The Library checks every file, renames the folder into
  `Trained/<name>/`, writes `deposit.json` (where it came from), and scans
  that folder.
- **No lease.** The node-to-Library upload of LS10 sits under a 120 s
  lease with no renewal, and both ends hash the whole file inside it
  (review, library finding 3). A deposit has no lease, and commit answers
  202 while the hash runs in a worker.
- **Paths are checked at every step** (relative, no `..`, inside the
  deposit's own folder after links are resolved): the review found that a
  file list read from disk could steer a delete outside the Library folder
  (library finding 1). The deposit code and that fix share one check.
- **Who:** a client key with the new `deposit` limit, or the owner. The
  Library accepts a client key on these paths only. An app that `uses`
  `library:deposit` gets the limit on its key and the door's address.
  Unsloth, axolotl or a script get the same door with a key from the
  console.
- **It never overwrites** a model unless `replace` names one the same key
  deposited. It never publishes anything.
- **`source.baseModel`** is recorded for every deposit. Row 61 reads it:
  an adapter is listed under its base when row 61 is built. Until then a
  deposited adapter folder is on disk and the scan skips it with its
  reason, as it does today. The trainer's first version makes whole
  models; `kind: adapter` is in the contract so that LoRA training needs
  no second contract change.

### 3.5 Configuration

Two schemas, both rendered by the console's `ConfigEditor`:

- **The app's settings** (the config trio): the work folder, the dataset
  folders, retention, how often numbers are kept, the default card.
- **A job kind's settings** (`GET /v1/jobs/kinds`): one `ConfigSchema`
  per kind. `train` is CLLM's run config. The values are kept with the job
  and never change after its start, so the run page shows them read-only
  and they are true for the whole run.

CLLM's `describe(RunConfig)` gives rows of (dotted path, type, default,
description). The app maps each row to a `ConfigField`:

| CLLM row | `ConfigField` |
|---|---|
| dotted path `optimizer.learning_rate` | `key`, unchanged |
| first part of the path | `category`; its label in `ConfigSchema.categories` ("Optimizer") |
| last part of the path | `label`, in words ("Learning rate"), unless the model's field has a title |
| description | `description` |
| `bool`, `int`, `float`, `str` | `boolean`, `integer`, `number`, `string` |
| `Literal[...]`, an `Enum` | `enum` with `enumValues` |
| `Path` | `file_path` |
| `list[str]`, `list[Path]` | `string_list`, `path_list` |
| a secret string | `secret` |
| a number of seconds | `duration` |
| default | `default` |
| `X | None` with default `None` | the type of `X`, no `default`, and `unsetMeans` saying what unset does |
| `ge`, `le` | `minimum`, `maximum` |
| a field most people leave alone | `advanced: true` (new) |
| a list of numbers, a list of objects | not expressible today; see below |

- **`advanced`** is new on `ConfigField`. The console folds settings today
  from a list of field names per component, written in the UI
  (`configPresentation.ts`). An app the UI has never heard of gets no
  fold, and a run config has a few hundred fields. With `advanced`, the
  component says which settings are for experts. A fold opens by itself
  when a setting in it is not at its default.
- **The first form is short.** The `train` kind marks as not advanced only
  what a fine-tune needs: the model to start from, the data, how long, the
  learning rate, the batch size. Everything else is under "More settings",
  with its default shown.
- **Lists of numbers and lists of objects** (the datasets file, layer
  lists) have no value type, and the editor shows a value it does not know
  as an empty text box that overwrites it (review, ui finding 9). This row
  does not add a general list type. The trainer keeps its datasets file as
  a file: the settings name its path and show what was read from it and
  any error in it. A general `object_list` type is its own row; call
  R76-LIST.
- **The editor with several hundred fields** re-renders every field on
  every keystroke today (ui finding 8). Part 76d memoises the field
  component and tests the editor with 400 fields.

### 3.6 Events, numbers and the console (parts 76b and 76d)

Three paths, each for what it already does:

| What | How it reaches the console |
|---|---|
| What the run prints | The app's output, as every app's: the agent's log (source `app: <id>`), the Logs page. Unchanged |
| Events: started, saved, evaluated, stopping, ended, with a traceback in `detail` | The app keeps them (CLLM's `trainer_events.jsonl`). `GET .../jobs/{job}/events?after=<seq>`. Each event is also one log line, so the log tells the story |
| Numbers at each step: loss, learning rate, tok/s | The app keeps every step in SQLite in its data folder (this replaces CLLM's Postgres logger and Flask browser). `GET .../jobs/{job}/metrics` answers at most 2,000 points a series, so a chart of a million steps is one small answer |

- **Pull, not push.** The console polls the agent, and the agent asks the
  app with the admin token. The app holds no credential for the agent
  beyond its key for the log ingress, and gets none.
- **`/metrics`.** The agent adds gauges for each job that is not ended,
  read from the same poll: `eugene_app_job_step`,
  `eugene_app_job_progress_ratio`, `eugene_app_job_tokens_per_second`,
  with `app`, `job` and `kind` labels (row 12's names; no person's name).
  A Grafana that scrapes Eugene sees a run without a second target.
- **The run page** (console, under the app): the state in one line
  ("Running: step 412,300 of 1,200,000, 34%, 9,800 tok/s, about 71 days
  left"); the loss and learning-rate charts over steps; the last
  checkpoint and when; the card's memory, from the Hardware history the
  agent already keeps; the log tail (`LogsView`); the settings, read-only;
  Stop, Resume, Export to the Library. `HourChart` draws over time
  buckets; the step chart is a new small component beside it.
- **The app page** gains a Jobs list and "New run", whose form is the
  kind's schema in `ConfigEditor`, with the preflight's answer under it
  ("Fits: RTX 5090, 31.5 GiB free. Needs 26 GiB of disk; 412 GiB free").

### 3.7 Authority

| Action | Who, today's terms |
|---|---|
| Install, update, uninstall the trainer; its settings; its folder grants; the PyTorch build | The owner's session. Unchanged: every app route is owner only |
| List jobs, read events and numbers, start, stop, resume | The owner's session, **or an operations token with `operate-models`** for that machine |
| Deposit into the Library | The app's own key (`deposit` limit). Revoking the key ends it |
| Delete a deposited model | As any model: the owner, or `operate-models` (row 39, R39-DELETE) |

- **Why `operate-models`:** it is the power that starts and stops
  runtimes, and a run takes the same cards. A person the owner trusts to
  run models is trusted to run a training job on them. No change to the
  control root is needed, so no root deploy comes first. A power of its
  own is call R76-POWER.
- **What an operations token may not do** follows row 39's rule (it may
  not reach past running a model): it may not set a path setting of a job
  to a place outside the folders the owner gave the app. The agent checks
  every `file_path` and `path_list` setting **by its type in the kind's
  schema**. The review found that the same rule for runtimes goes by the
  ending of a flag's name, and misses MLX's `draftModel` (agent finding;
  `operations.py:206`). This check does not repeat that.
- **The record:** start, stop, resume and each automatic resume go into
  the operations log with who asked.

### 3.8 The first workflows

1. **Fine-tune (the common case).** New run: pick a model from the
   Library (a safetensors Qwen3 folder: CLLM's own export, or one
   downloaded from Hugging Face), pick the data, accept the defaults.
   Start. When it ends, or at any checkpoint: Export to the Library. The
   export is a job of kind `export` (CPU, minutes): it writes the
   Hugging Face folder, optionally the GGUF, and deposits them with
   `source.baseModel` set. The model appears in the Library, and "Run" is
   the same click as for any model.
2. **Train from nothing (the research case).** The same form with no model
   to start from, and the architecture settings open. Run 031 is this.
3. **LoRA** is not in this row. The contract is ready for it (§3.4).

**Fold-in of CLLM** (part 76e, its own repository): the package is named
`src` today; it takes the app's name. Drive-letter defaults go; paths come
from the app's settings. `runs.py` becomes the job surface. Run 031 keeps
training in its own folder until it ends: nothing in this row touches it.
A run folder made before the fold-in is adopted by naming it in the
trainer's settings; that is a later, small change, after run 031.

### 3.9 GPU admission (part 76b)

- **At a start or a resume:** the app's preflight says what the job needs.
  The default for training is **exclusive**: the whole card. PyTorch takes
  memory as it goes, so a measured number at the start is not the number
  an hour later. An expert sets a memory limit in the run's settings; the
  trainer then enforces it as a per-process limit, so the number admission
  used is the number in effect.
- **The check:** an exclusive job needs its cards free of runtimes and of
  other claims. Any other job needs its bytes free, counted as a runtime's
  launch is (live free memory less what is promised). A refusal has the
  numbers and names each runtime or job in the way. Nothing is stopped to
  make room; evicting an idle runtime for a run is not built.
  `force=true` starts anyway, as for a runtime.
- **While it runs, the claim stands.** Today's ledger holds a promise only
  while a runtime loads, and drops it when the runtime is ready
  (`reservations.py`). A training job would lose its claim after its first
  step, and a model admitted an hour later would end the run with an
  out-of-memory error. So the ledger gains **standing claims**, held until
  the agent reads the job as ended. A runtime's admission counts them: on
  a card an exclusive job holds, it is refused ("Training run 031 holds
  this card. Stop the run, or use another card"). The gateway then fails
  over as it does for any backend that cannot start.
- **Claims are in memory**, as promises are. When the agent starts, it
  reads each job app's jobs and rebuilds its claims before it admits any
  runtime. A job the agent cannot read (the app does not answer) keeps its
  claim until the app answers or is stopped.
- **Which cards:** the agent names them (`devices`, by kind, index and the
  card's own id from row 43). The app starts the run with only those cards
  visible to it.

### 3.10 Several machines, later

Out of scope. Nothing here is in its way:

- A job's address is (node, app, job). One piece of work on several
  machines is several jobs with one `group` (reserved in `Job`).
- Every job path is on the agent and rides `node:<name>`, so a later
  coordinator starts a job on each machine with the paths of this row.
- Claims are per machine and per card. A deposit is by content hash, from
  any machine.
- The Library's run operations (a journal on the root, claimed by an
  assigned node) are the model for a coordinator. They are not used here:
  they run code inside the agent, and a trainer is an app.

## 4. Contract

On the branch `r76-trainer-app`, linted with the CI's Redocly version:

- **New `openapi/app-jobs.yaml`:** what an app with `jobs: true` serves
  (`/v1/jobs`, `/kinds`, `/preflight`, `/{job}`, `/stop`, `/resume`,
  `/events`, `/metrics`) and the `Job*` schemas.
- **`agent.yaml`:** `AppManifest.jobs`, `resources`, `stopGraceSeconds`,
  `torchBackend`, `installBytes`; `AppHubSurface` gains
  `library:deposit`; `App.jobs`, `accelerator`, `activeJobs`;
  `AppSettings.torchBackend`; the `/v1/apps/{id}/jobs` paths with
  `AppJob`, `AppJobClaim`, `AppJobPreflight`; folder access `manage` and
  the refusal `not_empty`.
- **`library.yaml`:** `/v1/deposits`, `/{id}`, `/{id}/files`,
  `/{id}/commit`; `Deposit*` schemas.
- **`components/client-keys.yaml`:** `ClientKeyLimits.deposit`.
- **`components/common.yaml`:** `ConfigField.advanced`.

Radius, to be measured by regenerating every consumer: agent, ui and the
trainer (all of it); library (deposits); control and gateway
(`ClientKeyLimits`); every consumer of `common.yaml` gains one optional
field, and re-pins only when it uses it. `app-jobs.yaml` joins the CI
lint list. The agent's operations table gains the job paths.

## 5. Parts, in build order

| Part | What | Repositories | Risk |
|---|---|---|---|
| 76a | Manifest fields. One stop grace for all three ways an app runs. The PyTorch install, `App.accelerator`, the disk check. `manage` folder access | specs, agent, ui (app page) | High (installer, privileges) |
| 76b | The job paths on the agent. Admission, standing claims and their rebuild. Automatic resume. The operations table and the path check. Job gauges in `/metrics` | specs, agent | High (auth, admission) |
| 76c | Library deposits and the `deposit` key limit | specs, library, control and gateway (regenerate), ui (key page, "Trained" on a model) | High (a write door) |
| 76d | Console: Jobs list, New run, the run page, the step chart, `advanced` folding, the editor with 400 fields | ui | Low |
| 76e | The trainer app: CLLM folded in, the job surface, the settings mapping, SQLite numbers, export and deposit; the catalogue entry | new repository, agent (catalogue) | Cross |

76a, 76b and 76c do not depend on each other and can be built in three
lanes. 76d needs 76b's contract. 76e needs all of them, and is built
against a **fixture job app** first (below), so the registry is proven
before the real trainer shapes it. That is how `apps-and-spokes.md`
built apps.

## 6. Tests that fail before

- agent `test_supervisor.py::test_stop_waits_the_manifests_grace`,
  `test_app_launcher.py::test_the_launcher_waits_the_manifests_grace`, and
  `r76-install-sh-checks.sh` (the unit's stop limit is the grace plus 25).
- agent `test_apps.py::test_torch_backend_is_passed_to_uv`,
  `test_the_owners_backend_wins_over_auto`,
  `test_an_install_without_room_is_refused_with_both_numbers`,
  `test_accelerator_names_why_the_gpu_is_not_usable`.
- agent `test_folder_access.py::test_manage_is_refused_on_a_folder_with_files`.
- agent `test_app_jobs.py::test_a_finished_job_is_never_resumed`,
  `test_a_failed_job_is_never_resumed`,
  `test_an_interrupted_job_is_resumed_once_admission_passes`,
  `test_three_resumes_without_a_step_fail_the_job`,
  `test_a_start_from_the_app_page_cannot_skip_admission`.
- agent `test_reservations.py::test_a_standing_claim_outlives_ready`,
  `test_admission.py::test_a_runtime_is_refused_on_a_card_a_job_holds`,
  `test_app_jobs.py::test_claims_are_rebuilt_before_any_runtime_is_admitted`.
- agent `test_operations.py::test_operate_models_starts_and_stops_a_job`,
  `test_an_operations_token_cannot_point_a_job_outside_its_folders`,
  `test_app_install_stays_owner_only`.
- library `test_deposits.py::test_a_path_that_leaves_the_folder_is_refused`
  (at create, write and commit),
  `test_commit_refuses_a_file_that_differs`,
  `test_a_name_in_use_is_not_overwritten`,
  `test_a_key_without_the_limit_is_refused`,
  `test_a_revoked_key_is_refused`,
  `test_a_13_gb_commit_does_not_block_the_loop` (a sparse file).
- ui `ConfigEditor.test.tsx::advanced fields fold and open when not default`,
  `renders 400 fields and types without re-rendering all of them`;
  `JobPage.test.tsx`.
- trainer `test_config_schema.py::test_every_run_setting_maps_to_a_field`
  (fails when CLLM adds a type the mapping does not know),
  `test_jobs.py::test_a_stop_signal_ends_interrupted_and_a_stop_call_ends_stopped`.

## 7. Acceptance (CI, Linux and Windows, no GPU, about 6 minutes)

`scripts/row76-app-jobs-acceptance.py`, with a **fixture job app** in the
script (standard library only, as `apps-and-spokes.md`'s fixture): a
server with the job surface whose job counts steps, writes a "checkpoint"
file, and honours a stop file.

1. Install it. The page shows it with Jobs and no job.
2. Start a job with an operations token (`operate-models`). It runs;
   events and numbers arrive; `/metrics` has its gauges.
3. Stop the job: it saves and ends `stopped`. It is not resumed after the
   app restarts.
4. Start another. Kill the app's process tree: the job is `interrupted`,
   and resumes by itself, from its checkpoint, with one resume counted.
5. Let it finish: `finished`. Restart the app and the agent: it does not
   start again.
6. A job that exits with an error: `failed`, with its last line as the
   reason. Not resumed.
7. Stop the app with a job running and a 30 s save: the app is given the
   manifest's grace and the save completes (it would be killed at 5 s
   today).
8. With a fake card: an exclusive job holds it; a runtime start on that
   card is refused naming the job; after the job ends it is admitted.
   Restart the agent mid-job: the claim is there before any admission.
9. Deposit a small safetensors folder with the app's key: it is a Library
   model in `Trained/`. A path with `..` is refused. A second deposit of
   the same name is refused. The key without the limit gets 403.

**On a real GPU:** the orchestrator runs the real trainer on this
machine's RTX 5090 once, for a short fine-tune of a small model, **after
run 031 has ended** or with Troy's word that it may pause. Not before.

## 8. Do not change

- `SupervisedProcess._run` and `_spawn_once` (the respawn loop). Only the
  stop grace is read from the plan.
- The app's credentials: it gets no service token and no agent credential.
- `POST /v1/logs`: its limits and what it keeps.
- The Library's rule for every folder but `Trained/`: it never writes
  there.
- `D:\py\cllm-v1.5\cllm-v1.5-dev` while run 031 is live.

## 9. Size and risks

L: about 2 days each for 76a to 76d, and 4 to 5 for 76e. Risks:

- **A run that is lost.** A run is months of GPU time. The claim, the
  grace and the restart rule exist for that; the acceptance kills the app
  and the agent to prove each.
- **A run that loops.** A crash at the same step, resumed for ever, burns
  power and writes checkpoints. `failed` is never resumed, and three
  resumes without a step end a job.
- **A new write door into the Library.** One folder, the Library's own;
  paths checked three times; nothing overwritten; a limit a key must
  hold; the second-model review reads it.
- **The owner's own account.** On a per-user install the app runs as the
  agent's account, and so does the trainer. That is today's rule for an
  app with `localActions: false`; the pickle note in §3.2 is why it must
  stay true of the trainer.
- **uv's `auto` is not always right** (the capability trap in §3.2). The
  probe after install is what the page reports, never the option passed.
- **The Windows service account and CUDA.** A service runs in session 0.
  CUDA compute works there in general; it is not yet proven for Eugene's
  virtual service accounts. 76a's first step is to prove it on this PC
  with the CPU build and a `torch.cuda.is_available()` probe (no memory is
  taken). If it fails, the trainer installs only where it runs in the
  agent's account until that is solved.

## 10. Calls

Defaults are what this document describes. Each is in
`docs/private/calls.md`.

- **R76-SHAPE:** the trainer is a server that runs jobs (default), or a
  job process the agent's supervisor runs with a new restart policy.
- **R76-CKPT:** checkpoints stay in the work folder and only exports go
  to the Library (default), or checkpoints are deposited too.
- **R76-POWER:** `operate-models` starts and stops runs (default), or a
  new power for training.
- **R76-NAME:** the app's name. Recommended: **Forge** (the workshop
  where the model is made; `eugene-plexus/forge`, `eugene_plexus_forge`).
  The org already has a retired `trainer` repository.
- **R76-EXCL:** a run takes its card whole unless the expert sets a limit
  (default), or it shares by default.
- **R76-LIST:** a general list-of-objects config type is a later row
  (default), or part of this one.
- **R76-DOOR:** the deposit door takes client keys, so any tool can use
  it (default, as §8 of `apps-and-spokes.md`), or only the agent deposits
  for its apps.
