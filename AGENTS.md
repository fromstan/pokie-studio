# Agent notes

## Checks

```bash
npm run typecheck
npm test
npm run test:e2e
npm run build
```

Tests, the docs copy and the browser suite use the published `@fromstan/pokie-core` package from
`node_modules`. Do not reintroduce sibling `../pokie-core` paths.

## Releases

Releases happen only on an explicit request, never on every push.

1. Wait until the matching `@fromstan/pokie-core` version is published.
2. On `develop`, bump the Studio version with `npm version <patch|minor|major> --no-git-tag-version` and
   bump the exact core dependency to match.
3. Commit the bump.
4. Merge `develop` into `master` and run the full checks there.
5. Create the annotated `vX.Y.Z` tag on the `master` merge commit, not on `develop`.
6. Publish after core, then verify the registry.
7. Never commit npm tokens; check `npm whoami` before publishing.

The detailed release order and smoke test live in
[`fromstan/pokie/RELEASING.md`](https://github.com/fromstan/pokie/blob/develop/RELEASING.md).
