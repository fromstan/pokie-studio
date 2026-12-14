import {suggestPaytableEntry, type PaytableSuggestionRow} from "../../client/src/domain/paytableSuggestions.js";

const rows = (...entries: [string, number, number][]): PaytableSuggestionRow[] =>
    entries.map(([symbolId, matchCount, payout]) => ({symbolId, matchCount, payout}));

describe("paytable suggestions", () => {
    it("continues a symbol's own progression", () => {
        expect(suggestPaytableEntry(rows(["A", 2, 1]), "A", 5)).toEqual({matchCount: 3, payout: 2});
        expect(suggestPaytableEntry(rows(["A", 2, 1], ["A", 3, 2]), "A", 5)).toEqual({matchCount: 4, payout: 4});
    });

    it("fills a gap between existing tiers with a proportional payout", () => {
        expect(suggestPaytableEntry(rows(["A", 2, 1], ["A", 4, 4]), "A", 5)).toEqual({matchCount: 3, payout: 2});
    });

    it("starts a new symbol at the conservative end of the existing table", () => {
        expect(suggestPaytableEntry(rows(["A", 3, 4.8], ["K", 3, 3.6], ["Q", 3, 2.4]), "B", 5))
            .toEqual({matchCount: 3, payout: 2.4});
    });

    it("uses the lowest available tier when the preferred tier is absent", () => {
        expect(suggestPaytableEntry(rows(["A", 4, 9.6], ["K", 4, 7.2]), "B", 5))
            .toEqual({matchCount: 3, payout: 7.2});
    });

    it("uses the only possible tier on a two-reel game", () => {
        expect(suggestPaytableEntry([], "A", 2)).toEqual({matchCount: 2, payout: 1});
    });

    it("returns no suggestion when every tier already exists", () => {
        expect(suggestPaytableEntry(rows(["A", 2, 1], ["A", 3, 2], ["A", 4, 4], ["A", 5, 8]), "A", 5)).toBeUndefined();
    });

    it("does not backfill a lower tier below the symbol's starting tier", () => {
        expect(suggestPaytableEntry(rows(["A", 3, 1], ["A", 4, 2], ["A", 5, 4]), "A", 5)).toBeUndefined();
        expect(suggestPaytableEntry(rows(["A", 5, 20]), "A", 5)).toBeUndefined();
        expect(suggestPaytableEntry(rows(["A", 3, 1], ["A", 5, 4]), "A", 5)).toEqual({matchCount: 4, payout: 2});
    });
});
