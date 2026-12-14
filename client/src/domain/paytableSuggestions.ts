export type PaytableSuggestionRow = {symbolId: string; matchCount: number; payout: number};
export type PaytableSuggestion = {matchCount: number; payout: number};

function firstMissingMatchCount(start: number, max: number, used: ReadonlySet<number>): number | undefined {
    for (let matchCount = start; matchCount <= max; matchCount += 1) {
        if (!used.has(matchCount)) return matchCount;
    }
    return undefined;
}

function roundSuggestedPayout(value: number): number {
    if (!Number.isFinite(value) || value <= 0) return 1;
    return Math.max(0.01, Math.round(value * 100) / 100);
}

function clampRatio(value: number): number {
    if (!Number.isFinite(value) || value <= 1) return 2;
    return Math.min(10, Math.max(1.05, value));
}

function otherSymbolPayout(rows: PaytableSuggestionRow[], symbolId: string, candidate: number, max: number): number {
    const otherRows = rows.filter((row) =>
        row.symbolId !== symbolId
        && Number.isFinite(row.payout)
        && row.payout > 0
        && Number.isInteger(row.matchCount)
        && row.matchCount >= 2
        && row.matchCount <= max);
    if (otherRows.length === 0) return 1;
    const sameTier = otherRows.filter((row) => row.matchCount === candidate);
    const nearestTier = Math.min(...otherRows.map((row) => row.matchCount));
    const pool = sameTier.length > 0 ? sameTier : otherRows.filter((row) => row.matchCount === nearestTier);
    return Math.min(...pool.map((row) => row.payout));
}

/**
 * Picks the next useful paytable row for a symbol when the author selects it in the add row.
 *
 * The suggestion follows the shape the symbol already has: the next missing match count and a payout
 * interpolated/extrapolated from its own neighboring tiers. For a brand-new symbol it falls back to
 * the lowest existing positive payout at the suggested tier, so adding a symbol does not silently
 * invent a top award that is out of line with the rest of the table.
 */
export function suggestPaytableEntry(
    rows: PaytableSuggestionRow[],
    symbolId: string,
    maxMatchCount: number,
): PaytableSuggestion | undefined {
    const max = Math.floor(maxMatchCount);
    if (!Number.isFinite(max) || max < 2) return undefined;
    const symbolRows = rows
        .filter((row) => row.symbolId === symbolId
            && Number.isInteger(row.matchCount)
            && row.matchCount >= 2
            && row.matchCount <= max
            && Number.isFinite(row.payout)
            && row.payout >= 0)
        .sort((left, right) => left.matchCount - right.matchCount);
    const used = new Set(symbolRows.map((row) => row.matchCount));
    const minExisting = symbolRows[0]?.matchCount;
    // A symbol that already starts at 3 is intentionally a 3/4/5 progression; never backfill a
    // lower 2-of-a-kind tier the author left out. Only fill gaps at or above the tier they started at.
    const candidate = symbolRows.length === 0
        ? Math.min(3, max)
        : firstMissingMatchCount(Math.max(2, minExisting ?? 2), max, used);
    if (candidate === undefined) return undefined;

    const lower = [...symbolRows].reverse().find((row) => row.matchCount < candidate && row.payout > 0);
    const upper = symbolRows.find((row) => row.matchCount > candidate && row.payout > 0);
    if (lower !== undefined && upper !== undefined) {
        return {matchCount: candidate, payout: roundSuggestedPayout(Math.sqrt(lower.payout * upper.payout))};
    }
    if (lower !== undefined) {
        const prior = [...symbolRows].reverse().find((row) => row.matchCount < lower.matchCount && row.payout > 0);
        const ratio = prior === undefined ? 2 : clampRatio(lower.payout / prior.payout);
        return {
            matchCount: candidate,
            payout: roundSuggestedPayout(lower.payout * Math.pow(ratio, candidate - lower.matchCount)),
        };
    }
    if (upper !== undefined) {
        const next = symbolRows.find((row) => row.matchCount > upper.matchCount && row.payout > 0);
        const ratio = next === undefined ? 2 : clampRatio(next.payout / upper.payout);
        return {
            matchCount: candidate,
            payout: roundSuggestedPayout(upper.payout / Math.pow(ratio, upper.matchCount - candidate)),
        };
    }
    return {matchCount: candidate, payout: roundSuggestedPayout(otherSymbolPayout(rows, symbolId, candidate, max))};
}
