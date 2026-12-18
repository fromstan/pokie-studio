import {
    CLUSTER_PAYOUT_GROWTH,
    clusterGridBounds,
    clusterPaytableIssues,
    extendClusterPaytable,
    maxPaytableMatchCount,
} from "../../client/src/domain/clusterPaytable.js";

function clusterBlueprint(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        reels: 5,
        rows: 3,
        symbols: ["A", "K", "Q", "J"],
        wilds: [],
        scatters: [],
        winModel: {type: "clusters", minimumClusterSize: 5},
        paytable: {
            A: {"3": 4.8, "4": 9.6, "5": 19.2},
            K: {"3": 3.6, "4": 7.2, "5": 19.2},
            Q: {"3": 2.4, "4": 4.8, "5": 19.2},
            J: {"3": 0.6, "4": 1.2, "5": 3.6},
        },
        ...overrides,
    };
}

describe("cluster paytable helpers", () => {
    it("uses the whole grid as the match-count limit only for clusters", () => {
        expect(maxPaytableMatchCount({reels: 5, rows: 3})).toBe(5);
        expect(maxPaytableMatchCount({reels: 5, rows: 3, winModel: {type: "ways"}})).toBe(5);
        expect(maxPaytableMatchCount(clusterBlueprint())).toBe(15);
        expect(maxPaytableMatchCount(clusterBlueprint({reels: 6, rows: 5}))).toBe(30);
        expect(clusterGridBounds(clusterBlueprint())).toEqual({minimum: 5, maximum: 15});
        expect(clusterGridBounds({reels: 5, rows: 3})).toBeUndefined();
    });

    it("removes dead line tiers and extends every symbol to a full cluster ladder", () => {
        const blueprint = clusterBlueprint();
        expect(extendClusterPaytable(blueprint)).toBe(true);
        const paytable = blueprint.paytable as Record<string, Record<string, number>>;
        for (const symbol of ["A", "K", "Q", "J"]) {
            expect(Object.keys(paytable[symbol]!)).toEqual(
                Array.from({length: 11}, (_, offset) => String(offset + 5)),
            );
            expect(paytable[symbol]!["5"]).toBeGreaterThan(0);
            expect(paytable[symbol]!["6"]).toBeCloseTo(paytable[symbol]!["5"]! * CLUSTER_PAYOUT_GROWTH, 2);
            expect(paytable[symbol]!["15"]).toBeGreaterThan(paytable[symbol]!["5"]!);
        }
        expect(paytable.A!["5"]).toBe(19.2);
        expect(paytable.A!["6"]).toBe(28.8);
        expect(paytable.J!["5"]).toBe(3.6);
        expect(extendClusterPaytable(blueprint)).toBe(false);
    });

    it("keeps authored anchors, fills gaps geometrically, and leaves wild/scatter rows alone", () => {
        const scatterRows = {"2": 1, "3": 4};
        const blueprint = clusterBlueprint({
            symbols: ["A", "W", "S"],
            wilds: ["W"],
            scatters: ["S"],
            winModel: {type: "clusters", minimumClusterSize: 5},
            paytable: {
                A: {"5": 10, "10": 160},
                W: {"3": 9},
                S: scatterRows,
            },
        });
        expect(extendClusterPaytable(blueprint)).toBe(true);
        const paytable = blueprint.paytable as Record<string, Record<string, number>>;
        expect(paytable.A!["5"]).toBe(10);
        expect(paytable.A!["10"]).toBe(160);
        expect(paytable.A!["7"]).toBeCloseTo(30.31, 2);
        expect(paytable.A!["11"]).toBeCloseTo(240, 2);
        expect(paytable.A!["15"]).toBeCloseTo(1215, 2);
        expect(paytable.W).toEqual({"3": 9});
        expect(paytable.S).toBe(scatterRows);
    });

    it("fills explicit zero tiers when the author asks to extend the ladder", () => {
        const blueprint = clusterBlueprint({
            paytable: {A: {"5": 12, "6": 0}},
        });
        expect(extendClusterPaytable(blueprint)).toBe(true);
        const paytable = blueprint.paytable as Record<string, Record<string, number>>;
        expect(paytable.A!["5"]).toBe(12);
        expect(paytable.A!["6"]).toBe(18);
    });

    it("reports dead tiers and missing sizes and clears them after extension", () => {
        const blueprint = clusterBlueprint();
        const issues = clusterPaytableIssues(blueprint);
        expect(issues).toHaveLength(4);
        expect(issues[0]).toMatchObject({
            code: "blueprint-paytable-cluster-coverage",
            severity: "warning",
            path: "paytable.A",
        });
        expect(issues[0]!.message).toContain("rows 3–4 below the minimum cluster size 5");
        expect(issues[0]!.message).toContain("cluster sizes 6–15");
        extendClusterPaytable(blueprint);
        expect(clusterPaytableIssues(blueprint)).toEqual([]);
    });
});
