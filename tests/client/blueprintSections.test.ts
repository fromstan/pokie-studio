import {
    BLUEPRINT_SECTIONS,
    classifyIssuesBySection,
    describeSectionStatus,
    mergeValidationIssues,
    withSectionIssues,
} from "../../client/src/domain/interpret/BlueprintSections.js";

describe("guided design sections", () => {
    it("exposes mechanics as its own section instead of folding features into bets", () => {
        expect(BLUEPRINT_SECTIONS.map((section) => section.id)).toEqual([
            "review",
            "basics",
            "layout",
            "symbols",
            "reels",
            "paytable",
            "bets",
            "mechanics",
            "preview",
        ]);
        expect(BLUEPRINT_SECTIONS[0]?.label).toBe("Overview");
    });

    it("gives the read-only review and preview steps the whole design's status", () => {
        expect(describeSectionStatus("review", {
            status: "invalid",
            errors: [
                {code: "blueprint-info-name", severity: "error", message: "name"},
                {code: "blueprint-bets-min", severity: "error", message: "bet"},
            ],
            warnings: [{code: "blueprint-mechanics-freegames-invalid", severity: "warning", message: "free games"}],
        })).toEqual({tone: "error", errorCount: 2, warningCount: 1});
        expect(describeSectionStatus("review", {
            status: "ok",
            warnings: [{code: "blueprint-winmodel-paylines-ignored", severity: "warning", message: "paylines"}],
        })).toEqual({tone: "warning", errorCount: 0, warningCount: 1});
        expect(describeSectionStatus("review", {status: "loading"})).toEqual({tone: "neutral", errorCount: 0, warningCount: 0});
        expect(describeSectionStatus("preview", {
            status: "invalid",
            errors: [{code: "blueprint-info-name", severity: "error", message: "name"}],
            warnings: [],
        })).toEqual({tone: "error", errorCount: 1, warningCount: 0});
    });

    it("merges immediate required-field prompts without duplicating the settled server issue", () => {
        const server = [
            {code: "blueprint-symbols-invalid", severity: "error" as const, message: '"symbols" must be a non-empty array of non-empty strings.'},
            {code: "blueprint-paytable-empty", severity: "warning" as const, message: 'The authored empty "paytable" pays zero for every symbol.'},
        ];
        const local = [
            ...server,
            {code: "blueprint-info-invalid-name", severity: "error" as const, path: "info.name", message: '"info.name" must be a non-empty string.'},
        ];
        expect(mergeValidationIssues(server, local)).toEqual([
            ...server,
            {code: "blueprint-info-invalid-name", severity: "error", path: "info.name", message: '"info.name" must be a non-empty string.'},
        ]);
        expect(withSectionIssues(
            {tone: "success", errorCount: 0, warningCount: 0},
            [local[2]],
        )).toEqual({tone: "error", errorCount: 1, warningCount: 0});
        expect(withSectionIssues(
            {tone: "error", errorCount: 1, warningCount: 0},
            [{code: "paytable-empty", severity: "warning", message: "empty"}],
        )).toEqual({tone: "error", errorCount: 1, warningCount: 1});
    });

    it("routes feature and win-model validation to the section that owns the field", () => {
        const {bySection, unclassified} = classifyIssuesBySection([
            {code: "blueprint-mechanics-freegames-invalid", severity: "error", message: "free games"},
            {code: "weighted-bonus-composition", severity: "error", message: "bonus"},
            {code: "blueprint-winmodel-paylines-ignored", severity: "warning", message: "paylines ignored"},
            {code: "blueprint-betmodes-buyfeature-requires-freegames", severity: "error", message: "buy feature"},
            {code: "blueprint-not-object", severity: "error", message: "not an object"},
        ]);

        expect(bySection.mechanics.map((issue) => issue.code)).toEqual([
            "blueprint-mechanics-freegames-invalid",
            "weighted-bonus-composition",
        ]);
        expect(bySection.layout.map((issue) => issue.code)).toEqual(["blueprint-winmodel-paylines-ignored"]);
        expect(bySection.bets.map((issue) => issue.code)).toEqual(["blueprint-betmodes-buyfeature-requires-freegames"]);
        expect(unclassified.map((issue) => issue.code)).toEqual(["blueprint-not-object"]);
    });
});
