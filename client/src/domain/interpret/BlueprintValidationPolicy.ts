import type {ValidationIssue} from "../../api/types";
import {clusterPaytableIssues} from "../clusterPaytable";
import type {BlueprintValidationView} from "./BlueprintEditor";

// The shared validator treats an empty paytable as a non-blocking warning because it is still a
// structurally executable model: it simply pays zero. Studio's guided creation flow has a stricter
// product rule -- a game with no authored payout is not ready to save -- so this display policy
// promotes that one warning to an error without changing the canonical validation result used to
// describe the server's own view.
export function hasEmptyPaytable(blueprint: Record<string, unknown>): boolean {
    const paytable = blueprint.paytable;
    return typeof paytable === "object" && paytable !== null && !Array.isArray(paytable) && Object.keys(paytable).length === 0;
}

const EMPTY_PAYTABLE_CODE = "blueprint-paytable-empty";

export function requireAuthoredPaytable(
    view: BlueprintValidationView,
    blueprint: Record<string, unknown>,
): BlueprintValidationView {
    if (!hasEmptyPaytable(blueprint) || (view.status !== "ok" && view.status !== "invalid")) {
        return view;
    }
    const warning = view.warnings.find((issue) => issue.code === EMPTY_PAYTABLE_CODE);
    if (warning === undefined) {
        return view;
    }
    const error: ValidationIssue = {...warning, severity: "error"};
    return view.status === "invalid"
        ? {...view, errors: [...view.errors, error], warnings: view.warnings.filter((issue) => issue !== warning)}
        : {status: "invalid", errors: [error], warnings: view.warnings.filter((issue) => issue !== warning), advanced: view.advanced};
}

// Adds Studio's own display-only checks on top of the canonical server validation result. The
// cluster paytable coverage check lives here (not in core) because it is an authoring guide: the
// engine still executes a sparse cluster paytable exactly as authored, while Studio warns when some
// connected group sizes would silently pay zero.
export function applyBlueprintValidationPolicy(
    view: BlueprintValidationView,
    blueprint: Record<string, unknown>,
): BlueprintValidationView {
    const authored = requireAuthoredPaytable(view, blueprint);
    if (authored.status !== "ok" && authored.status !== "invalid" && authored.status !== "inconclusive") {
        return authored;
    }
    const issues = clusterPaytableIssues(blueprint);
    if (issues.length === 0) return authored;
    return {...authored, warnings: [...authored.warnings, ...issues]};
}
