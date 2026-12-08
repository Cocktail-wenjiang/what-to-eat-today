# Contributing

## Workflow

1. Pick up a work item from the backlog. Do not start work that has no agreed acceptance criteria — see `docs/pm/02-项目管理手册.md` §3 (Definition of Ready).
2. Create a short-lived branch from `main`, named `<type>/<issue>-<slug>`.
3. Keep changes focused and describe user-visible behavior in the pull request. One pull request addresses one work item; keep it under 400 changed lines.
4. Run `node tools/validate_project.mjs` before opening a pull request.
5. Open a pull request against `main` and wait for the required checks.

## Planning and delivery

Scope, priority, cadence, definition of done, risk and release process live in `docs/pm/`:

- `docs/pm/02-项目管理手册.md` — how we work (roles, DoR/DoD, cadence, release)
- `docs/pm/03-路线图与里程碑.md` — what we are building this quarter
- `docs/pm/05-模板与检查单.md` — templates and the release checklist

Every release gets a `vX.Y.Z` tag and a row in the release ledger. Code in git is not a release; a deployed, verified cloud environment is.

## Secrets

- Never commit API keys, passwords, access tokens, certificates, or `.env` files.
- Configure service credentials in the relevant cloud function environment settings.
- If a credential is exposed, revoke or rotate it immediately. Removing it from a later commit does not remove it from Git history.

## Project checks

The validation script parses tracked JSON and JSONL files and checks JavaScript syntax. This repository does not currently define an npm test script: the repeatable contract suite (recommendation semantics, field boundaries, degradation chain) still lives outside this repository and is therefore invisible to CI. Moving it into `tools/` and wiring `npm test` into CI is the first milestone in `docs/pm/03-路线图与里程碑.md` (M1). Until that lands, CI validates syntax only — passing CI does not mean the behavior is correct.
