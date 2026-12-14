// The classic four-symbol set the starter and most simple slots use. Autofill only tops the list up
// to this count; it never replaces authored symbols and deliberately leaves wilds/scatters to the
// author because those flags change the game's mechanics.
export const STANDARD_SYMBOLS = ["A", "K", "Q", "J"] as const;

export function autofillSymbols(symbols: readonly string[], targetCount = STANDARD_SYMBOLS.length): string[] {
    if (symbols.length >= targetCount) return [];
    const existing = new Set(symbols);
    const additions: string[] = [];
    for (const candidate of STANDARD_SYMBOLS) {
        if (symbols.length + additions.length >= targetCount) break;
        if (existing.has(candidate)) continue;
        additions.push(candidate);
    }
    return additions;
}
