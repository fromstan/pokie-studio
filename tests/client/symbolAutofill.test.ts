import {autofillSymbols, STANDARD_SYMBOLS} from "../../client/src/domain/symbolAutofill.js";

describe("symbol autofill", () => {
    it("fills an empty list with the classic four symbols", () => {
        expect(autofillSymbols([])).toEqual([...STANDARD_SYMBOLS]);
    });

    it("tops up a partial list without duplicating existing ids", () => {
        expect(autofillSymbols(["A", "K"])).toEqual(["Q", "J"]);
        expect(autofillSymbols(["A", "K", "Q"])).toEqual(["J"]);
    });

    it("uses classic candidates to reach four total symbols", () => {
        expect(autofillSymbols(["X", "Y"])).toEqual(["A", "K"]);
    });

    it("does nothing when four or more symbols already exist", () => {
        expect(autofillSymbols(["A", "K", "Q", "J"])).toEqual([]);
        expect(autofillSymbols(["X", "Y", "Z", "W", "V"])).toEqual([]);
    });
});
