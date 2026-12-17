import {shortPathTail} from "../../client/src/domain/shortPath.js";

describe("shortPathTail", () => {
    it("keeps the segments that distinguish similarly named projects", () => {
        expect(shortPathTail("/tmp/home/POKIE Projects/ui-audit/blueprint.json"))
            .toBe("…/ui-audit/blueprint.json");
        expect(shortPathTail("/tmp/home/POKIE Projects/ui-audit/tsPackage"))
            .toBe("…/ui-audit/tsPackage");
    });

    it("leaves short paths and Windows separators intact", () => {
        expect(shortPathTail("blueprint.json")).toBe("blueprint.json");
        expect(shortPathTail("C:\\games\\blueprint.json")).toBe("C:\\games\\blueprint.json");
        expect(shortPathTail("C:\\games\\project\\blueprint.json")).toBe("…/project/blueprint.json");
    });
});
