import {
    applyBlueprintValidationPolicy,
    hasEmptyPaytable,
    requireAuthoredPaytable,
} from "../../client/src/domain/interpret/BlueprintValidationPolicy.js";

const paytableWarning = {
    code: "blueprint-paytable-empty",
    severity: "warning" as const,
    message: 'The authored empty "paytable" pays zero for every symbol.',
};

describe("Studio paytable validation policy", () => {
    it("promotes the validator's empty-paytable warning to a blocking error", () => {
        const view = requireAuthoredPaytable(
            {status: "ok", warnings: [paytableWarning]},
            {paytable: {}},
        );
        expect(view.status).toBe("invalid");
        expect(view.status === "invalid" ? view.errors : []).toEqual([{...paytableWarning, severity: "error"}]);
        expect(view.warnings).toEqual([]);
    });

    it("adds the error to an already-invalid result without changing other issues", () => {
        const symbolsError = {code: "blueprint-symbols-invalid", severity: "error" as const, message: "symbols"};
        const view = requireAuthoredPaytable(
            {status: "invalid", errors: [symbolsError], warnings: [paytableWarning]},
            {paytable: {}},
        );
        expect(view.status).toBe("invalid");
        expect(view.status === "invalid" ? view.errors : []).toEqual([symbolsError, {...paytableWarning, severity: "error"}]);
        expect(view.warnings).toEqual([]);
    });

    it("leaves a real payout and non-completed checks untouched", () => {
        const view = {status: "ok", warnings: []} as const;
        expect(requireAuthoredPaytable(view, {paytable: {A: {"3": 1}}})).toBe(view);
        expect(requireAuthoredPaytable({status: "loading"}, {paytable: {}})).toEqual({status: "loading"});
        expect(hasEmptyPaytable({paytable: {}})).toBe(true);
        expect(hasEmptyPaytable({paytable: {A: {"3": 1}}})).toBe(false);
    });

    it("adds Studio cluster paytable coverage warnings without changing the canonical view", () => {
        const blueprint = {
            reels: 5,
            rows: 3,
            symbols: ["A"],
            winModel: {type: "clusters", minimumClusterSize: 5},
            paytable: {A: {"3": 1, "4": 2, "5": 4}},
        };
        const view = {status: "ok" as const, warnings: []};
        const checked = applyBlueprintValidationPolicy(view, blueprint);
        expect(checked.status).toBe("ok");
        expect(checked.warnings).toHaveLength(1);
        expect(checked.warnings[0]!.code).toBe("blueprint-paytable-cluster-coverage");
        expect(view.warnings).toEqual([]);
        expect(applyBlueprintValidationPolicy(view, {reels: 5, rows: 3, paytable: {A: {"3": 1}}})).toBe(view);
    });
});
