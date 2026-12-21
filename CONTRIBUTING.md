# Contributing to ContextExpiry

Thanks for your interest! Bug reports, false-positive reports, rule proposals and pull requests are all welcome. By participating you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Development setup

Use Node.js 20 or newer (22 or 24 recommended; `.nvmrc` pins 24):

```bash
git clone https://github.com/nishitha1818/context-expiry.git
cd context-expiry
npm ci
npm test
npm run demo
```

| Script | What it does |
|---|---|
| `npm run build` | Compile TypeScript to `dist/` |
| `npm run typecheck` | Type-check without emitting |
| `npm test` | Build and run the full test suite |
| `npm run demo` | Run the end-to-end demo on a temporary copy of `examples/combined-demo` |
| `npm run format` / `npm run format:check` | Format with, or check against, the pinned Prettier version (CI runs the check) |

## Pull requests

1. Open an issue first for anything larger than a small fix, so we can agree on the approach.
2. Create a branch from `main` and keep each pull request focused on one change.
3. Add positive and negative tests for new or changed behaviour.
4. Add a line under `Unreleased` in [CHANGELOG.md](CHANGELOG.md) for user-facing changes.
5. Make sure `npm test`, `npm run format:check` and `node dist/src/index.js . --strict` pass. CI runs them on Node 20, 22 and 24.
6. Keep the TypeScript compiler warning-free: `tsconfig.json` enables `strict` plus unused-code and implicit-return checks.

## Design principles

- Keep the runtime dependency-free and the checks deterministic and offline.
- Treat instruction files as untrusted input: escape output with `escapeControl`, write files only through `replaceFile`, and avoid backtracking-prone regular expressions on unbounded lines.
- Rule modules receive typed configuration and structured repository files; severity is controlled centrally by the engine.
- To add a rule: add its ID and default in `src/types.ts` and `src/config.ts`, implement it in `src/rules/`, register it in `src/engine.ts`, and cover it in `tests/`.
- The expiry scanner and renewal planner in `src/expiry/core.ts` must stay side-effect-free. Only the CLI's explicit `--apply-renewal` writes an approved date change.
- Never auto-delete or silently renew instructions. Reference corrections must verify targets, expected source text and non-overlapping edits.

## Releasing (maintainers)

Releases publish to npm with [trusted publishing](https://docs.npmjs.com/trusted-publishers) (OIDC), so no npm token is stored in GitHub.

One-time setup:

1. Publish the first version manually: `npm login`, then `npm publish --access public` from a clean checkout of `main`.
2. On npmjs.com, open the package → **Settings → Trusted publishing** → add GitHub Actions with owner `nishitha1818`, repository `context-expiry`, workflow `release.yml` and environment `npm`.
3. In the GitHub repository, create the `npm` environment with yourself as a required reviewer and a deployment rule for tags matching `v*`.

Each release:

1. Update the version (`npm version <patch|minor|major> --no-git-tag-version`) and move `Unreleased` changelog entries under the new version.
2. Commit, merge to `main`, then tag and push: `git tag -a vX.Y.Z -m "vX.Y.Z"` and `git push origin vX.Y.Z`.
3. Approve the waiting deployment in the Actions tab. The [release workflow](.github/workflows/release.yml) tests, publishes with provenance and creates the GitHub release. It skips steps that are already done, so re-running it is safe.

Please don't include private company code or secrets in bug reports or fixtures.
