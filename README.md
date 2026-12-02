<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/fromstan/pokie/master/docs/assets/brand/pokie-logo-dark.png">
    <img src="https://raw.githubusercontent.com/fromstan/pokie/master/docs/assets/brand/pokie-logo.png" alt="POKIE" width="280">
  </picture>
</p>

<h1 align="center">POKIE Studio</h1>

<p align="center">
  <a href="https://www.npmjs.com/package/@fromstan/pokie-studio"><img src="https://img.shields.io/npm/v/@fromstan/pokie-studio?label=npm" alt="npm version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/npm/l/@fromstan/pokie-studio.svg" alt="license"></a>
  <a href="https://www.npmjs.com/package/@fromstan/pokie-studio"><img src="https://img.shields.io/node/v/@fromstan/pokie-studio" alt="node"></a>
</p>

POKIE Studio is the local web UI for POKIE. Its application/server layer ships in
`@fromstan/pokie-cli`; this package provides the browser UI and a compatibility server export.
Design a game, check exact math, run simulations, play rounds, inspect replays and build outputs from
the browser.

Part of POKIE: [meta](https://github.com/fromstan/pokie) ·
[core](https://github.com/fromstan/pokie-core) · [CLI](https://github.com/fromstan/pokie-cli) ·
**Studio** · [examples](https://github.com/fromstan/pokie-examples)

## What it does

- Guided game design for line, ways and cluster win models.
- Mechanics: free games, weighted bonuses, cascades, respins, collection, wild modifiers, Lock & Spin
  and jackpots.
- Exact-math previews and whole-round or paid-spin RTP targets.
- Simulations with human-readable precision and stop reasons.
- Play, round inspection and replay.
- Build/export: TypeScript package, WASM, Stake Engine, PAR workbook, outcome library and
  certification evidence.

Studio is a local development tool, not a hosted service or production RGS.

## Launch

Install Studio directly (it brings the CLI application layer and gives you the `pokie` command),
or install the all-in-one meta package:

```bash
npm install @fromstan/pokie-studio
npx pokie
```

```bash
npx pokie        # Studio Home
npx pokie .      # open the current project
npx pokie <path> # open a specific project
```

Installing `@fromstan/pokie-studio` alone provides the server and compiled UI; it does not add a
separate binary.

## Screenshot

![POKIE Studio](https://raw.githubusercontent.com/fromstan/pokie/master/docs/assets/studio-home.png)

## Documentation

- [CLI reference](https://github.com/fromstan/pokie-cli/blob/master/docs/cli.md) — Studio workflows and
  every command flag.
- [Core documentation](https://github.com/fromstan/pokie-core/tree/master/docs) — the library, exact
  math, simulation and game packages.

## Requirements

POKIE requires Node `>=22.12.0`. Studio runs against the published `@fromstan/pokie-core` package; no
sibling checkout is required.

## Development

```bash
npm install
npm run typecheck
npm test
npm run build
```

The browser suite starts the locally built Studio server and drives the real UI:

```bash
npm run test:e2e:install   # once, installs Chromium
npm run test:e2e
```

The build writes the server to `dist/server` and the web UI to `dist/client`.

## License

ISC — see [LICENSE](LICENSE).
