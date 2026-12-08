# Contributing

## Workflow

1. Describe the issue or feature and its acceptance criteria before implementation.
2. Create a short-lived branch from `main`, named `<type>/<issue>-<slug>`.
3. Keep changes focused and describe user-visible behavior in the pull request. One pull request addresses one work item; keep it under 400 changed lines.
4. Run `npm ci`, `npm test`, `npm run validate` and `npm run build` before opening a pull request.
5. Open a pull request against `main` and wait for the required checks.

## Planning and delivery

Every release gets a `vX.Y.Z` tag and a row in the release ledger. Code in git is not a release; a deployed, verified cloud environment is.

## Secrets

- Never commit API keys, passwords, access tokens, certificates, or `.env` files.
- Configure service credentials in the relevant cloud function environment settings.
- If a credential is exposed, revoke or rotate it immediately. Removing it from a later commit does not remove it from Git history.

## Project checks

The project provides locked dependencies, structured file and JavaScript validation, an automated test suite, and a Web build. Run all of the checks above locally before submitting changes. Use `.env.example` as a template for optional model settings. See [README.md](README.md) for the local workflow.
