# Contributing to Eugene Plexus

Thank you for contributing to Eugene Plexus! All contracts, control-plane packages, web frontends, installers, and documentation live together in this monorepo so cross-component changes can be developed, tested, and reviewed atomically in a single pull request.

## Developer Certificate of Origin (DCO)

Eugene Plexus uses the [Developer Certificate of Origin 1.1](https://developercertificate.org/) instead of a CLA. Every commit must carry a `Signed-off-by:` trailer matching your `git config user.name` and `git config user.email`:

```bash
git commit -s -m "feat(gateway): add example routing metric"
```

If you forgot `-s` on your last commit:

```bash
git commit --amend -s --no-edit
```

CI verifies DCO sign-off on all pull request commits.

## Monorepo Workflow

1. **Workspace setup:**
   ```bash
   uv sync --locked --dev
   npm --prefix packages/ui ci
   ```
2. **Contract-first changes (`contracts/openapi/*.yaml`):**
   - We use **OpenAPI 3.1** (JSON Schema 2020-12), two-space YAML indentation, `kebab-case` path segments, `camelCase` fields (except vendor-compatible OpenAI/Anthropic/Gemini wire surfaces), and `PascalCase` schema names.
   - After editing any file under `contracts/openapi/`, regenerate all Python and TypeScript models in place:
     ```bash
     uv run python scripts/codegen.py
     ```
   - Commit the updated `_generated/` files and `contracts/openapi/run-operations.json` in the same PR as the contract edit. CI enforces `uv run python scripts/codegen.py --check`.
3. **Architecture layer boundaries:**
   - The routing `gateway` must never import `inference-driver`, `tool-driver`, `agent`, or `workbench` internals.
   - `packages/common` (`eugene_plexus_common`) must remain a leaf package with zero imports from other `eugene_plexus*` packages.
   - `packages/workbench` reaches the control plane strictly over HTTP/OIDC doors.
   - Check boundaries locally at any time with:
     ```bash
     uv run lint-imports
     ```

## Running Tests Safely

- **Clear `EUGENE_PLEXUS_*` environment variables** before running tests so local operator settings never leak into test fixtures.
- **Never bind default ports `8079–8084` in tests** — a developer's machine may already be running a live Eugene Plexus service on those ports. Always bind ephemeral ports (`127.0.0.1:0` or ports outside `8079–8090`) and store test state under pytest's `tmp_path`.

```bash
# Run a package's unit test suite
(cd packages/agent && uv run pytest -n auto -q)
(cd packages/gateway && uv run pytest -n auto -q)

# Run unified single-process daemon & CLI integration tests
uv run pytest --import-mode=importlib -v tests/integration

# Run frontend checks
npm --prefix packages/ui run typecheck && npm --prefix packages/ui run test
npm --prefix packages/workbench/web run typecheck && npm --prefix packages/workbench/web run test
npm --prefix website run check
```

## Product & Code Standards

- **Settings never lie:** `GET /v1/config` and the UI must never display a value different from the one in effect.
- **Degraded mode required:** a bad config file must never prevent a component from booting; `/healthz` reports the observed cause and `/v1/config` remains reachable so the operator can repair it from the browser.
- **Actionable errors & plain language:** error messages and UI text lead with the state or action in one direct sentence, naming the observed cause without leaking internal jargon.
- **Durations:** use `time.perf_counter()` for elapsed durations, never `time.monotonic()`.
- **File encodings:** write UTF-8 without BOM and LF (`\n`) line endings. Never stage runtime config files or secrets.

## Reporting Issues & Security

- **Security vulnerabilities:** please report privately following our security policy rather than opening a public issue.
- **Bugs & feature requests:** open an issue in [`eugene-plexus/eugene-plexus`](https://github.com/eugene-plexus/eugene-plexus/issues) with your Eugene version (`eugene version`), OS, GPU/RAM, steps tried, and redacted error output.
