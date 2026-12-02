import {formatAnalysisNumber} from "../../client/src/domain/formatAnalysisNumber.js";

describe("formatAnalysisNumber", () => {
    it("formats ordinary values with the requested precision", () => {
        expect(formatAnalysisNumber(96.768, 4)).toBe("96.7680");
        expect(formatAnalysisNumber(0, 2)).toBe("0.00");
    });

    it("keeps values below the fixed-decimal resolution visible", () => {
        expect(formatAnalysisNumber(0.00001, 4)).toBe("1.0000e-5");
    });

    it("shows an em dash when an exact metric is missing or non-finite", () => {
        // Exact variance can overflow to Infinity, which the JSON transport delivers as null.
        expect(formatAnalysisNumber(null, 4)).toBe("—");
        expect(formatAnalysisNumber(undefined, 4)).toBe("—");
        expect(formatAnalysisNumber(Number.POSITIVE_INFINITY, 4)).toBe("—");
        expect(formatAnalysisNumber(Number.NaN, 4)).toBe("—");
    });
});
