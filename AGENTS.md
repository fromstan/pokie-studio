# Agent notes

## Checks

```bash
npm run typecheck
npm test
npm run test:e2e
npm run build
```

Tests, the docs copy and the browser suite use the published `@fromstan/pokie-core` and
`@fromstan/pokie-cli` packages from `node_modules`. The application/server layer lives in the CLI
package; Studio keeps the web UI and a compatibility re-export. Do not reintroduce sibling paths.

## Git

Push every commit to `origin/develop` without waiting to be asked. Run the relevant checks first,
never force-push, and keep tags/releases explicit.

## Releases

Releases happen only on an explicit request, never on every push.

1. On `develop`, bump the Studio version with `npm version <patch|minor|major> --no-git-tag-version`.
2. Commit the bump.
3. Merge `develop` into `master` and run the full checks there.
4. Create the annotated `vX.Y.Z` tag on the `master` merge commit, not on `develop`.
5. Publish, then verify the registry.
6. Never commit npm tokens; check `npm whoami` before publishing.

Versions are independent per package, and `@fromstan/*` dependencies use caret ranges. Do not bump
the core or CLI dependency just because the Studio version changed.

The detailed release order and smoke test live in
[`fromstan/pokie/RELEASING.md`](https://github.com/fromstan/pokie/blob/develop/RELEASING.md).
