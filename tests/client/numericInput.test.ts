import {getPositiveDesignNumberError, parseNumericDraft} from "../../client/src/domain/numericInput.js";

describe("parseNumericDraft", () => {
    it("reads scientific notation as the number it means", () => {
        expect(parseNumericDraft("1e3")).toBe(1000);
        expect(parseNumericDraft("1E3")).toBe(1000);
        expect(parseNumericDraft("13e3")).toBe(13_000);
        expect(parseNumericDraft("1.5e2")).toBe(150);
    });

    it("accepts ordinary numbers and ignores pasted thousands separators", () => {
        expect(parseNumericDraft("8")).toBe(8);
        expect(parseNumericDraft(" 12.5 ")).toBe(12.5);
        expect(parseNumericDraft("1,000")).toBe(1000);
        expect(parseNumericDraft("1,000,000")).toBe(1_000_000);
        expect(parseNumericDraft("1,000e3")).toBe(1_000_000);
        expect(parseNumericDraft("-5")).toBe(-5);
    });

    it("rejects text, empty drafts, hex, non-finite values and malformed grouping", () => {
        for (const input of ["", "   ", "abc", "1e", "1,2,3x", "1,2", "12,34", "1,23", "0x10", "Infinity", "NaN", "1 000"]) {
            expect(parseNumericDraft(input)).toBeUndefined();
        }
    });
});

describe("getPositiveDesignNumberError", () => {
    it("rejects zero and negative design values", () => {
        expect(getPositiveDesignNumberError(0, "bet amount")).toMatch(/greater than 0/);
        expect(getPositiveDesignNumberError(-5, "max win cap")).toMatch(/greater than 0/);
    });

    it("accepts positive finite values", () => {
        expect(getPositiveDesignNumberError(0.01, "bet amount")).toBeUndefined();
        expect(getPositiveDesignNumberError(1000, "max win cap")).toBeUndefined();
    });
});
