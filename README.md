# POKIE Studio

POKIE Studio is the local authoring server and web UI for POKIE.

This package owns the Studio HTTP server and the compiled React UI. It depends on the POKIE core
library (`@fromstan/pokie-core`) and is launched by the `pokie` CLI.

## Development

```bash
npm install
npm run typecheck
npm test
npm run build
```

During local package development the tests and build use the exact published
`@fromstan/pokie-core` version declared in `package.json`; no sibling checkout is required.

The browser suite starts the locally built Studio server and drives the real UI:

```bash
npm run test:e2e:install   # once, installs Chromium
npm run test:e2e
```

The build writes the server to `dist/server` and the web UI to `dist/client`.

## License

ISC — see [LICENSE](LICENSE).
