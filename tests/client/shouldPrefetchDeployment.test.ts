import {shouldPrefetchDeployment} from "../../client/src/domain/shouldPrefetchDeployment.js";
import type {ProjectHeaderView} from "../../client/src/domain/interpret/ProjectDashboard.js";
import type {StudioProjectCapability} from "../../client/src/api/types.js";

const buildExport: readonly StudioProjectCapability[] = ["runtime.execute", "outcomeLibrary.read"];

function header(status: ProjectHeaderView["status"], capabilities: StudioProjectCapability[] = []): ProjectHeaderView {
    if (status === "empty") return {status};
    if (status === "loading") return {status, projectRoot: "/tmp/project"};
    if (status === "error") return {status, projectRoot: "/tmp/project", message: "error"};
    return {status, projectRoot: "/tmp/project", game: {id: "game", name: "Game", version: "1.0.0"}, capabilities} as unknown as ProjectHeaderView;
}

describe("deployment prefetch gate", () => {
    it("prefetches only once a supported project has loaded", () => {
        expect(shouldPrefetchDeployment(header("empty"), buildExport)).toBe(false);
        expect(shouldPrefetchDeployment(header("loading"), buildExport)).toBe(false);
        expect(shouldPrefetchDeployment(header("error"), buildExport)).toBe(false);
        expect(shouldPrefetchDeployment(header("loaded", ["runtime.execute"]), buildExport)).toBe(true);
        expect(shouldPrefetchDeployment(header("outcome-source", ["outcomeLibrary.read"]), buildExport)).toBe(true);
    });

    it("does not prefetch deployment for a WASM artifact that cannot reach Build/Export", () => {
        expect(shouldPrefetchDeployment(header("artifact", ["wasm.runtime.play", "wasm.runtime.replay"]), buildExport)).toBe(false);
    });
});
