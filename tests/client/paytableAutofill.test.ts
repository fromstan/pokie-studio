import {autofillPaytable} from "../../client/src/domain/paytableAutofill.js";
import type {PaytableSuggestionRow} from "../../client/src/domain/paytableSuggestions.js";

const rows = (...entries: [string, number, number][]): PaytableSuggestionRow[] =>
    entries.map(([symbolId, matchCount, payout]) => ({symbolId, matchCount, payout}));

describe("paytable autofill", () => {
    it("seeds a descending 3/4/5 ladder for an empty table", () => {
        const result = autofillPaytable([], ["A", "K", "Q", "J"], [], 5);
        expect(result.added).toBe(12);
        expect(result.rows).toContainEqual({symbolId: "A", matchCount: 3, payout: 4.8});
        expect(result.rows).toContainEqual({symbolId: "A", matchCount: 5, payout: 19.2});
        expect(result.rows).toContainEqual({symbolId: "K", matchCount: 3, payout: 2.4});
        expect(result.rows).toContainEqual({symbolId: "J", matchCount: 5, payout: 2.4});
    });

    it("preserves authored rows and fills the remaining symbols from them", () => {
        const result = autofillPaytable(rows(["A", 3, 1], ["A", 4, 2], ["A", 5, 4]), ["A", "B"], [], 5);
        expect(result.added).toBe(3);
        expect(result.rows).toContainEqual({symbolId: "A", matchCount: 5, payout: 4});
        expect(result.rows).toContainEqual({symbolId: "B", matchCount: 3, payout: 1});
        expect(result.rows).toContainEqual({symbolId: "B", matchCount: 5, payout: 4});
        expect(result.rows.some((row) => row.symbolId === "A" && row.matchCount === 2)).toBe(false);
    });

    it("skips wild payouts and does not duplicate a completed table", () => {
        const result = autofillPaytable(rows(["A", 3, 1], ["A", 4, 2], ["A", 5, 4]), ["A", "W"], ["W"], 5);
        expect(result.added).toBe(0);
        expect(result.skippedWilds).toEqual(["W"]);
        expect(result.rows).toEqual(rows(["A", 3, 1], ["A", 4, 2], ["A", 5, 4]));
    });

    it("starts at 2 when the game has only two reels", () => {
        const result = autofillPaytable([], ["A"], [], 2);
        expect(result.rows).toEqual([{symbolId: "A", matchCount: 2, payout: 4.8}]);
    });
});
