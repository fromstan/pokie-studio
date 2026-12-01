#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";

// The Studio client bundles the library reference that ships with @fromstan/pokie-core. Copy it
// next to the Vite root before the client build so import.meta.glob sees a stable repo-local path.
const require = createRequire(import.meta.url);
const projectRoot = path.resolve(import.meta.dirname, "..");
const coreRoot = path.dirname(require.resolve("@fromstan/pokie-core/package.json"));
const source = path.join(coreRoot, "docs");
const destination = path.join(projectRoot, "docs");

if (!fs.existsSync(source)) {
    throw new Error(`Could not find the core documentation at ${source}.`);
}

fs.rmSync(destination, {recursive: true, force: true});
fs.cpSync(source, destination, {recursive: true});
console.log(`Copied ${fs.readdirSync(destination).length} documents from ${source}`);
