import {
    isStudioOriginError,
    STUDIO_ORIGIN_ERROR_HELP,
} from "../../client/src/domain/studioOriginError.js";
import {describePathActionError} from "../../client/src/domain/pathActionError.js";

describe("Studio origin failures", () => {
    it("recognizes every origin guard message", () => {
        for (const message of [
            "Studio API requests must come from the same Studio origin.",
            "Studio API requests with Origin must identify the same Studio origin.",
            "Remote Studio API writes require an explicitly trusted Studio origin.",
            "Remote Studio API writes require a same-origin Origin header.",
        ]) {
            expect(isStudioOriginError(message)).toBe(true);
        }
        expect(isStudioOriginError("symbols must be a non-empty array")).toBe(false);
        expect(isStudioOriginError(undefined)).toBe(false);
    });

    it("turns a save/path failure into the local-address explanation", () => {
        expect(describePathActionError("Your game", "Studio API requests must come from the same Studio origin."))
            .toBe(STUDIO_ORIGIN_ERROR_HELP);
    });
});
