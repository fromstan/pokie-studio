import {StudioBlueprintService} from "../../server/blueprint/StudioBlueprintService.js";

describe("StudioBlueprintService game-model preview", () => {
    const service = new StudioBlueprintService("2.0.3", process.cwd(), {} as never);

    it("returns a clean unavailable reason for an incomplete object draft", () => {
        const projection = service.previewGameModel({});
        expect(projection.basics).toEqual({
            status: "unavailable",
            reason: "This draft can't be projected into a game model yet. Add or repair the required Blueprint sections and try again.",
        });
        for (const section of Object.values(projection)) {
            if (section.status === "unavailable") expect(section.reason).not.toMatch(/Cannot read properties|reading 'map'|undefined is not/);
        }
    });

    it("does not leak a raw TypeError for a malformed nested section", () => {
        const projection = service.previewGameModel({symbols: null, winModel: "not-a-mode"});
        for (const section of Object.values(projection)) {
            if (section.status === "unavailable") expect(section.reason).not.toMatch(/Cannot read properties|reading 'map'|undefined is not/);
        }
    });
});
