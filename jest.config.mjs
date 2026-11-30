import path from "node:path";
import {fileURLToPath} from "node:url";

const configDir = path.dirname(fileURLToPath(import.meta.url));
const coreRoot = path.resolve(configDir, "../pokie-core");

const moduleNameMapper = {
    "^@fromstan/pokie-core$": path.join(coreRoot, "src/index.ts"),
    "^@fromstan/pokie-core/studio$": path.join(coreRoot, "src/studio.ts"),
    "^@fromstan/pokie-core/studio-client$": path.join(coreRoot, "src/studio-client.ts"),
    "^@fromstan/pokie-core/wasm$": path.join(coreRoot, "src/wasm/browser.ts"),
    "^@fromstan/pokie-core/browser$": path.join(coreRoot, "src/browser.ts"),
    "^@fromstan/pokie-core/client/player$": path.join(coreRoot, "src/client/player/index.ts"),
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
