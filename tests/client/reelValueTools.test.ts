import {
    distributeEvenly,
    equalWholeValue,
    fillMissingWholeValues,
    randomWholeValues,
    scaleProportionally,
    shuffleSymbols,
    wholeNumber,
} from "../../client/src/domain/reelValueTools.js";

describe("reel value tools", () => {
    it("reads only positive whole numbers as usable counts or weights", () => {
        expect(wholeNumber(5)).toBe(5);
        expect(wholeNumber("3")).toBe(3);
        expect(wholeNumber(0)).toBe(0);
        expect(wholeNumber(-2)).toBe(0);
        expect(wholeNumber(2.5)).toBe(0);
        expect(wholeNumber("")).toBe(0);
        expect(wholeNumber("abc")).toBe(0);
    });

    it("distributes a target total evenly with the remainder on the first symbols", () => {
        expect(distributeEvenly(["A", "K", "Q"], 10)).toEqual({A: 4, K: 3, Q: 3});
        expect(distributeEvenly(["A", "K"], 0)).toEqual({A: 0, K: 0});
        expect(distributeEvenly([], 10)).toEqual({});
    });

    it("scales an existing mix proportionally to a new total", () => {
        expect(scaleProportionally(["A", "K", "Q"], {A: 2, K: 1, Q: 1}, 8)).toEqual({A: 4, K: 2, Q: 2});
        expect(scaleProportionally(["A", "K", "Q"], {A: 0, K: 0, Q: 0}, 9)).toEqual({A: 3, K: 3, Q: 3});
        expect(scaleProportionally(["A", "K"], {A: 5, K: 5}, 0)).toEqual({A: 0, K: 0});
    });

    it("shuffles a strip and avoids returning the identical order", () => {
        for (let attempt = 0; attempt < 20; attempt += 1) {
            const before = ["A", "K", "Q", "J"];
            const after = shuffleSymbols(before);
            expect(after).toHaveLength(before.length);
            expect([...after].sort()).toEqual([...before].sort());
            expect(after).not.toEqual(before);
        }
        expect(shuffleSymbols(["A"])).toEqual(["A"]);
    });

    it("randomizes whole values within bounds and never repeats a complete previous table", () => {
        const symbols = ["A", "K", "Q", "J"];
        for (let attempt = 0; attempt < 20; attempt += 1) {
            const previous = randomWholeValues(symbols, 5);
            expect(Object.keys(previous)).toEqual(symbols);
            for (const value of Object.values(previous)) {
                expect(Number.isInteger(value)).toBe(true);
                expect(value).toBeGreaterThanOrEqual(1);
                expect(value).toBeLessThanOrEqual(5);
            }
            const next = randomWholeValues(symbols, 5, previous);
            expect(next).not.toEqual(previous);
            for (const value of Object.values(next)) {
                expect(Number.isInteger(value)).toBe(true);
                expect(value).toBeGreaterThanOrEqual(1);
                expect(value).toBeLessThanOrEqual(5);
            }
        }
        expect(randomWholeValues([], 5)).toEqual({});
    });

    it("fills only missing or invalid whole values", () => {
        expect(fillMissingWholeValues({A: 4, K: 0}, ["A", "K", "Q"])).toEqual({A: 4, K: 1, Q: 1});
        expect(fillMissingWholeValues({A: 2.5, K: 3}, ["A", "K"], 2)).toEqual({A: 2, K: 3});
    });

    it("picks one equal whole value close to the current average", () => {
        expect(equalWholeValue(["A", "K", "Q", "J"], {A: 5, K: 5, Q: 5, J: 10})).toBe(6);
        expect(equalWholeValue(["A", "K"], {A: 2, K: 2})).toBe(2);
        expect(equalWholeValue(["A", "K"], {})).toBe(1);
        expect(equalWholeValue([], {})).toBe(1);
    });
});
