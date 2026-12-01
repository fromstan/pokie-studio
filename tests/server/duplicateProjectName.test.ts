import {duplicateProjectName} from "../../server/blueprint/duplicateProjectName.js";

describe("duplicateProjectName", () => {
    it("matches the allocated copy id when the first free suffix is two", () => {
        expect(duplicateProjectName("Starter Slot", "starter", "starter-copy")).toBe("Starter Slot copy");
        expect(duplicateProjectName("Starter Slot", "starter", "starter-copy-2")).toBe("Starter Slot copy 2");
    });

    it("keeps the name aligned when earlier copy directories make the id skip ahead", () => {
        expect(duplicateProjectName("Starter Slot", "starter", "starter-copy-4")).toBe("Starter Slot copy 4");
    });

    it("falls back to a plain copy name for an unexpected id shape", () => {
        expect(duplicateProjectName("Starter Slot", "starter", "other-id")).toBe("Starter Slot copy");
    });
});
