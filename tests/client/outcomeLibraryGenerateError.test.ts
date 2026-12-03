import {describeOutcomeLibraryGenerationTerminalOutcome} from "../../client/src/domain/outcomeLibraryGenerateError.js";

describe("outcome table generation error copy", () => {
    it("explains a preserved mode from an earlier design instead of blaming the current configuration", () => {
        const message = describeOutcomeLibraryGenerationTerminalOutcome({
            status: "invalid",
            errors: [{
                code: "outcome-library-folder-cross-mode-provenance-mismatch",
                message: 'mode "ante" has different provenance (game id/version, configHash, or pokieVersion) than the bundle\'s other modes.',
                details: {modeName: "ante"},
            }],
        });

        expect(message).toContain('mode "ante" generated from an earlier design');
        expect(message).toContain("Choose a new output destination");
        expect(message).not.toContain("Review the game configuration");
    });

    it("keeps other validation failures pointed at the listed issues", () => {
        const message = describeOutcomeLibraryGenerationTerminalOutcome({
            status: "invalid",
            errors: [{code: "outcome-library-folder-outcomes-file-missing", message: 'mode "base": outcomes file is missing.'}],
        });

        expect(message).toBe("The generated table did not pass validation. Review the issues below, then generate again.");
    });
});
