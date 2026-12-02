#!/usr/bin/env node
// Studio's own `pokie` front door. It points the CLI at this package's compiled
// web UI, then delegates to the CLI so terminal commands and Studio share one
// application layer.
import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

const packageRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
process.env.POKIE_STUDIO_ROOT = path.join(packageRoot, "dist", "client");

const require = createRequire(import.meta.url);
const cliRoot = path.dirname(require.resolve("@fromstan/pokie-cli/package.json"));
await import(pathToFileURL(path.join(cliRoot, "dist", "cli", "pokie.js")).href);
