import {
    randomBets,
    randomBoardSize,
    randomGameBasics,
    randomPaylines,
    randomPaytableRows,
    randomRoyalSymbols,
    randomSymbolConfiguration,
    randomSymbolSpecials,
    suggestNextBet,
} from "../../client/src/domain/gameRandomizer.js";
import {deriveGameIdFromName} from "../../client/src/domain/gameIdentity.js";

const BOARD_SIZES = new Set(["5x3", "5x4", "6x3", "6x4", "4x3"]);

describe("game randomizer", () => {
    it("creates a usable identity", () => {
        const basics = randomGameBasics();
        expect(basics.name.length).toBeGreaterThan(0);
        expect(basics.id).toBe(deriveGameIdFromName(basics.name));
        expect("version" in basics).toBe(false);
        expect(randomGameBasics(basics.name).name).not.toBe(basics.name);
    });

    it("picks a realistic royal set of four to six symbols", () => {
        for (let attempt = 0; attempt < 20; attempt += 1) {
            const symbols = randomRoyalSymbols();
            expect(symbols.length).toBeGreaterThanOrEqual(4);
            expect(symbols.length).toBeLessThanOrEqual(6);
            expect(["A", "K", "Q", "J", "10", "9", "8"].slice(0, symbols.length)).toEqual(symbols);
        }
    });

    it("marks a wild and/or a different scatter, or neither, on the generated symbols", () => {
        let sawNone = false;
        let sawWild = false;
        let sawScatter = false;
        let sawBoth = false;
        for (let attempt = 0; attempt < 200; attempt += 1) {
            const symbols = randomRoyalSymbols();
            const specials = randomSymbolSpecials(symbols);
            expect(specials.wilds.length).toBeLessThanOrEqual(1);
            expect(specials.scatters.length).toBeLessThanOrEqual(1);
            for (const symbol of [...specials.wilds, ...specials.scatters]) {
                expect(symbols).toContain(symbol);
            }
            if (specials.wilds.length === 0 && specials.scatters.length === 0) sawNone = true;
            if (specials.wilds.length > 0 && specials.scatters.length > 0) {
                expect(specials.wilds[0]).not.toBe(specials.scatters[0]);
                sawBoth = true;
            }
            if (specials.wilds.length > 0) sawWild = true;
            if (specials.scatters.length > 0) sawScatter = true;
        }
        expect(sawNone).toBe(true);
        expect(sawWild).toBe(true);
        expect(sawScatter).toBe(true);
        expect(sawBoth).toBe(true);
    });

    it("never returns the exact previous symbol configuration", () => {
        for (let attempt = 0; attempt < 50; attempt += 1) {
            const previous = randomSymbolConfiguration();
            const next = randomSymbolConfiguration(previous);
            expect(JSON.stringify(next)).not.toBe(JSON.stringify(previous));
        }
    });

    it("picks a realistic board size", () => {
        for (let attempt = 0; attempt < 20; attempt += 1) {
            const size = randomBoardSize();
            expect(BOARD_SIZES.has(`${size.reels}x${size.rows}`)).toBe(true);
            const next = randomBoardSize(size);
            expect(`${next.reels}x${next.rows}`).not.toBe(`${size.reels}x${size.rows}`);
        }
    });

    it("creates unique adjacent paylines with a realistic count", () => {
        for (let attempt = 0; attempt < 20; attempt += 1) {
            const lines = randomPaylines(5, 3);
            expect(lines.length).toBeGreaterThanOrEqual(5);
            expect(lines.length).toBeLessThanOrEqual(25);
            expect(new Set(lines.map((line) => line.join(","))).size).toBe(lines.length);
            for (const line of lines) {
                expect(line).toHaveLength(5);
                for (const row of line) {
                    expect(row).toBeGreaterThanOrEqual(0);
                    expect(row).toBeLessThan(3);
                }
            }
            expect(JSON.stringify(randomPaylines(5, 3, lines))).not.toBe(JSON.stringify(lines));
        }
    });

    it("creates a sorted realistic whole-number bet ladder and never repeats it", () => {
        for (let attempt = 0; attempt < 20; attempt += 1) {
            const bets = randomBets();
            expect(bets.length).toBeGreaterThanOrEqual(6);
            expect(bets.length).toBeLessThanOrEqual(9);
            expect(bets).toEqual([...bets].sort((left, right) => left - right));
            expect(bets[0]).toBeLessThanOrEqual(5);
            expect(bets[bets.length - 1]).toBeGreaterThanOrEqual(10);
            for (const bet of bets) expect(Number.isInteger(bet)).toBe(true);
            expect(randomBets(bets)).not.toEqual(bets);
        }
    });

    it("suggests the next whole bet after the current highest one", () => {
        expect(suggestNextBet([])).toBe(1);
        expect(suggestNextBet([1])).toBe(2);
        expect(suggestNextBet([1, 2, 5])).toBe(10);
        expect(suggestNextBet([10, 25, 50])).toBe(100);
        expect(suggestNextBet([1000])).toBeUndefined();
        expect(suggestNextBet([2000])).toBeUndefined();
    });

    it("creates whole-number, monotonic payouts and skips wilds", () => {
        for (let attempt = 0; attempt < 20; attempt += 1) {
            const rows = randomPaytableRows(["A", "K", "Q", "J", "W"], ["W"], [], 5);
            expect(rows.some((row) => row.symbolId === "W")).toBe(false);
            for (const symbol of ["A", "K", "Q", "J"]) {
                const tiers = rows.filter((row) => row.symbolId === symbol);
                expect(tiers.map((row) => row.matchCount)).toEqual([3, 4, 5]);
                for (let index = 1; index < tiers.length; index += 1) {
                    expect(tiers[index]!.payout).toBeGreaterThan(tiers[index - 1]!.payout);
                }
                for (const row of tiers) {
                    expect(Number.isInteger(row.payout)).toBe(true);
                    expect(row.payout).toBeGreaterThan(0);
                }
            }
            const rerolled = randomPaytableRows(["A", "K", "Q", "J", "W"], ["W"], [], 5, rows);
            expect(JSON.stringify(rerolled)).not.toBe(JSON.stringify(rows));
        }
    });

    it("starts scatter payouts at two matches", () => {
        const rows = randomPaytableRows(["S"], [], ["S"], 5);
        expect(rows.map((row) => row.matchCount)).toEqual([2, 3, 4, 5]);
    });

    it("can start regular cluster payouts at the minimum cluster size", () => {
        const rows = randomPaytableRows(["A", "S"], [], ["S"], 15, undefined, 5);
        expect(rows.filter((row) => row.symbolId === "A").map((row) => row.matchCount))
            .toEqual([5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
        expect(rows.filter((row) => row.symbolId === "S").map((row) => row.matchCount))
            .toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
    });
});
