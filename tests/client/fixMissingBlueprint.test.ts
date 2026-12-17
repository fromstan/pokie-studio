import {GameBlueprintValidator} from "@fromstan/pokie-core";
import {
    fixAllMissingBlueprintValues,
    fixBlueprintMissingSection,
    hasFixableMissingValues,
    isAutoFixableIssueCode,
    needsMissingFixForSection,
    type FixableBlueprintSection,
} from "../../client/src/domain/fixMissingBlueprint.js";
import {deriveGameIdFromName} from "../../client/src/domain/gameIdentity.js";

const validator = new GameBlueprintValidator();

function errorsOf(blueprint: Record<string, unknown>): string[] {
    return validator.validate(blueprint).filter((issue) => issue.severity === "error").map((issue) => issue.code);
}

function validBlueprint(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        info: {id: "lucky-test", name: "Lucky Test", version: "0.1.0"},
        reels: 5,
        rows: 3,
        symbols: ["A", "K", "Q"],
        wilds: ["A"],
        scatters: ["Q"],
        paylines: [[0, 0, 0, 0, 0], [1, 1, 1, 1, 1], [2, 2, 2, 2, 2]],
        paytable: {K: {"3": 2, "4": 10, "5": 50}},
        availableBets: [1, 2, 5],
        ...overrides,
    };
}

describe("missing blueprint value fixers", () => {
    it("fills a blank blueprint into a structurally valid saveable game", () => {
        for (let attempt = 0; attempt < 20; attempt += 1) {
            const blueprint: Record<string, unknown> = {};
            const changed = fixAllMissingBlueprintValues(blueprint);
            expect(changed).toEqual(["basics", "layout", "symbols", "paytable"]);
            expect(errorsOf(blueprint)).toEqual([]);
            expect(hasFixableMissingValues(blueprint)).toBe(false);
            for (const section of ["basics", "layout", "symbols", "reels", "paytable", "bets"] as const) {
                expect(needsMissingFixForSection(blueprint, section)).toBe(false);
            }
            expect((blueprint.info as Record<string, unknown>).name).toEqual(expect.any(String));
            expect((blueprint.symbols as string[]).length).toBeGreaterThan(0);
            expect((blueprint.paylines as number[][]).length).toBeGreaterThan(0);
            expect(Object.keys(blueprint.paytable as Record<string, unknown>).length).toBeGreaterThan(0);
        }
    });

    it("leaves an already valid blueprint untouched", () => {
        const blueprint = validBlueprint();
        const before = JSON.stringify(blueprint);
        expect(fixAllMissingBlueprintValues(blueprint)).toEqual([]);
        expect(JSON.stringify(blueprint)).toBe(before);
        expect(errorsOf(blueprint)).toEqual([]);
    });

    it("fills missing basics fields while preserving the name and optional metadata", () => {
        const blueprint = validBlueprint({
            info: {name: "Moon Drop", id: "", version: "", description: "Keep me", author: "Stan"},
        });
        expect(fixBlueprintMissingSection(blueprint, "basics")).toBe(true);
        expect(blueprint.info).toEqual({
            name: "Moon Drop",
            id: deriveGameIdFromName("Moon Drop"),
            version: "0.1.0",
            description: "Keep me",
            author: "Stan",
        });
        expect(fixBlueprintMissingSection(blueprint, "basics")).toBe(false);
        expect(errorsOf(blueprint)).toEqual([]);
    });

    it("creates a game name and id when info is missing entirely", () => {
        const blueprint = validBlueprint();
        delete blueprint.info;
        expect(needsMissingFixForSection(blueprint, "basics")).toBe(true);
        fixBlueprintMissingSection(blueprint, "basics");
        const info = blueprint.info as Record<string, string>;
        expect(info.name.trim().length).toBeGreaterThan(0);
        expect(info.id).toBe(deriveGameIdFromName(info.name));
        expect(info.version).toBe("0.1.0");
        expect(errorsOf(blueprint)).toEqual([]);
    });

    it("repairs layout dimensions, win model and required or duplicate paylines", () => {
        const missingSize = validBlueprint({reels: 0, rows: undefined, paylines: []});
        expect(fixBlueprintMissingSection(missingSize, "layout")).toBe(true);
        expect(missingSize.reels).toBe(5);
        expect(missingSize.rows).toBe(3);
        expect((missingSize.paylines as number[][]).length).toBeGreaterThan(0);
        expect(errorsOf(missingSize)).toEqual([]);

        const invalidModel = validBlueprint({winModel: {type: "diagonal"}});
        fixBlueprintMissingSection(invalidModel, "layout");
        expect(invalidModel.winModel).toEqual({type: "lines"});
        expect(errorsOf(invalidModel)).toEqual([]);

        const waysWithLines = validBlueprint({winModel: {type: "ways"}});
        expect(needsMissingFixForSection(waysWithLines, "layout")).toBe(true);
        fixBlueprintMissingSection(waysWithLines, "layout");
        expect(waysWithLines.paylines).toBeUndefined();
        expect(errorsOf(waysWithLines)).toEqual([]);

        const badClusters = validBlueprint({winModel: {type: "clusters", minimumClusterSize: 1}, paylines: undefined});
        fixBlueprintMissingSection(badClusters, "layout");
        expect(badClusters.winModel).toEqual({type: "clusters", minimumClusterSize: 5});
        expect(errorsOf(badClusters)).toEqual([]);

        const duplicateLines = validBlueprint({paylines: [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]]});
        expect(fixBlueprintMissingSection(duplicateLines, "layout")).toBe(true);
        const lines = duplicateLines.paylines as number[][];
        expect(new Set(lines.map((line) => line.join(","))).size).toBe(lines.length);
        expect(validator.validate(duplicateLines).some((issue) => issue.code === "blueprint-paylines-duplicate")).toBe(false);

        const alreadyValid = validBlueprint();
        const before = JSON.stringify(alreadyValid);
        expect(fixBlueprintMissingSection(alreadyValid, "layout")).toBe(false);
        expect(JSON.stringify(alreadyValid)).toBe(before);
    });

    it("cleans duplicate symbols, invalid roles and wild/scatter overlap", () => {
        const blueprint = validBlueprint({
            symbols: ["A", "K", "A", "", 4],
            wilds: ["A", "X", "A"],
            scatters: ["A", "K", "K"],
        });
        expect(fixBlueprintMissingSection(blueprint, "symbols")).toBe(true);
        expect(blueprint.symbols).toEqual(["A", "K"]);
        expect(blueprint.wilds).toEqual(["A"]);
        expect(blueprint.scatters).toEqual(["K"]);
        expect(fixBlueprintMissingSection(blueprint, "symbols")).toBe(false);
        expect(errorsOf(blueprint)).toEqual([]);

        const empty = validBlueprint({symbols: [], wilds: undefined, scatters: undefined});
        fixBlueprintMissingSection(empty, "symbols");
        const symbols = empty.symbols as string[];
        const wilds = empty.wilds as string[];
        const scatters = empty.scatters as string[];
        expect(symbols.length).toBeGreaterThanOrEqual(4);
        expect(wilds.length).toBeLessThanOrEqual(1);
        expect(scatters.length).toBeLessThanOrEqual(1);
        for (const symbol of [...wilds, ...scatters]) expect(symbols).toContain(symbol);
        if (wilds.length > 0 && scatters.length > 0) expect(wilds[0]).not.toBe(scatters[0]);
        expect(errorsOf(empty)).toEqual([]);
    });

    it("fills only missing paytable entries and preserves valid authored rows", () => {
        const existingA = {"3": 5, "4": 20, "5": 100};
        const existingScatter = {"1": 2, "2": 10, "15": 500};
        const blueprint = validBlueprint({
            symbols: ["A", "K", "Q", "W", "S"],
            wilds: ["W"],
            scatters: ["Q", "S"],
            paytable: {
                A: existingA,
                K: {},
                W: {"3": 9},
                Z: {"3": 1},
                S: existingScatter,
            },
        });
        expect(fixBlueprintMissingSection(blueprint, "paytable")).toBe(true);
        const paytable = blueprint.paytable as Record<string, Record<string, number>>;
        expect(paytable.A).toBe(existingA);
        expect(paytable.S).toBe(existingScatter);
        expect(paytable.W).toBeUndefined();
        expect(paytable.Z).toBeUndefined();
        expect(Object.keys(paytable.K ?? {}).length).toBeGreaterThan(0);
        expect(fixBlueprintMissingSection(blueprint, "paytable")).toBe(false);
        expect(errorsOf(blueprint)).toEqual([]);
    });

    it("regenerates only the invalid paytable entry when a regular row exceeds the reel limit", () => {
        const blueprint = validBlueprint({
            symbols: ["A", "K"],
            wilds: [],
            scatters: [],
            paytable: {
                A: {"3": 5, "4": 20, "5": 100},
                K: {"3": 2, "6": 50},
            },
        });
        expect(fixBlueprintMissingSection(blueprint, "paytable")).toBe(true);
        const paytable = blueprint.paytable as Record<string, Record<string, number>>;
        expect(Object.keys(paytable.A)).toEqual(["3", "4", "5"]);
        expect(paytable.K?.["6"]).toBeUndefined();
        expect(Object.keys(paytable.K ?? {}).length).toBeGreaterThan(0);
        expect(errorsOf(blueprint)).toEqual([]);
    });

    it("generates missing paytable entries when symbols are generated first", () => {
        const blank = validBlueprint({symbols: [], wilds: [], scatters: [], paytable: {}});
        expect(fixBlueprintMissingSection(blank, "paytable")).toBe(true);
        expect(needsMissingFixForSection(blank, "symbols")).toBe(false);
        expect(needsMissingFixForSection(blank, "paytable")).toBe(false);
        expect(errorsOf(blank)).toEqual([]);
    });

    it("fills empty or malformed available bets with a whole-number ladder", () => {
        const empty = validBlueprint({availableBets: []});
        expect(fixBlueprintMissingSection(empty, "bets")).toBe(true);
        const bets = empty.availableBets as number[];
        expect(bets.length).toBeGreaterThanOrEqual(6);
        expect(bets.length).toBeLessThanOrEqual(9);
        expect(bets).toEqual([...bets].sort((left, right) => left - right));
        expect(bets.every((bet) => Number.isInteger(bet) && bet > 0)).toBe(true);
        expect(fixBlueprintMissingSection(empty, "bets")).toBe(false);
        expect(errorsOf(empty)).toEqual([]);

        const messy = validBlueprint({availableBets: [5, 5, 0, -1, "x", 2]});
        fixBlueprintMissingSection(messy, "bets");
        expect(messy.availableBets).toEqual([2, 5]);
        expect(errorsOf(messy)).toEqual([]);

        const untouched = validBlueprint();
        const before = JSON.stringify(untouched);
        expect(fixBlueprintMissingSection(untouched, "bets")).toBe(false);
        expect(JSON.stringify(untouched)).toBe(before);
    });

    it("repairs conflicting manual reel sources, pads short strips and restores missing reachability", () => {
        const blueprint = validBlueprint({
            reels: 3,
            rows: 3,
            symbols: ["A", "K", "W"],
            wilds: ["W"],
            scatters: [],
            paylines: [[0, 0, 0], [1, 1, 1], [2, 2, 2]],
            paytable: {A: {"2": 1, "3": 2}, K: {"2": 1, "3": 2}},
            reelStrips: [["A", "K"], ["K", "K"], ["A"]],
            reelStripGeneration: [{type: "literal", strip: ["K"]}],
            symbolWeights: {K: 5, Z: -1},
        });
        expect(fixBlueprintMissingSection(blueprint, "reels")).toBe(true);
        expect(blueprint.reelStripGeneration).toBeUndefined();
        expect(blueprint.symbolWeights).toBeUndefined();
        expect(blueprint.reelStrips).toEqual([
            ["A", "K", "W"],
            ["K", "K", "A", "W"],
            ["A", "K", "W"],
        ]);
        expect(errorsOf(blueprint)).toEqual([]);
        expect(validator.validate(blueprint).some((issue) => issue.code === "blueprint-reelstrips-missing-symbol")).toBe(false);
        expect(validator.validate(blueprint).some((issue) => issue.code === "blueprint-paytable-unreachable-match")).toBe(false);
        expect(fixBlueprintMissingSection(blueprint, "reels")).toBe(false);
    });

    it("adds missing referenced symbols to every manual strip and fills missing reels", () => {
        const blueprint = validBlueprint({
            reels: 3,
            rows: 3,
            symbols: ["A", "K", "W"],
            wilds: ["W"],
            scatters: [],
            paylines: [[0, 0, 0], [1, 1, 1], [2, 2, 2]],
            paytable: {A: {"2": 1, "3": 2}, K: {"2": 1, "3": 2}},
            reelStrips: [["K", "K", "K"]],
        });
        fixBlueprintMissingSection(blueprint, "reels");
        const strips = blueprint.reelStrips as string[][];
        expect(strips).toHaveLength(3);
        for (const strip of strips) {
            expect(strip).toContain("A");
            expect(strip).toContain("K");
            expect(strip).toContain("W");
        }
        expect(errorsOf(blueprint)).toEqual([]);
    });

    it("repairs malformed generated reel specifications and keeps valid fields", () => {
        const blueprint = validBlueprint({
            reels: 3,
            rows: 3,
            symbols: ["A", "K", "W"],
            wilds: ["W"],
            scatters: [],
            paylines: [[0, 0, 0], [1, 1, 1], [2, 2, 2]],
            paytable: {A: {"2": 1, "3": 2}, K: {"2": 1, "3": 2}},
            reelStripGeneration: [
                {
                    type: "generated",
                    length: 0,
                    seed: "bad",
                    symbolCounts: {A: 0, K: 2},
                    symbolWeights: {K: 1},
                    lockedPositions: {"0": "W", "1": "Z", "99": "A", bad: "A"},
                    constraints: "bad",
                    maxAttempts: 0,
                    roundingPolicy: "weird",
                    remainderTieBreakPolicy: "nope",
                },
                {type: "literal", strip: ["K", "Z"]},
                7,
            ],
        });
        expect(fixBlueprintMissingSection(blueprint, "reels")).toBe(true);
        const entries = blueprint.reelStripGeneration as Record<string, unknown>[];
        expect(entries).toHaveLength(3);
        const generated = entries[0]!;
        expect(generated.type).toBe("generated");
        expect(generated.symbolCounts).toBeUndefined();
        expect(generated.symbolWeights).toEqual({K: 1, A: 1, W: 1});
        expect(generated.length).toBe(3);
        expect(generated.seed).toBe(1);
        expect(generated.maxAttempts).toBeUndefined();
        expect(generated.roundingPolicy).toBeUndefined();
        expect(generated.remainderTieBreakPolicy).toBeUndefined();
        expect(generated.constraints).toBeUndefined();
        expect(generated.lockedPositions).toEqual({"0": "W"});
        expect(entries[1]).toEqual({type: "literal", strip: ["K", "A", "W"]});
        expect(entries[2]).toEqual({type: "literal", strip: ["A", "K", "W"]});
        expect(errorsOf(blueprint)).toEqual([]);
        expect(fixBlueprintMissingSection(blueprint, "reels")).toBe(false);
    });

    it("repairs invalid whole-sequence reels and removes conflicting sources", () => {
        const blueprint = validBlueprint({
            reels: 3,
            rows: 3,
            symbols: ["A", "K", "W"],
            wilds: ["W"],
            scatters: [],
            paylines: [[0, 0, 0], [1, 1, 1], [2, 2, 2]],
            paytable: {A: {"2": 1, "3": 2}, K: {"2": 1, "3": 2}},
            sequenceContext: "legacy",
            reelStrips: [["A", "K", "W"]],
            reelSequences: [
                {
                    type: "weighted",
                    extra: true,
                    variants: [
                        {id: "main", weight: 1, symbols: ["A", "K", "W"]},
                        {id: "main", weight: -2, symbols: ["K", "A", "W"]},
                        {id: "", weight: 0, symbols: ["A", "K", "Z"]},
                    ],
                },
                {type: "exact", symbols: ["Z"]},
                {type: "unknown"},
            ],
        });
        expect(fixBlueprintMissingSection(blueprint, "reels")).toBe(true);
        expect(blueprint.reelStrips).toBeUndefined();
        expect(blueprint.sequenceContext).toBeUndefined();
        const sequences = blueprint.reelSequences as Record<string, unknown>[];
        expect(sequences).toHaveLength(3);
        expect(sequences[0]).toEqual({
            type: "weighted",
            variants: [
                {id: "main", weight: 1, symbols: ["A", "K", "W"]},
                {id: "variant-2", weight: 1, symbols: ["K", "A", "W"]},
            ],
        });
        expect(sequences[1]).toEqual({type: "exact", symbols: ["A", "K", "W"]});
        expect(sequences[2]).toEqual({type: "exact", symbols: ["A", "K", "W"]});
        expect(errorsOf(blueprint)).toEqual([]);
        expect(fixBlueprintMissingSection(blueprint, "reels")).toBe(false);
    });

    it("repairs shared symbol weights and restores reachability", () => {
        const blueprint = validBlueprint({
            symbols: ["A", "K", "W"],
            wilds: ["W"],
            scatters: [],
            paytable: {A: {"3": 2}, K: {"3": 1}},
            symbolWeights: {A: -1, K: 2.4, Z: 5},
        });
        expect(fixBlueprintMissingSection(blueprint, "reels")).toBe(true);
        expect(blueprint.symbolWeights).toEqual({A: 1, K: 2, W: 1});
        expect(errorsOf(blueprint)).toEqual([]);
        expect(fixBlueprintMissingSection(blueprint, "reels")).toBe(false);
    });

    it("does not claim to fix non-missing advisory issues or invalid generated constraints", () => {
        expect(isAutoFixableIssueCode("blueprint-reels-suspicious")).toBe(false);
        expect(isAutoFixableIssueCode("blueprint-rows-suspicious")).toBe(false);
        expect(isAutoFixableIssueCode("blueprint-paytable-missing-base-payout")).toBe(false);
        expect(isAutoFixableIssueCode("blueprint-reelstripgeneration-invalid-constraint-type")).toBe(false);
        expect(isAutoFixableIssueCode("blueprint-paytable-unreachable-match")).toBe(false);
        expect(isAutoFixableIssueCode("blueprint-symbol-missing-payout")).toBe(true);
        expect(isAutoFixableIssueCode("blueprint-paylines-required")).toBe(true);

        const blueprint = validBlueprint({
            reels: 3,
            rows: 3,
            symbols: ["A", "K"],
            wilds: [],
            scatters: [],
            paylines: [[0, 0, 0], [1, 1, 1], [2, 2, 2]],
            paytable: {A: {"2": 1, "3": 2}, K: {"2": 1, "3": 2}},
            reelStripGeneration: [
                {type: "generated", length: 6, seed: 1, symbolCounts: {A: 3, K: 3}, constraints: [{type: "nope"}]},
                {type: "literal", strip: ["A", "K", "A"]},
                {type: "literal", strip: ["K", "A", "K"]},
            ],
        });
        expect(validator.validate(blueprint).some((issue) => issue.code === "blueprint-reelstripgeneration-invalid-constraint-type")).toBe(true);
        expect(needsMissingFixForSection(blueprint, "reels")).toBe(false);
        expect(fixBlueprintMissingSection(blueprint, "reels")).toBe(false);
    });

    it("reports every fixable section as needing a fix before it is repaired", () => {
        const blueprint: Record<string, unknown> = {
            info: {name: "", id: "", version: ""},
            reels: 0,
            rows: 0,
            symbols: [],
            paytable: {},
            availableBets: [],
        };
        const sections: FixableBlueprintSection[] = ["basics", "layout", "symbols", "paytable", "bets"];
        for (const section of sections) expect(needsMissingFixForSection(blueprint, section)).toBe(true);
        expect(needsMissingFixForSection(blueprint, "reels")).toBe(false);
    });
});
