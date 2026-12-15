/** Positive whole-number input used by reel counts and shared symbol weights; invalid drafts read as 0. */
export function wholeNumber(value: unknown): number {
    const number = typeof value === "number" ? value : Number(value);
    return typeof number === "number" && Number.isInteger(number) && number > 0 ? number : 0;
}

/** Split a target total as evenly as whole numbers allow, giving the remainder to the first symbols. */
export function distributeEvenly(symbols: readonly string[], target: number): Record<string, number> {
    if (symbols.length === 0) return {};
    const total = Math.max(0, Math.floor(target));
    const base = Math.floor(total / symbols.length);
    const remainder = total % symbols.length;
    return Object.fromEntries(symbols.map((symbol, index) => [symbol, base + (index < remainder ? 1 : 0)]));
}

/** Scale the current non-zero mix to a target total using largest-remainder rounding. */
export function scaleProportionally(
    symbols: readonly string[],
    current: Readonly<Record<string, number>>,
    target: number,
): Record<string, number> {
    const total = Math.max(0, Math.floor(target));
    if (total === 0) return Object.fromEntries(symbols.map((symbol) => [symbol, 0]));
    const positive = symbols.filter((symbol) => wholeNumber(current[symbol]) > 0);
    if (positive.length === 0) return distributeEvenly(symbols, total);
    const currentTotal = positive.reduce((sum, symbol) => sum + wholeNumber(current[symbol]), 0);
    const raw = positive.map((symbol) => ({symbol, value: (wholeNumber(current[symbol]) / currentTotal) * total}));
    const next: Record<string, number> = Object.fromEntries(symbols.map((symbol) => [symbol, 0]));
    let assigned = 0;
    for (const {symbol, value} of raw) {
        const floored = Math.floor(value);
        next[symbol] = floored;
        assigned += floored;
    }
    const remaining = total - assigned;
    const order = [...raw].sort((left, right) =>
        (right.value - Math.floor(right.value)) - (left.value - Math.floor(left.value))
        || symbols.indexOf(left.symbol) - symbols.indexOf(right.symbol));
    for (let index = 0; index < remaining; index += 1) {
        const entry = order[index % order.length];
        if (entry !== undefined) next[entry.symbol] = (next[entry.symbol] ?? 0) + 1;
    }
    return next;
}

/** Shuffle an authored stop order; never returns the identical order when a distinct one is possible. */
export function shuffleSymbols(symbols: readonly string[]): string[] {
    const next = [...symbols];
    for (let index = next.length - 1; index > 0; index -= 1) {
        const swapWith = Math.floor(Math.random() * (index + 1));
        [next[index], next[swapWith]] = [next[swapWith] as string, next[index] as string];
    }
    if (next.length > 1 && new Set(next).size > 1 && next.every((symbol, index) => symbol === symbols[index])) {
        next.push(next.shift() as string);
    }
    return next;
}

/** Random positive whole values in 1..maximum, avoiding an unchanged table when possible. */
export function randomWholeValues(
    symbols: readonly string[],
    maximum = 5,
    previous?: Readonly<Record<string, number>>,
): Record<string, number> {
    if (symbols.length === 0) return {};
    const max = Math.max(1, Math.floor(maximum));
    let next: Record<string, number> = {};
    for (let attempt = 0; attempt < 10; attempt += 1) {
        next = Object.fromEntries(symbols.map((symbol) => [symbol, 1 + Math.floor(Math.random() * max)]));
        const unchanged = previous !== undefined
            && Object.keys(previous).length === symbols.length
            && symbols.every((symbol) => previous[symbol] === next[symbol]);
        if (!unchanged) return next;
    }
    if (previous !== undefined && symbols.length > 0 && max > 1) {
        const first = symbols[0] as string;
        const current = next[first] ?? 1;
        next[first] = current >= max ? 1 : current + 1;
    }
    return next;
}

/** Add a fallback whole value for every symbol whose current value is not a positive whole number. */
export function fillMissingWholeValues(
    current: Readonly<Record<string, number>>,
    symbols: readonly string[],
    fallback = 1,
): Record<string, number> {
    const next = {...current};
    for (const symbol of symbols) {
        if (wholeNumber(next[symbol]) === 0) next[symbol] = fallback;
    }
    return next;
}

/** One equal whole value for every symbol, preserving the approximate total weight when it is set. */
export function equalWholeValue(symbols: readonly string[], current: Readonly<Record<string, number>>): number {
    if (symbols.length === 0) return 1;
    const total = symbols.reduce((sum, symbol) => sum + wholeNumber(current[symbol]), 0);
    return total > 0 ? Math.max(1, Math.round(total / symbols.length)) : 1;
}
