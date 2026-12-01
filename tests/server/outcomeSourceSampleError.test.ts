import {describeOutcomeSourceSampleError} from "../../server/outcomeSource/describeOutcomeSourceSampleError.js";

describe("describeOutcomeSourceSampleError", () => {
    it("explains a mode whose index disappeared as a stale mode list", () => {
        const error = Object.assign(new Error("ENOENT: no such file or directory, stat '/tmp/lib/index_missing.json'"), {code: "ENOENT"});
        expect(describeOutcomeSourceSampleError("missing", error)).toBe(
            'Mode "missing" is no longer available in this outcome library. Reopen the project to refresh its available modes.',
        );
    });

    it("keeps the underlying reason when the mode index exists but cannot be parsed", () => {
        const error = new SyntaxError("Expected property name or '}' in JSON at position 1");
        expect(describeOutcomeSourceSampleError("base", error)).toBe(
            "Could not draw an outcome from this outcome library: Expected property name or '}' in JSON at position 1",
        );
    });

    it("does not blame the mode when a different file is missing", () => {
        const error = Object.assign(new Error("ENOENT: no such file or directory, open '/tmp/lib/outcomes_base.jsonl'"), {code: "ENOENT"});
        expect(describeOutcomeSourceSampleError("base", error)).toBe(
            "Could not draw an outcome from this outcome library: ENOENT: no such file or directory, open '/tmp/lib/outcomes_base.jsonl'",
        );
    });
});
