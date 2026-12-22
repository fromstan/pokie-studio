#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";

import {
    PokieGamePackageValidator,
    STUDIO_OPERATION,
    createPreparingRuntimePackageResolver,
} from "@fromstan/pokie-core";
import {
    StudioBlueprintService,
    StudioGameRuntimeCache,
    StudioHomeService,
    StudioServer,
    createDefaultStudioProjectRegistrationService,
    createStudioEntryModuleLoader,
} from "../../dist/server/index.js";

// Starts the locally built Studio server for the Playwright suite. Unlike launching the published
// CLI, this keeps the tested server and client assets in this checkout.
const require = createRequire(import.meta.url);
const studioRoot = path.resolve(import.meta.dirname, "../..");
const version = JSON.parse(fs.readFileSync(path.join(studioRoot, "package.json"), "utf8")).version;
const clientRoot = path.join(studioRoot, "dist", "client");
const coreRoot = path.dirname(require.resolve("@fromstan/pokie-core/package.json"));
// The built-in symbol artwork packs ship inside the CLI package, so the harness points the server at
// that installed copy instead of relying on the working directory.
const cliRoot = path.dirname(require.resolve("@fromstan/pokie-cli/package.json"));
const port = Number(process.env.POKIE_E2E_PORT ?? 4487);

const runtimeCache = new StudioGameRuntimeCache(createStudioEntryModuleLoader(coreRoot));
const gamePackageValidator = new PokieGamePackageValidator((root) => runtimeCache.resolveEntryModule(root));
const resolveRuntimePackageRoot = createPreparingRuntimePackageResolver(version, STUDIO_OPERATION, coreRoot);
const registration = createDefaultStudioProjectRegistrationService();
const homeService = new StudioHomeService(
    version,
    undefined,
    runtimeCache.load,
    undefined,
    resolveRuntimePackageRoot,
    (location) => registration.describeLocation(location),
);
const blueprintService = new StudioBlueprintService(version, clientRoot, homeService).withRuntimePackageRoot(coreRoot);

const server = new StudioServer({
    host: "127.0.0.1",
    port,
    pokieVersion: version,
    pokiePackageRoot: coreRoot,
    studioRoot: clientRoot,
    symbolPackRoot: path.join(cliRoot, "assets", "symbol-packs"),
    homeService,
    blueprintService,
    loadGame: runtimeCache.load,
    gamePackageValidator,
    resolveRuntimePackageRoot,
    disposeRuntime: () => runtimeCache.dispose(),
});

const address = await server.start();
console.log(`POKIE Studio e2e server listening on http://${address.host}:${address.port}`);

const shutdown = async () => {
    await server.stop();
    process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
