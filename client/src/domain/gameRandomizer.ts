import {createRandomGameName, deriveGameIdFromName} from "./gameIdentity";

export type RandomPaytableRow = {symbolId: string; matchCount: number; payout: number};

const ROYAL_SYMBOLS = ["A", "K", "Q", "J", "10", "9", "8"] as const;
const BOARD_SIZES = [
    {reels: 5, rows: 3},
    {reels: 5, rows: 3},
    {reels: 5, rows: 3},
    {reels: 5, rows: 3},
    {reels: 5, rows: 4},
    {reels: 6, rows: 3},
    {reels: 6, rows: 4},
    {reels: 4, rows: 3},
] as const;
const BET_LADDER = [1, 2, 3, 5, 10, 15, 20, 25, 50, 100, 150, 200, 250, 500, 1000] as const;

function randomInt(min: number, max: number): number {
    return min + Math.floor(Math.random() * (max - min + 1));
}

function pick<T>(values: readonly T[]): T {
    return values[randomInt(0, values.length - 1)] as T;
}

function randomBetween(min: number, max: number): number {
    return min + Math.random() * (max - min);
}

export function randomGameBasics(currentName?: string): {name: string; id: string} {
    let name = createRandomGameName();
    for (let attempt = 0; attempt < 50 && currentName !== undefined && name === currentName; attempt += 1) {
        name = createRandomGameName();
    }
    return {name, id: deriveGameIdFromName(name)};
}

export function randomRoyalSymbols(): string[] {
    return ROYAL_SYMBOLS.slice(0, randomInt(4, 6));
}

/**
 * Marks one or two distinct symbols as wild/scatter. At least one special is always present;
 * both are allowed, but the same symbol can never be both.
 */
export function randomSymbolSpecials(symbols: readonly string[]): {wilds: string[]; scatters: string[]} {
    const pool = symbols.filter((symbol) => symbol.length > 0);
    if (pool.length === 0) return {wilds: [], scatters: []};
    const mode = pick(["none", "wild", "scatter", "both"] as const);
    if (mode === "none") return {wilds: [], scatters: []};
    const firstIndex = randomInt(0, pool.length - 1);
    const first = pool[firstIndex] as string;
    if (mode === "wild") return {wilds: [first], scatters: []};
    if (mode === "scatter" || pool.length === 1) return {wilds: [], scatters: [first]};
    const secondPool = pool.filter((_, index) => index !== firstIndex);
    const second = pick(secondPool);
    return {wilds: [first], scatters: [second]};
}

export type RandomSymbolConfiguration = {symbols: string[]; wilds: string[]; scatters: string[]};

function symbolConfigurationKey(config: RandomSymbolConfiguration): string {
    return `${config.symbols.join(",")}|${config.wilds.join(",")}|${config.scatters.join(",")}`;
}

export function randomSymbolConfiguration(previous?: RandomSymbolConfiguration): RandomSymbolConfiguration {
    let result: RandomSymbolConfiguration;
    const previousKey = previous === undefined ? undefined : symbolConfigurationKey(previous);
    for (let attempt = 0; attempt < 100; attempt += 1) {
        const symbols = randomRoyalSymbols();
        result = {symbols, ...randomSymbolSpecials(symbols)};
        if (previousKey === undefined || symbolConfigurationKey(result) !== previousKey) return result;
    }
    return result!;
}

export function randomBoardSize(previous?: {reels: number; rows: number}): {reels: number; rows: number} {
    if (previous === undefined) return {...pick(BOARD_SIZES)};
    const alternatives = BOARD_SIZES.filter((size) => size.reels !== previous.reels || size.rows !== previous.rows);
    return {...pick(alternatives.length > 0 ? alternatives : BOARD_SIZES)};
}

function randomLineCount(reels: number, rows: number): number {
    if (reels >= 6 && rows >= 4) return pick([20, 25, 30, 40, 50]);
    if (reels >= 6 || rows >= 4) return pick([10, 15, 20, 25, 30]);
    if (reels <= 4) return pick([5, 10]);
    return pick([5, 10, 15, 20, 25]);
}

export function randomPaylines(reels: number, rows: number, previous?: readonly number[][]): number[][] {
    const safeReels = Math.max(1, Math.min(10, Math.floor(reels)));
    const safeRows = Math.max(1, Math.min(8, Math.floor(rows)));
    const previousKey = previous === undefined ? undefined : JSON.stringify(previous);
    let result: number[][] = [];
    for (let attempt = 0; attempt < 30; attempt += 1) {
        const target = randomLineCount(safeReels, safeRows);
        const lines: number[][] = [];
        const seen = new Set<string>();
        const add = (line: number[]): boolean => {
            const key = line.join(",");
            if (seen.has(key)) return false;
            seen.add(key);
            lines.push(line);
            return true;
        };

        // Every realistic line set includes the horizontal rows first.
        for (let row = 0; row < safeRows && lines.length < target; row += 1) {
            add(Array.from({length: safeReels}, () => row));
        }

        // Adjacent zig-zags are what authored slot lines normally look like; never invent arbitrary
        // row jumps that would look like noise in the paint grid.
        for (let walk = 0; walk < 500 && lines.length < target; walk += 1) {
            const line = [randomInt(0, safeRows - 1)];
            while (line.length < safeReels) {
                const last = line[line.length - 1] as number;
                line.push(Math.max(0, Math.min(safeRows - 1, last + pick([-1, 0, 0, 1]))));
            }
            add(line);
        }
        // Small boards can have fewer pleasing walks than the requested count. Fill the remainder
        // with valid random rows rather than returning a short line table.
        for (let fill = 0; fill < 2_000 && lines.length < target; fill += 1) {
            add(Array.from({length: safeReels}, () => randomInt(0, safeRows - 1)));
        }
        result = lines;
        if (previousKey === undefined || JSON.stringify(lines) !== previousKey) return result;
    }
    return result;
}

export function randomBets(previous?: readonly number[]): number[] {
    const previousKey = previous === undefined ? undefined : JSON.stringify(previous);
    let result: number[] = [];
    for (let attempt = 0; attempt < 50; attempt += 1) {
        const count = randomInt(6, 9);
        const start = randomInt(0, 3);
        result = BET_LADDER.slice(start, start + count);
        if (previousKey === undefined || JSON.stringify(result) !== previousKey) return result;
    }
    return result;
}

export function suggestNextBet(bets: readonly number[]): number | undefined {
    if (bets.length === 0) return BET_LADDER[0];
    const highest = Math.max(...bets.filter((bet) => Number.isFinite(bet)));
    if (!Number.isFinite(highest)) return BET_LADDER[0];
    return BET_LADDER.find((bet) => bet > highest);
}

function paytableKey(rows: readonly RandomPaytableRow[]): string {
    return [...rows]
        .sort((left, right) => left.symbolId.localeCompare(right.symbolId) || left.matchCount - right.matchCount)
        .map((row) => `${row.symbolId}:${row.matchCount}:${row.payout}`)
        .join("|");
}

export function randomPaytableRows(
    symbols: readonly string[],
    wilds: readonly string[],
    scatters: readonly string[],
    maxMatchCount: number,
    previous?: readonly RandomPaytableRow[],
    minimumMatchCount = 3,
): RandomPaytableRow[] {
    const max = Math.floor(maxMatchCount);
    if (!Number.isFinite(max) || max < 2) return [];
    const eligible = symbols.filter((symbol) => symbol.length > 0 && !wilds.includes(symbol));
    if (eligible.length === 0) return [];
    const minimumRegular = Number.isFinite(minimumMatchCount) ? Math.max(2, Math.floor(minimumMatchCount)) : 3;
    const previousKey = previous === undefined ? undefined : paytableKey(previous);
    let fallback: RandomPaytableRow[] = [];
    for (let attempt = 0; attempt < 30; attempt += 1) {
        const highBase = pick([6, 8, 10, 12]);
        const rows: RandomPaytableRow[] = [];
        eligible.forEach((symbol, index) => {
            const start = Math.min(scatters.includes(symbol) ? 2 : minimumRegular, max);
            let payout = Math.max(1, Math.round(highBase / Math.pow(2, Math.min(index, 4)) * randomBetween(0.85, 1.15)));
            rows.push({symbolId: symbol, matchCount: start, payout});
            for (let matchCount = start + 1; matchCount <= max; matchCount += 1) {
                payout = Math.max(payout + 1, Math.round(payout * randomBetween(1.8, 2.6)));
                rows.push({symbolId: symbol, matchCount, payout});
            }
        });
        fallback = rows;
        if (previousKey === undefined || paytableKey(rows) !== previousKey) return rows;
    }
    return fallback;
}
