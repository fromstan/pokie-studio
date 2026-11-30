# POKIE Studio

POKIE Studio is the local authoring server and web UI for POKIE.

This package owns the Studio HTTP server and the compiled React UI. It depends on the POKIE core
library (`@fromstan/pokie-core`) and is launched by the `pokie` CLI.

## Development

During the migration, link the sibling core checkout once:

```bash
npm install ../pokie-core
npm run typecheck
npm test
npm run build
```

After `@fromstan/pokie-core@2.0.0` is published, a plain `npm install` works.

The build writes the server to `dist/server` and the web UI to `dist/client`.

## License

ISC — see [LICENSE](LICENSE).
