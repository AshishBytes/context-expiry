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

1. Update the version in `package.json` (`npm version <patch|minor|major> --no-git-tag-version`) and move `Unreleased` entries in the changelog under the new version.
2. Commit, then tag: `git tag -a vX.Y.Z -m "vX.Y.Z"` and `git push --follow-tags`.
3. The [release workflow](.github/workflows/release.yml) runs the tests, publishes to npm with provenance and creates the GitHub release. It needs an `NPM_TOKEN` repository secret.

Please don't include private company code or secrets in bug reports or fixtures.
