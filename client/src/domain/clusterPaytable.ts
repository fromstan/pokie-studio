import type {ValidationIssue} from "../api/types";

const DEFAULT_MINIMUM_CLUSTER_SIZE = 5;

/** Extra growth for each connected cell above the highest authored cluster tier. */
export const CLUSTER_PAYOUT_GROWTH = 1.5;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function positiveInteger(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

function stringList(value: unknown): string[] {
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function evaluatedRows(blueprint: Record<string, unknown>): number | undefined {
    const geometry = blueprint.screenGeometry;
    const evaluated = isRecord(geometry) && isRecord(geometry.evaluated) ? geometry.evaluated.rows : undefined;
    if (positiveInteger(evaluated)) return evaluated;
    return positiveInteger(blueprint.rows) ? blueprint.rows : undefined;
}

export function isClusterWinModel(blueprint: Record<string, unknown>): boolean {
    return isRecord(blueprint.winModel) && blueprint.winModel.type === "clusters";
}

function gridCells(blueprint: Record<string, unknown>): number | undefined {
    const reels = blueprint.reels;
    const rows = evaluatedRows(blueprint);
    if (!positiveInteger(reels) || rows === undefined) return undefined;
    return reels * rows;
}

export type ClusterGridBounds = {minimum: number; maximum: number};

export function clusterGridBounds(blueprint: Record<string, unknown>): ClusterGridBounds | undefined {
    if (!isClusterWinModel(blueprint)) return undefined;
    const winModel = blueprint.winModel as Record<string, unknown>;
    const configured = winModel.minimumClusterSize;
    const minimum = typeof configured === "number" && Number.isInteger(configured) && configured >= 2
        ? configured
        : DEFAULT_MINIMUM_CLUSTER_SIZE;
    const maximum = gridCells(blueprint);
    if (maximum === undefined || maximum < minimum) return undefined;
    return {minimum, maximum};
}

/** Highest match-count key the Paytable editor should accept for the active win model. */
export function maxPaytableMatchCount(blueprint: Record<string, unknown>): number {
    if (isClusterWinModel(blueprint)) {
        const cells = gridCells(blueprint);
        if (cells !== undefined) return cells;
    }
    return positiveInteger(blueprint.reels) ? blueprint.reels : 1;
}

type ParsedPayouts = {
    numeric: Map<number, number>;
    other: Record<string, unknown>;
};

function parsePayouts(raw: Record<string, unknown>): ParsedPayouts {
    const numeric = new Map<number, number>();
    const other: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(raw)) {
        const count = Number(key);
        if (Number.isInteger(count) && count >= 1 && typeof value === "number" && Number.isFinite(value)) {
            numeric.set(count, value);
        } else {
            other[key] = value;
        }
    }
    return {numeric, other};
}

function roundPayout(value: number): number {
    if (!Number.isFinite(value) || value <= 0) return 0.01;
    return Math.max(0.01, Math.round(value * 100) / 100);
}

function formatRanges(values: number[]): string {
    const sorted = [...new Set(values)].sort((left, right) => left - right);
    const parts: string[] = [];
    for (let index = 0; index < sorted.length; index += 1) {
        const start = sorted[index]!;
        let end = start;
        while (index + 1 < sorted.length && sorted[index + 1] === end + 1) {
            index += 1;
            end = sorted[index]!;
        }
        parts.push(start === end ? String(start) : `${start}–${end}`);
    }
    return parts.join(", ");
}

/**
 * Turns an existing paytable into a complete cluster ladder: rows below the minimum cluster size are
 * dropped, positive authored rows inside the grid range are kept, and every missing size from the
 * minimum up to reels × rows is filled (geometric interpolation between authored anchors, then
 * CLUSTER_PAYOUT_GROWTH extrapolation). A symbol with no positive payout to anchor on is left alone.
 */
export function extendClusterPaytable(blueprint: Record<string, unknown>): boolean {
    const grid = clusterGridBounds(blueprint);
    const paytable = blueprint.paytable;
    if (grid === undefined || !isRecord(paytable)) return false;
    const wilds = new Set(stringList(blueprint.wilds));
    const scatters = new Set(stringList(blueprint.scatters));
    let changed = false;
    const nextPaytable: Record<string, unknown> = {};

    for (const [symbol, raw] of Object.entries(paytable)) {
        if (wilds.has(symbol) || scatters.has(symbol) || !isRecord(raw)) {
            nextPaytable[symbol] = raw;
            continue;
        }
        const {numeric, other} = parsePayouts(raw);
        const anchorByCount = new Map<number, number>();
        for (const [count, value] of numeric) {
            if (count >= grid.minimum && count <= grid.maximum && value > 0) anchorByCount.set(count, value);
        }
        if (anchorByCount.size === 0) {
            const below = [...numeric.entries()]
                .filter(([count, value]) => count < grid.minimum && value > 0)
                .sort((left, right) => left[0] - right[0])
                .at(-1);
            if (below !== undefined) {
                const [count, value] = below;
                anchorByCount.set(grid.minimum, value * Math.pow(CLUSTER_PAYOUT_GROWTH, grid.minimum - count));
            }
        }
        if (anchorByCount.size === 0) {
            nextPaytable[symbol] = raw;
            continue;
        }

        const anchors = [...anchorByCount.entries()].sort((left, right) => left[0] - right[0]);
        const result: Record<string, unknown> = {...other};
        for (const [count, value] of numeric) {
            if (count > grid.maximum) result[String(count)] = value;
        }
        let symbolChanged = false;
        for (const count of numeric.keys()) {
            if (count < grid.minimum) symbolChanged = true;
        }
        for (let count = grid.minimum; count <= grid.maximum; count += 1) {
            const existing = numeric.get(count);
            if (existing !== undefined && existing > 0) {
                result[String(count)] = existing;
                continue;
            }
            const synthetic = anchorByCount.get(count);
            if (synthetic !== undefined) {
                result[String(count)] = roundPayout(synthetic);
                symbolChanged = true;
                continue;
            }
            const previous = anchors.filter(([anchorCount]) => anchorCount < count).at(-1);
            const next = anchors.find(([anchorCount]) => anchorCount > count);
            let value: number;
            if (previous !== undefined && next !== undefined) {
                const ratio = next[1] / previous[1];
                value = previous[1] * Math.pow(ratio, (count - previous[0]) / (next[0] - previous[0]));
            } else if (previous !== undefined) {
                value = previous[1] * Math.pow(CLUSTER_PAYOUT_GROWTH, count - previous[0]);
            } else if (next !== undefined) {
                value = next[1] / Math.pow(CLUSTER_PAYOUT_GROWTH, next[0] - count);
            } else {
                continue;
            }
            result[String(count)] = roundPayout(value);
            symbolChanged = true;
        }
        if (symbolChanged) changed = true;
        nextPaytable[symbol] = symbolChanged ? result : raw;
    }
    if (changed) blueprint.paytable = nextPaytable;
    return changed;
}

/** Studio-local warnings for cluster paytables that would silently pay zero for some group sizes. */
export function clusterPaytableIssues(blueprint: Record<string, unknown>): ValidationIssue[] {
    const grid = clusterGridBounds(blueprint);
    const paytable = blueprint.paytable;
    if (grid === undefined || !isRecord(paytable)) return [];
    const wilds = new Set(stringList(blueprint.wilds));
    const scatters = new Set(stringList(blueprint.scatters));
    const issues: ValidationIssue[] = [];
    for (const [symbol, raw] of Object.entries(paytable)) {
        if (wilds.has(symbol) || scatters.has(symbol) || !isRecord(raw)) continue;
        const {numeric} = parsePayouts(raw);
        if (numeric.size === 0) continue;
        const below = [...numeric.keys()].filter((count) => count < grid.minimum).sort((left, right) => left - right);
        const missing: number[] = [];
        for (let count = grid.minimum; count <= grid.maximum; count += 1) {
            if ((numeric.get(count) ?? 0) <= 0) missing.push(count);
        }
        if (below.length === 0 && missing.length === 0) continue;
        const missingText = `cluster ${missing.length === 1 ? "size" : "sizes"} ${formatRanges(missing)}`;
        let message: string;
        if (below.length > 0 && missing.length > 0) {
            message = `"paytable.${symbol}" has rows ${formatRanges(below)} below the minimum cluster size ${grid.minimum} that can never win, and no positive payout for ${missingText}; connected groups of those sizes would pay zero.`;
        } else if (below.length > 0) {
            message = `"paytable.${symbol}" has rows ${formatRanges(below)} below the minimum cluster size ${grid.minimum} that can never win.`;
        } else {
            message = `"paytable.${symbol}" has no positive payout for ${missingText}; connected groups of those sizes would pay zero.`;
        }
        issues.push({
            code: "blueprint-paytable-cluster-coverage",
            severity: "warning",
            path: `paytable.${symbol}`,
            message,
            suggestion: 'Use "Extend cluster paytable" in Layout, or edit the missing rows in Paytable.',
        });
    }
    return issues;
}
