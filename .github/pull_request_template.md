<!-- Thanks for contributing to Eugene Plexus! -->

## Summary

<!-- One or two sentences describing what changes and why. -->

## Type of change

- [ ] Bug fix
- [ ] Feature or runtime improvement
- [ ] OpenAPI contract or schema update (`contracts/openapi/`)
- [ ] Web Console (`packages/ui`), Workbench UI (`packages/workbench/web`), or Website (`website/`)
- [ ] Installer, packaging, CI, or documentation

## Checklist

- [ ] Every commit is signed off (`git commit -s`). CI enforces DCO sign-off on pull requests — see [CONTRIBUTING.md](../CONTRIBUTING.md).
- [ ] Architecture boundaries hold (`uv run lint-imports`) and modified Python modules pass `uv run ruff check`.
- [ ] If OpenAPI contracts changed, `uv run python scripts/codegen-inputs.py` passes and generated Python/TypeScript models were refreshed with `uv run python scripts/codegen.py`.
- [ ] Relevant Python unit/integration test suites (`pytest`) and frontend checks (`typecheck` / `test`) pass.
