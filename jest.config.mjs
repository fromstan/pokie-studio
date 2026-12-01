import path from "node:path";
import {createRequire} from "node:module";

const require = createRequire(import.meta.url);
const coreRoot = path.dirname(require.resolve("@fromstan/pokie-core/package.json"));

const moduleNameMapper = {
    "^@fromstan/pokie-core/browser$": path.join(coreRoot, "dist/esm/browser.js"),
    "^@fromstan/pokie-core/wasm$": path.join(coreRoot, "dist/esm/wasm/browser.js"),
    "^@fromstan/pokie-core/client/player$": path.join(coreRoot, "dist/esm/client/player/index.js"),
    "^@fromstan/pokie-core$": path.join(coreRoot, "dist/esm/index.js"),
    "^(\\.{1,2}/.+)\\.js$": "$1",
};

const transform = {
    "^.+\\.tsx?$": ["ts-jest", {tsconfig: "tsconfig.test.json"}],
};

export default {
    testTimeout: 60000,
    projects: [
        {
            displayName: "studio-server",
            testEnvironment: "node",
            moduleFileExtensions: ["ts", "tsx", "js"],
            transform,
            moduleNameMapper,
            testMatch: ["<rootDir>/tests/server/**/*.test.ts"],
        },
        {
            displayName: "studio-client",
            testEnvironment: "jsdom",
            moduleFileExtensions: ["ts", "tsx", "js"],
            transform,
            moduleNameMapper,
            testMatch: ["<rootDir>/tests/client/**/*.test.ts"],
        },
    ],
};
