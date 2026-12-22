import {
    buildReelWindow,
    combinationIndexForStops,
    countReelCombinations,
    evaluateReelCombination,
    matchesReelCombinationFilter,
    readReelExplorerConfig,
    scanReelCombinations,
    stopsForCombinationIndex,
    type ReelCombinationFilter,
} from "../../client/src/domain/reelCombinationExplorer.js";

const lineBlueprint: Record<string, unknown> = {
    reels: 3,
    rows: 2,
    symbols: ["A", "K"],
    paylines: [[0, 0, 0], [1, 1, 1]],
    paytable: {A: {3: 10}, K: {3: 5}},
};

function configOf(blueprint: Record<string, unknown>) {
    return readReelExplorerConfig(blueprint);
}

const allAny: ReelCombinationFilter = {outcome: "any", minWin: 0, minSymbolCount: 1};

describe("reel combination indexing", () => {
    const strips = [["A", "K"], ["A", "K"], ["A", "K"]];

    it("counts the product of reel lengths", () => {
        expect(countReelCombinations(strips)).toBe(8n);
        expect(countReelCombinations([[], ["A"]])).toBe(0n);
    });

    it("round-trips an odometer order where the last reel changes fastest", () => {
        expect(stopsForCombinationIndex(strips, 0n)).toEqual([0, 0, 0]);
        expect(stopsForCombinationIndex(strips, 1n)).toEqual([0, 0, 1]);
        expect(stopsForCombinationIndex(strips, 2n)).toEqual([0, 1, 0]);
        expect(stopsForCombinationIndex(strips, 7n)).toEqual([1, 1, 1]);
        for (let index = 0n; index < 8n; index += 1n) {
            expect(combinationIndexForStops(strips, stopsForCombinationIndex(strips, index))).toBe(index);
        }
    });

    it("builds the visible window with wrapping", () => {
        expect(buildReelWindow([["A", "K", "Q"]], 2, [2])).toEqual([["Q", "A"]]);
        expect(buildReelWindow([["A", "K", "Q"]], 2, [7])).toEqual([["K", "Q"]]);
    });
});

describe("reel combination wins", () => {
    it("pays every winning authored line on a screen", () => {
        const strips = [["A", "K"], ["A", "K"], ["A", "K"]];
        const window = buildReelWindow(strips, 2, [0, 0, 0]);
        const evaluation = evaluateReelCombination(window, configOf(lineBlueprint));
        expect(evaluation.wins.map((win) => win.kind === "line" ? [win.lineIndex, win.symbol, win.count, win.multiplier] : null)).toEqual([
            [0, "A", 3, 10],
            [1, "K", 3, 5],
        ]);
        expect(evaluation.totalMultiplier).toBe(15);
    });

    it("does not invent a win for a mixed line", () => {
        const strips = [["A", "K"], ["A", "K"], ["A", "K"]];
        const window = buildReelWindow(strips, 2, [0, 1, 0]);
        expect(evaluateReelCombination(window, configOf(lineBlueprint)).totalMultiplier).toBe(0);
    });

    it("lets wilds substitute for the line's regular symbol", () => {
        const blueprint = {...lineBlueprint, wilds: ["W"], paytable: {A: {3: 4}}};
        const window = [["A"], ["W"], ["A"]];
        const evaluation = evaluateReelCombination(window, configOf(blueprint));
        expect(evaluation.wins).toHaveLength(1);
        expect(evaluation.wins[0]).toMatchObject({kind: "line", symbol: "A", count: 3, multiplier: 4});
    });

    it("uses the longest matching prefix and the paytable's own count", () => {
        const blueprint = {...lineBlueprint, paylines: [[0, 0, 0, 0, 0]], paytable: {A: {3: 4, 4: 9}}};
        const window = [["A"], ["A"], ["A"], ["A"], ["K"]];
        const evaluation = evaluateReelCombination(window, configOf(blueprint));
        expect(evaluation.wins[0]).toMatchObject({kind: "line", count: 4, multiplier: 9});
    });

    it("evaluates ways with wild cells and reports the ways count", () => {
        const blueprint = {
            reels: 3,
            rows: 2,
            paytable: {A: {3: 2}},
            winModel: {type: "ways"},
            wilds: ["W"],
        };
        const window = [["A", "W"], ["A", "A"], ["A", "K"]];
        const evaluation = evaluateReelCombination(window, configOf(blueprint));
        expect(evaluation.model).toBe("ways");
        expect(evaluation.wins[0]).toMatchObject({kind: "ways", symbol: "A", count: 3, ways: 4, multiplier: 8});
        expect(evaluation.wins[0]?.positions).toHaveLength(5);
    });

    it("evaluates connected clusters", () => {
        const blueprint = {
            reels: 3,
            rows: 3,
            paytable: {A: {3: 5}},
            winModel: {type: "clusters", minimumClusterSize: 3},
        };
        const window = [["A", "A", "K"], ["A", "K", "K"], ["K", "K", "K"]];
        const evaluation = evaluateReelCombination(window, configOf(blueprint));
        expect(evaluation.model).toBe("clusters");
        expect(evaluation.wins[0]).toMatchObject({kind: "cluster", symbol: "A", count: 3, multiplier: 5});
    });

    it("adds scatter wins to line wins", () => {
        const blueprint = {
            ...lineBlueprint,
            scatters: ["S"],
            paytable: {A: {3: 10}, S: {3: 6}},
        };
        const window = [["A", "S"], ["A", "S"], ["A", "S"]];
        const evaluation = evaluateReelCombination(window, configOf(blueprint));
        expect(evaluation.wins.map((win) => win.kind)).toEqual(["line", "scatter"]);
        expect(evaluation.totalMultiplier).toBe(16);
    });
});

describe("reel combination filters and scanning", () => {
    const strips = [["A", "K"], ["A", "K"], ["A", "K"]];
    const config = configOf(lineBlueprint);

    it("matches outcome, symbol count, winner and line filters", () => {
        const winningWindow = buildReelWindow(strips, 1, [0, 0, 0]);
        const winning = evaluateReelCombination(winningWindow, config);
        expect(matchesReelCombinationFilter(winningWindow, winning, allAny)).toBe(true);
        expect(matchesReelCombinationFilter(winningWindow, winning, {outcome: "win", minWin: 10, minSymbolCount: 1})).toBe(true);
        expect(matchesReelCombinationFilter(winningWindow, winning, {outcome: "win", minWin: 11, minSymbolCount: 1})).toBe(false);
        expect(matchesReelCombinationFilter(winningWindow, winning, {outcome: "any", minWin: 0, minSymbolCount: 3, symbol: "A"})).toBe(true);
        expect(matchesReelCombinationFilter(winningWindow, winning, {outcome: "any", minWin: 0, minSymbolCount: 1, winSymbol: "K"})).toBe(false);
        expect(matchesReelCombinationFilter(winningWindow, winning, {outcome: "any", minWin: 0, minSymbolCount: 1, payline: 2})).toBe(false);
        expect(matchesReelCombinationFilter(winningWindow, winning, {outcome: "win", minWin: 0, minSymbolCount: 1, maxWin: 9})).toBe(false);
        expect(matchesReelCombinationFilter(winningWindow, winning, {outcome: "win", minWin: 0, minSymbolCount: 1, maxWin: 10})).toBe(true);
        expect(matchesReelCombinationFilter(winningWindow, winning, {outcome: "win", minWin: 0, minSymbolCount: 1, winSymbol: "A", winSymbolCountMin: 3})).toBe(true);
        expect(matchesReelCombinationFilter(winningWindow, winning, {outcome: "win", minWin: 0, minSymbolCount: 1, winSymbol: "A", winSymbolCountMax: 2})).toBe(false);
        expect(matchesReelCombinationFilter(winningWindow, winning, {outcome: "win", minWin: 0, minSymbolCount: 1, winLineCountMin: 1})).toBe(true);
        expect(matchesReelCombinationFilter(winningWindow, winning, {outcome: "win", minWin: 0, minSymbolCount: 1, winLineCountMin: 2})).toBe(false);
    });

    it("scans the whole small space and finds the single winning stop", () => {
        const result = scanReelCombinations({
            strips,
            rows: 1,
            config,
            filter: {outcome: "win", minWin: 0, minSymbolCount: 1},
        });
        expect(result.full).toBe(true);
        expect(result.scanned).toBe(8);
        expect(result.matchCount).toBe(2);
        expect(result.matches.map((match) => match.stops)).toEqual([[0, 0, 0], [1, 1, 1]]);
        expect(result.matches.map((match) => match.evaluation.totalMultiplier)).toEqual([10, 5]);
    });

    it("stops after the first win for an interactive find", () => {
        const result = scanReelCombinations({
            strips,
            rows: 1,
            config,
            filter: {outcome: "win", minWin: 0, minSymbolCount: 1},
            stopAfterFirstMatch: true,
        });
        expect(result.full).toBe(false);
        expect(result.scanned).toBe(1);
        expect(result.matchCount).toBe(1);
        expect(result.matches[0]?.stops).toEqual([0, 0, 0]);
    });

    it("samples a large space evenly when the whole-space scope is chosen", () => {
        const largeStrips = [
            Array.from({length: 20}, (_, index) => index % 2 === 0 ? "A" : "K"),
            Array.from({length: 20}, (_, index) => index % 2 === 0 ? "A" : "K"),
            Array.from({length: 20}, (_, index) => index % 2 === 0 ? "A" : "K"),
        ];
        const result = scanReelCombinations({
            strips: largeStrips,
            rows: 1,
            config,
            filter: allAny,
            budget: 4,
            scope: "whole",
        });
        expect(result.sampledEvenly).toBe(true);
        expect(result.matches.map((match) => match.index)).toEqual([0n, 2000n, 4000n, 6000n]);
    });

    it("starts an evenly sampled whole-space scan from the requested combination", () => {
        const largeStrips = [
            Array.from({length: 20}, (_, index) => index % 2 === 0 ? "A" : "K"),
            Array.from({length: 20}, (_, index) => index % 2 === 0 ? "A" : "K"),
            Array.from({length: 20}, (_, index) => index % 2 === 0 ? "A" : "K"),
        ];
        const result = scanReelCombinations({
            strips: largeStrips,
            rows: 1,
            config,
            filter: allAny,
            budget: 4,
            startIndex: 1n,
            scope: "whole",
        });
        expect(result.sampledEvenly).toBe(true);
        expect(result.matches.map((match) => match.index)).toEqual([1n, 2001n, 4001n, 6001n]);
    });

    it("scans a bounded window for a large space and wraps at the end", () => {
        const largeStrips = [
            Array.from({length: 20}, (_, index) => index % 2 === 0 ? "A" : "K"),
            Array.from({length: 20}, (_, index) => index % 2 === 0 ? "A" : "K"),
            Array.from({length: 20}, (_, index) => index % 2 === 0 ? "A" : "K"),
        ];
        const result = scanReelCombinations({
            strips: largeStrips,
            rows: 1,
            config,
            filter: allAny,
            startIndex: 7998n,
            budget: 4,
        });
        expect(result.full).toBe(false);
        expect(result.scanned).toBe(4);
        expect(result.matches.map((match) => match.index)).toEqual([7998n, 7999n, 0n, 1n]);
    });
});
