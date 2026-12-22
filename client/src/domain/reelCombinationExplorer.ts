import {SymbolsCombinationsAnalyzer} from "@fromstan/pokie-core/browser";

/**
 * Pure combination-browser math for the Reels section. A "combination" is one stop per reel; the
 * visible window is `rows` consecutive symbols starting at each stop, wrapping around that reel's
 * strip. Nothing here writes the Blueprint: the explorer only reads the current draft.
 *
 * Wins are evaluated against the same authored paytable/paylines the exact-math engine reads. This is
 * deliberately a small, explicit evaluator rather than a second game engine: the browser needs the
 * winning symbol, count/ways and grid positions to draw the highlight, not a complete round result.
 */

export type ReelWinModel = "lines" | "ways" | "clusters";

export type ReelWinPosition = [reel: number, row: number];

export type ReelCombinationWin =
    | {
          id: string;
          kind: "line";
          lineIndex: number;
          symbol: string;
          count: number;
          multiplier: number;
          positions: ReelWinPosition[];
      }
    | {
          id: string;
          kind: "ways";
          symbol: string;
          count: number;
          ways: number;
          multiplier: number;
          positions: ReelWinPosition[];
      }
    | {
          id: string;
          kind: "cluster";
          symbol: string;
          count: number;
          multiplier: number;
          positions: ReelWinPosition[];
      }
    | {
          id: string;
          kind: "scatter";
          symbol: string;
          count: number;
          multiplier: number;
          positions: ReelWinPosition[];
      };

export type ReelCombinationEvaluation = {
    model: ReelWinModel;
    wins: ReelCombinationWin[];
    totalMultiplier: number;
};

export type ReelExplorerConfig = {
    paytable: Record<string, Record<string, number>>;
    paylines: number[][];
    wilds: string[];
    scatters: string[];
    model: ReelWinModel;
    minimumClusterSize: number;
};

export type ReelCombinationFilter = {
    outcome: "any" | "win" | "no-win";
    minWin: number;
    symbol?: string;
    minSymbolCount: number;
    winSymbol?: string;
    /** Optional upper bound for the total win multiplier. */
    maxWin?: number;
    /** Count of the selected winning symbol in its best matching win. */
    winSymbolCountMin?: number;
    winSymbolCountMax?: number;
    /** Number of distinct winning lines (line model only). */
    winLineCountMin?: number;
    winLineCountMax?: number;
    /** 1-based authored payline number. */
    payline?: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function asStringList(value: unknown): string[] {
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function positiveInteger(value: unknown): number | undefined {
    return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
}

function asPaytable(value: unknown): Record<string, Record<string, number>> {
    if (!isRecord(value)) return {};
    const result: Record<string, Record<string, number>> = {};
    for (const [symbol, payouts] of Object.entries(value)) {
        if (!isRecord(payouts)) continue;
        const numeric = Object.fromEntries(
            Object.entries(payouts).flatMap(([count, payout]) => {
                const parsed = Number(count);
                return Number.isInteger(parsed) && parsed > 0 && typeof payout === "number" && Number.isFinite(payout) && payout > 0
                    ? [[String(parsed), payout]]
                    : [];
            }),
        ) as Record<string, number>;
        result[symbol] = numeric;
    }
    return result;
}

function asPaylines(value: unknown): number[][] {
    return Array.isArray(value)
        ? value.flatMap((line) => {
            if (!Array.isArray(line)) return [];
            const rows = line.map((row) => Number(row));
            return rows.length > 0 && rows.every((row) => Number.isInteger(row) && row >= 0) ? [rows] : [];
        })
        : [];
}

export function readReelExplorerConfig(blueprint: Record<string, unknown>): ReelExplorerConfig {
    const winModel = isRecord(blueprint.winModel) ? blueprint.winModel : undefined;
    const type = typeof winModel?.type === "string" ? winModel.type : "lines";
    const model: ReelWinModel = type === "ways" || type === "clusters" ? type : "lines";
    return {
        paytable: asPaytable(blueprint.paytable),
        paylines: asPaylines(blueprint.paylines),
        wilds: asStringList(blueprint.wilds),
        scatters: asStringList(blueprint.scatters),
        model,
        minimumClusterSize: positiveInteger(winModel?.minimumClusterSize) ?? 5,
    };
}

export function countReelCombinations(strips: readonly (readonly string[])[]): bigint {
    return strips.reduce((total, strip) => total * BigInt(strip.length), 1n);
}

/** Index 0 is all stops 0; the last reel changes fastest, like a left-to-right odometer. */
export function stopsForCombinationIndex(strips: readonly (readonly string[])[], index: bigint): number[] {
    const stops = Array.from({length: strips.length}, () => 0);
    let remaining = index < 0n ? 0n : index;
    for (let reel = strips.length - 1; reel >= 0; reel -= 1) {
        const strip = strips[reel] as readonly string[];
        const length = BigInt(strip.length);
        if (length === 0n) continue;
        stops[reel] = Number(remaining % length);
        remaining /= length;
    }
    return stops;
}

export function combinationIndexForStops(strips: readonly (readonly string[])[], stops: readonly number[]): bigint {
    let index = 0n;
    strips.forEach((strip, reel) => {
        const length = BigInt(strip.length);
        if (length === 0n) return;
        const stop = Math.min(Math.max(0, Math.trunc(stops[reel] ?? 0)), Number(length) - 1);
        index = index * length + BigInt(stop);
    });
    return index;
}

export function buildReelWindow(
    strips: readonly (readonly string[])[],
    rows: number,
    stops: readonly number[],
): string[][] {
    const visibleRows = Math.max(1, Math.floor(rows));
    return strips.map((strip, reel) => {
        if (strip.length === 0) return Array.from({length: visibleRows}, () => "");
        const stop = ((Math.trunc(stops[reel] ?? 0) % strip.length) + strip.length) % strip.length;
        return Array.from({length: visibleRows}, (_, row) => strip[(stop + row) % strip.length] as string);
    });
}

export function randomCombinationIndex(total: bigint): bigint {
    if (total <= 1n) return 0n;
    try {
        const bits = total.toString(2).length;
        const bytes = new Uint8Array(Math.max(1, Math.ceil(bits / 8)));
        globalThis.crypto?.getRandomValues(bytes);
        let value = 0n;
        for (const byte of bytes) value = (value << 8n) | BigInt(byte);
        return value % total;
    } catch {
        return BigInt(Math.floor(Math.random() * Number(total)));
    }
}

function minimumLineCount(config: ReelExplorerConfig, wildSet: ReadonlySet<string>, scatterSet: ReadonlySet<string>): number {
    let minimum = Number.POSITIVE_INFINITY;
    for (const [symbol, payouts] of Object.entries(config.paytable)) {
        if (wildSet.has(symbol) || scatterSet.has(symbol)) continue;
        for (const [count, payout] of Object.entries(payouts)) {
            const numeric = Number(count);
            if (Number.isInteger(numeric) && numeric >= 2 && payout > 0) minimum = Math.min(minimum, numeric);
        }
    }
    return minimum === Number.POSITIVE_INFINITY ? 3 : Math.max(2, minimum);
}

function lineWins(window: string[][], config: ReelExplorerConfig): ReelCombinationWin[] {
    const wilds = new Set(config.wilds);
    const scatters = new Set(config.scatters);
    const reels = window.length;
    const minimum = minimumLineCount(config, wilds, scatters);
    const wins: ReelCombinationWin[] = [];
    config.paylines.forEach((definition, lineIndex) => {
        const symbols = Array.from({length: reels}, (_, reel) => {
            const row = definition[reel];
            return row === undefined ? "" : (window[reel]?.[row] ?? "");
        });
        for (let count = reels; count >= minimum; count -= 1) {
            const prefix = symbols.slice(0, count);
            const regular = Array.from(new Set(prefix.filter((symbol) => symbol.length > 0 && !wilds.has(symbol))));
            if (regular.length !== 1) continue;
            const symbol = regular[0] as string;
            if (scatters.has(symbol)) continue;
            const multiplier = config.paytable[symbol]?.[String(count)] ?? 0;
            if (multiplier <= 0) continue;
            wins.push({
                id: `line:${lineIndex}`,
                kind: "line",
                lineIndex,
                symbol,
                count,
                multiplier,
                positions: Array.from({length: count}, (_, reel) => [reel, definition[reel] ?? 0] as ReelWinPosition),
            });
            break;
        }
    });
    return wins;
}

function waysWins(window: string[][], config: ReelExplorerConfig): ReelCombinationWin[] {
    const wilds = new Set(config.wilds);
    const scatters = new Set(config.scatters);
    const minimum = minimumLineCount(config, wilds, scatters);
    const wins: ReelCombinationWin[] = [];
    for (const [symbol, payouts] of Object.entries(config.paytable)) {
        if (wilds.has(symbol) || scatters.has(symbol)) continue;
        const counts = window.map((column) => column.filter((cell) => cell === symbol || wilds.has(cell)).length);
        let reelsMatched = 0;
        for (const count of counts) {
            if (count === 0) break;
            reelsMatched += 1;
        }
        if (reelsMatched < Math.max(2, minimum)) continue;
        for (let count = reelsMatched; count >= minimum; count -= 1) {
            const multiplier = payouts[String(count)] ?? 0;
            if (multiplier <= 0) continue;
            const ways = counts.slice(0, count).reduce((product, value) => product * value, 1);
            const positions: ReelWinPosition[] = [];
            for (let reel = 0; reel < count; reel += 1) {
                window[reel]?.forEach((cell, row) => {
                    if (cell === symbol || wilds.has(cell)) positions.push([reel, row]);
                });
            }
            wins.push({
                id: `ways:${symbol}`,
                kind: "ways",
                symbol,
                count,
                ways,
                multiplier: multiplier * ways,
                positions,
            });
            break;
        }
    }
    return wins;
}

function clusterWins(window: string[][], config: ReelExplorerConfig): ReelCombinationWin[] {
    const scatters = new Set(config.scatters);
    return SymbolsCombinationsAnalyzer.getSymbolsClusters(window, config.minimumClusterSize, config.wilds)
        .flatMap((cluster, index) => {
            if (scatters.has(cluster.symbolId)) return [];
            const multiplier = config.paytable[cluster.symbolId]?.[String(cluster.positions.length)] ?? 0;
            return multiplier > 0
                ? [{
                      id: `cluster:${cluster.symbolId}:${index}`,
                      kind: "cluster" as const,
                      symbol: cluster.symbolId,
                      count: cluster.positions.length,
                      multiplier,
                      positions: cluster.positions.map(([reel, row]) => [reel, row] as ReelWinPosition),
                  }]
                : [];
        });
}

function scatterWins(window: string[][], config: ReelExplorerConfig): ReelCombinationWin[] {
    return config.scatters.flatMap((symbol) => {
        const positions: ReelWinPosition[] = [];
        window.forEach((column, reel) => {
            column.forEach((cell, row) => {
                if (cell === symbol) positions.push([reel, row]);
            });
        });
        if (positions.length === 0) return [];
        const multiplier = config.paytable[symbol]?.[String(positions.length)] ?? 0;
        return multiplier > 0
            ? [{
                  id: `scatter:${symbol}`,
                  kind: "scatter" as const,
                  symbol,
                  count: positions.length,
                  multiplier,
                  positions,
              }]
            : [];
    });
}

function winOrder(win: ReelCombinationWin): number {
    if (win.kind === "line") return 0;
    if (win.kind === "ways") return 1;
    if (win.kind === "cluster") return 2;
    return 3;
}

export function evaluateReelCombination(window: string[][], config: ReelExplorerConfig): ReelCombinationEvaluation {
    const wins = [
        ...(config.model === "lines" ? lineWins(window, config) : []),
        ...(config.model === "ways" ? waysWins(window, config) : []),
        ...(config.model === "clusters" ? clusterWins(window, config) : []),
        ...scatterWins(window, config),
    ].sort((left, right) => {
        const order = winOrder(left) - winOrder(right);
        if (order !== 0) return order;
        if (left.kind === "line" && right.kind === "line") return left.lineIndex - right.lineIndex;
        return right.multiplier - left.multiplier;
    });
    return {
        model: config.model,
        wins,
        totalMultiplier: wins.reduce((total, win) => total + win.multiplier, 0),
    };
}

export function countReelSymbol(window: readonly (readonly string[])[], symbol: string): number {
    return window.reduce((total, column) => total + column.filter((cell) => cell === symbol).length, 0);
}

export function isReelCombinationFilterActive(filter: ReelCombinationFilter): boolean {
    return filter.outcome !== "any"
        || (Number.isFinite(filter.minWin) && filter.minWin > 0)
        || (Number.isFinite(filter.maxWin) && (filter.maxWin ?? 0) > 0)
        || filter.symbol !== undefined
        || filter.winSymbol !== undefined
        || (filter.winSymbolCountMin ?? 0) > 0
        || (filter.winSymbolCountMax ?? 0) > 0
        || (filter.winLineCountMin ?? 0) > 0
        || (filter.winLineCountMax ?? 0) > 0
        || filter.payline !== undefined;
}

export function matchesReelCombinationFilter(
    window: readonly (readonly string[])[],
    evaluation: ReelCombinationEvaluation,
    filter: ReelCombinationFilter,
): boolean {
    if (filter.symbol !== undefined && countReelSymbol(window, filter.symbol) < Math.max(0, filter.minSymbolCount)) return false;
    if (filter.outcome === "win" && evaluation.totalMultiplier <= 0) return false;
    if (filter.outcome === "no-win" && evaluation.totalMultiplier > 0) return false;
    if (Number.isFinite(filter.minWin) && filter.minWin > 0 && evaluation.totalMultiplier + 1e-9 < filter.minWin) return false;
    if ((filter.maxWin ?? 0) > 0 && evaluation.totalMultiplier - 1e-9 > (filter.maxWin ?? 0)) return false;
    if (filter.winSymbol !== undefined) {
        const selectedWins = evaluation.wins.filter((win) => win.symbol === filter.winSymbol);
        if (selectedWins.length === 0) return false;
        const bestCount = Math.max(...selectedWins.map((win) => win.count));
        if ((filter.winSymbolCountMin ?? 0) > 0 && bestCount < (filter.winSymbolCountMin ?? 0)) return false;
        if ((filter.winSymbolCountMax ?? 0) > 0 && bestCount > (filter.winSymbolCountMax ?? 0)) return false;
    }
    const lineCount = evaluation.wins.filter((win) => win.kind === "line").length;
    if ((filter.winLineCountMin ?? 0) > 0 && lineCount < (filter.winLineCountMin ?? 0)) return false;
    if ((filter.winLineCountMax ?? 0) > 0 && lineCount > (filter.winLineCountMax ?? 0)) return false;
    if (filter.payline !== undefined && !evaluation.wins.some((win) => win.kind === "line" && win.lineIndex === filter.payline! - 1)) return false;
    return true;
}

export type ReelCombinationMatch = {
    index: bigint;
    stops: number[];
    window: string[][];
    evaluation: ReelCombinationEvaluation;
};

export type ReelCombinationScanResult = {
    matches: ReelCombinationMatch[];
    /** Every matching combination in the scanned range, even past the retained `matches` cap. */
    matchCount: number;
    scanned: number;
    total: bigint;
    full: boolean;
    sampledEvenly: boolean;
    startIndex: bigint;
};

export function scanReelCombinations({
    strips,
    rows,
    config,
    filter,
    startIndex = 0n,
    budget = 200_000,
    maxMatches = 2_000,
    scope = "around",
    stopAfterFirstMatch = false,
}: {
    strips: readonly (readonly string[])[];
    rows: number;
    config: ReelExplorerConfig;
    filter: ReelCombinationFilter;
    startIndex?: bigint;
    budget?: number;
    maxMatches?: number;
    scope?: "around" | "whole";
    /** Interactive "find a win" only needs one nearby result; stop instead of scanning the full budget. */
    stopAfterFirstMatch?: boolean;
}): ReelCombinationScanResult {
    const total = countReelCombinations(strips);
    if (total === 0n) return {matches: [], matchCount: 0, scanned: 0, total, full: true, sampledEvenly: false, startIndex: 0n};
    const start = ((startIndex % total) + total) % total;
    const limit = Number(total < BigInt(budget) ? total : BigInt(budget));
    const sampledEvenly = scope === "whole" && BigInt(limit) < total;
    const step = sampledEvenly ? (total + BigInt(limit) - 1n) / BigInt(limit) : 1n;
    const needsEvaluation = filter.outcome !== "any"
        || filter.minWin > 0
        || filter.winSymbol !== undefined
        || filter.payline !== undefined;
    const matches: ReelCombinationMatch[] = [];
    let matchCount = 0;
    let scanned = 0;
    for (let offset = 0; offset < limit; offset += 1) {
        scanned = offset + 1;
        // Even whole-space sampling starts from the requested combination, so "find another"
        // cannot keep returning the first sampled win after wrapping around the same sequence.
        const index = (start + BigInt(offset) * step) % total;
        const stops = stopsForCombinationIndex(strips, index);
        const window = buildReelWindow(strips, rows, stops);
        const evaluation = needsEvaluation
            ? evaluateReelCombination(window, config)
            : {model: config.model, wins: [], totalMultiplier: 0};
        if (!matchesReelCombinationFilter(window, evaluation, filter)) continue;
        matchCount += 1;
        if (matches.length < maxMatches) matches.push({index, stops, window, evaluation});
        if (stopAfterFirstMatch) break;
    }
    return {
        matches,
        matchCount,
        scanned,
        total,
        full: BigInt(scanned) === total,
        sampledEvenly,
        startIndex: start,
    };
}
