import {suggestPaytableEntry, type PaytableSuggestionRow} from "./paytableSuggestions";

export type PaytableAutofillResult = {rows: PaytableSuggestionRow[]; added: number; skippedWilds: string[]};

function roundPayout(value: number): number {
    // Autofill is a starting point, not a spreadsheet export: keep every generated payout a whole
    // bet multiple so the author is not left with 4.8 / 2.4 / 1.2 style numbers to clean up.
    return Math.max(1, Math.round(value));
}

/**
 * Completes the paytable in one pass without replacing authored rows.
 *
 * With no authored eligible rows, seeds a classic descending base ladder (first symbol pays most)
 * and doubles each extra match. With authored rows, fills each remaining symbol through the same
 * per-symbol/cross-symbol suggestion rules the add row uses. Wild payouts are skipped because the
 * validator treats them as dead data.
 */
export function autofillPaytable(
    rows: readonly PaytableSuggestionRow[],
    symbols: readonly string[],
    wilds: readonly string[],
    maxMatchCount: number,
): PaytableAutofillResult {
    const max = Math.floor(maxMatchCount);
    if (!Number.isFinite(max) || max < 2) return {rows: [...rows], added: 0, skippedWilds: []};
    const wildSet = new Set(wilds);
    const eligible = symbols.filter((symbol) => symbol.length > 0 && !wildSet.has(symbol));
    const skippedWilds = symbols.filter((symbol) => symbol.length > 0 && wildSet.has(symbol));
    const result = [...rows];
    let added = 0;
    const hasEligibleRows = result.some((row) => eligible.includes(row.symbolId));

    if (!hasEligibleRows) {
        eligible.forEach((symbol, index) => {
            const basePayout = Math.max(1, Math.round(8 / Math.pow(2, Math.min(index, 3))));
            const start = Math.min(3, max);
            for (let matchCount = start; matchCount <= max; matchCount += 1) {
                result.push({
                    symbolId: symbol,
                    matchCount,
                    payout: roundPayout(basePayout * Math.pow(2, matchCount - start)),
                });
                added += 1;
            }
        });
        return {rows: result, added, skippedWilds};
    }

    for (const symbol of eligible) {
        // Each suggestion consumes one missing tier. The bound is defensive against a future
        // suggestion rule that accidentally repeats an existing match count.
        for (let attempt = 0; attempt <= max; attempt += 1) {
            const suggestion = suggestPaytableEntry(result, symbol, max);
            if (suggestion === undefined) break;
            result.push({symbolId: symbol, matchCount: suggestion.matchCount, payout: suggestion.payout});
            added += 1;
        }
    }
    return {rows: result, added, skippedWilds};
}
