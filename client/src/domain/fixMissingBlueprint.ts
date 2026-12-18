import {asStringList} from "./asStringList";
import {deriveGameIdFromName} from "./gameIdentity";
import {randomBets, randomGameBasics, randomPaylines, randomPaytableRows, randomSymbolConfiguration} from "./gameRandomizer";
import {clusterGridBounds} from "./clusterPaytable";

export type FixableBlueprintSection = "basics" | "layout" | "symbols" | "reels" | "paytable" | "bets";
export const FIXABLE_BLUEPRINT_SECTIONS: readonly FixableBlueprintSection[] = ["basics", "layout", "symbols", "reels", "paytable", "bets"];
export const FIXABLE_SECTION_LABELS: Record<FixableBlueprintSection, string> = {
    basics: "Game basics",
    layout: "Layout",
    symbols: "Symbols",
    reels: "Reels",
    paytable: "Paytable",
    bets: "Bets",
};

const REEL_GENERATION_ROUNDING_POLICIES = ["floor", "round", "ceil"] as const;
const REEL_GENERATION_TIE_BREAK_POLICIES = ["symbol-id", "declared-order", "largest-weight-first"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPositiveInteger(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

function uniqueStrings(values: readonly unknown[]): string[] {
    return Array.from(new Set(values.filter((value): value is string => typeof value === "string" && value.length > 0)));
}

function cleanSymbols(blueprint: Record<string, unknown>): string[] {
    return Array.isArray(blueprint.symbols) ? uniqueStrings(blueprint.symbols) : [];
}

function symbolRoles(blueprint: Record<string, unknown>): {symbols: string[]; wilds: string[]; scatters: string[]} {
    const symbols = cleanSymbols(blueprint);
    const known = new Set(symbols);
    const wilds = Array.from(new Set(asStringList(blueprint.wilds).filter((symbol) => known.has(symbol))));
    const scatters = Array.from(new Set(asStringList(blueprint.scatters).filter((symbol) => known.has(symbol) && !wilds.includes(symbol))));
    return {symbols, wilds, scatters};
}

function referencedSymbols(blueprint: Record<string, unknown>): string[] {
    const known = new Set(cleanSymbols(blueprint));
    const referenced = new Set<string>();
    if (isRecord(blueprint.paytable)) {
        for (const symbol of Object.keys(blueprint.paytable)) {
            if (known.has(symbol)) referenced.add(symbol);
        }
    }
    for (const field of ["wilds", "scatters"] as const) {
        for (const symbol of asStringList(blueprint[field])) {
            if (known.has(symbol)) referenced.add(symbol);
        }
    }
    return [...referenced].filter((symbol) => known.has(symbol));
}

function sameJson(left: unknown, right: unknown): boolean {
    return JSON.stringify(left) === JSON.stringify(right);
}

function assignIfChanged(blueprint: Record<string, unknown>, key: string, value: unknown): boolean {
    if (sameJson(blueprint[key], value)) return false;
    blueprint[key] = value;
    return true;
}

// ---- Basics ----

export function needsBasicsFix(blueprint: Record<string, unknown>): boolean {
    const info = blueprint.info;
    if (!isRecord(info)) return true;
    for (const field of ["name", "id", "version"] as const) {
        const value = info[field];
        if (typeof value !== "string" || value.trim().length === 0) return true;
    }
    return false;
}

function fixBasics(blueprint: Record<string, unknown>): boolean {
    if (!needsBasicsFix(blueprint)) return false;
    const info = isRecord(blueprint.info) ? {...blueprint.info} : {};
    const name = typeof info.name === "string" ? info.name : "";
    if (name.trim().length === 0) {
        const random = randomGameBasics(name);
        info.name = random.name;
        if (typeof info.id !== "string" || info.id.trim().length === 0) info.id = random.id;
    }
    if (typeof info.id !== "string" || info.id.trim().length === 0) {
        const derived = deriveGameIdFromName(typeof info.name === "string" ? info.name : "");
        info.id = derived.length > 0 ? derived : randomGameBasics().id;
    }
    if (typeof info.version !== "string" || info.version.trim().length === 0) info.version = "0.1.0";
    return assignIfChanged(blueprint, "info", info);
}

// ---- Layout ----

function validWinModel(winModel: unknown): {valid: boolean; type: "lines" | "ways" | "clusters"} {
    if (winModel === undefined) return {valid: true, type: "lines"};
    if (!isRecord(winModel) || (winModel.type !== "lines" && winModel.type !== "ways" && winModel.type !== "clusters")) {
        return {valid: false, type: "lines"};
    }
    if (
        winModel.type === "clusters"
        && winModel.minimumClusterSize !== undefined
        && !(typeof winModel.minimumClusterSize === "number" && Number.isInteger(winModel.minimumClusterSize) && winModel.minimumClusterSize >= 2)
    ) {
        return {valid: false, type: "clusters"};
    }
    return {valid: true, type: winModel.type};
}

function validPaylines(blueprint: Record<string, unknown>, reels: number, rows: number): boolean {
    const paylines = blueprint.paylines;
    if (!Array.isArray(paylines) || paylines.length === 0) return false;
    const seen = new Set<string>();
    for (const line of paylines) {
        if (!Array.isArray(line) || line.length !== reels) return false;
        if (!line.every((row) => typeof row === "number" && Number.isInteger(row) && row >= 0 && row < rows)) return false;
        const key = JSON.stringify(line);
        if (seen.has(key)) return false;
        seen.add(key);
    }
    return true;
}

export function needsLayoutFix(blueprint: Record<string, unknown>): boolean {
    const reelsOk = isPositiveInteger(blueprint.reels);
    const rowsOk = isPositiveInteger(blueprint.rows);
    if (!reelsOk || !rowsOk) return true;
    const win = validWinModel(blueprint.winModel);
    if (!win.valid) return true;
    if (win.type === "lines") return !validPaylines(blueprint, blueprint.reels as number, blueprint.rows as number);
    return blueprint.paylines !== undefined;
}

function fixLayout(blueprint: Record<string, unknown>): boolean {
    if (!needsLayoutFix(blueprint)) return false;
    let changed = false;
    const reels = isPositiveInteger(blueprint.reels) ? blueprint.reels : reelCountForFix(blueprint);
    const rows = isPositiveInteger(blueprint.rows) ? blueprint.rows : 3;
    changed = assignIfChanged(blueprint, "reels", reels) || changed;
    changed = assignIfChanged(blueprint, "rows", rows) || changed;

    const win = validWinModel(blueprint.winModel);
    if (!win.valid) {
        const repaired = isRecord(blueprint.winModel) && blueprint.winModel.type === "clusters"
            ? {...blueprint.winModel, minimumClusterSize: 5}
            : {type: "lines"};
        changed = assignIfChanged(blueprint, "winModel", repaired) || changed;
    }
    const effectiveType = validWinModel(blueprint.winModel).type;
    if (effectiveType === "lines") {
        if (!validPaylines(blueprint, reels, rows)) {
            blueprint.paylines = randomPaylines(reels, rows, Array.isArray(blueprint.paylines) ? blueprint.paylines as number[][] : undefined);
            changed = true;
        }
    } else if (blueprint.paylines !== undefined) {
        Reflect.deleteProperty(blueprint, "paylines");
        changed = true;
    }
    return changed;
}

// ---- Symbols ----

export function needsSymbolsFix(blueprint: Record<string, unknown>): boolean {
    const raw = blueprint.symbols;
    if (!Array.isArray(raw) || raw.length === 0) return true;
    if (raw.some((symbol) => typeof symbol !== "string" || symbol.length === 0)) return true;
    if (new Set(raw).size !== raw.length) return true;
    const known = new Set(raw as string[]);
    for (const field of ["wilds", "scatters"] as const) {
        const value = blueprint[field];
        if (value === undefined) continue;
        if (!Array.isArray(value) || value.some((symbol) => typeof symbol !== "string" || !known.has(symbol))) return true;
        if (new Set(value).size !== value.length) return true;
    }
    const wilds = new Set(asStringList(blueprint.wilds));
    if (asStringList(blueprint.scatters).some((symbol) => wilds.has(symbol))) return true;
    return false;
}

function fixSymbols(blueprint: Record<string, unknown>): boolean {
    if (!needsSymbolsFix(blueprint)) return false;
    let changed = false;
    const symbols = cleanSymbols(blueprint);
    if (symbols.length === 0) {
        const config = randomSymbolConfiguration();
        changed = assignIfChanged(blueprint, "symbols", config.symbols) || changed;
        changed = assignIfChanged(blueprint, "wilds", config.wilds) || changed;
        changed = assignIfChanged(blueprint, "scatters", config.scatters) || changed;
        return changed;
    }
    changed = assignIfChanged(blueprint, "symbols", symbols) || changed;
    const known = new Set(symbols);
    let wilds: string[] = [];
    for (const field of ["wilds", "scatters"] as const) {
        if (blueprint[field] === undefined) continue;
        const clean = Array.isArray(blueprint[field])
            ? Array.from(new Set((blueprint[field] as unknown[]).filter((symbol): symbol is string => typeof symbol === "string" && known.has(symbol))))
            : [];
        changed = assignIfChanged(blueprint, field, clean) || changed;
        if (field === "wilds") wilds = clean;
    }
    const scatters = asStringList(blueprint.scatters).filter((symbol) => !wilds.includes(symbol));
    if (blueprint.scatters !== undefined) changed = assignIfChanged(blueprint, "scatters", scatters) || changed;
    return changed;
}

// ---- Paytable ----

function gridDimensions(blueprint: Record<string, unknown>): {reels: number; rows: number} {
    return {
        reels: isPositiveInteger(blueprint.reels) ? blueprint.reels : 5,
        rows: isPositiveInteger(blueprint.rows) ? blueprint.rows : 3,
    };
}

function maximumMatchCount(blueprint: Record<string, unknown>, symbol: string, scatters: readonly string[]): number {
    const {reels, rows} = gridDimensions(blueprint);
    if (scatters.includes(symbol)) return reels * rows;
    return isRecord(blueprint.winModel) && blueprint.winModel.type === "clusters" ? reels * rows : reels;
}

function paytableEntryValid(
    entry: unknown,
    symbol: string,
    scatters: readonly string[],
    blueprint: Record<string, unknown>,
): boolean {
    if (!isRecord(entry) || Object.keys(entry).length === 0) return false;
    const minimum = scatters.includes(symbol) ? 1 : 2;
    const maximum = maximumMatchCount(blueprint, symbol, scatters);
    return Object.entries(entry).every(([times, multiplier]) => {
        const matchCount = Number(times);
        return Number.isInteger(matchCount) && matchCount >= minimum && matchCount <= maximum
            && typeof multiplier === "number" && Number.isFinite(multiplier) && multiplier >= 0;
    });
}

export function needsPaytableFix(blueprint: Record<string, unknown>): boolean {
    const {symbols, wilds, scatters} = symbolRoles(blueprint);
    if (symbols.length === 0) return true;
    const paytable = blueprint.paytable;
    if (!isRecord(paytable) || Object.keys(paytable).length === 0) return true;
    const wildSet = new Set(wilds);
    for (const [symbol, entry] of Object.entries(paytable)) {
        if (!symbols.includes(symbol) || wildSet.has(symbol)) return true;
        if (!paytableEntryValid(entry, symbol, scatters, blueprint)) return true;
    }
    const special = new Set([...wilds, ...scatters]);
    for (const symbol of symbols) {
        if (special.has(symbol)) continue;
        if (!Object.prototype.hasOwnProperty.call(paytable, symbol)) return true;
    }
    return false;
}

function paytableEntryForSymbol(
    rows: readonly {symbolId: string; matchCount: number; payout: number}[],
    symbol: string,
): Record<string, number> {
    const entry: Record<string, number> = {};
    for (const row of rows) {
        if (row.symbolId === symbol) entry[String(row.matchCount)] = row.payout;
    }
    return entry;
}

function fixPaytable(blueprint: Record<string, unknown>): boolean {
    if (!needsPaytableFix(blueprint)) return false;
    let changed = false;
    if (cleanSymbols(blueprint).length === 0) changed = fixSymbols(blueprint) || changed;
    const {symbols, wilds, scatters} = symbolRoles(blueprint);
    if (symbols.length === 0) return changed;
    const wildSet = new Set(wilds);
    const special = new Set([...wilds, ...scatters]);
    const current = isRecord(blueprint.paytable) ? blueprint.paytable : {};
    const {reels, rows} = gridDimensions(blueprint);
    const maxForGeneration = isRecord(blueprint.winModel) && blueprint.winModel.type === "clusters" ? reels * rows : reels;
    const generated = randomPaytableRows(symbols, wilds, scatters, maxForGeneration, undefined, clusterGridBounds(blueprint)?.minimum);
    const next: Record<string, unknown> = {};
    for (const [symbol, entry] of Object.entries(current)) {
        if (!symbols.includes(symbol) || wildSet.has(symbol)) {
            changed = true;
            continue;
        }
        if (paytableEntryValid(entry, symbol, scatters, blueprint)) {
            next[symbol] = entry;
            continue;
        }
        const replacement = paytableEntryForSymbol(generated, symbol);
        if (Object.keys(replacement).length > 0) next[symbol] = replacement;
        changed = true;
    }
    for (const symbol of symbols) {
        if (special.has(symbol) || next[symbol] !== undefined) continue;
        const replacement = paytableEntryForSymbol(generated, symbol);
        if (Object.keys(replacement).length > 0) {
            next[symbol] = replacement;
            changed = true;
        }
    }
    return assignIfChanged(blueprint, "paytable", next) || changed;
}

// ---- Bets ----

export function needsBetsFix(blueprint: Record<string, unknown>): boolean {
    if (blueprint.availableBets === undefined) return false;
    const bets = blueprint.availableBets;
    if (!Array.isArray(bets) || bets.length === 0) return true;
    if (!bets.every((bet) => typeof bet === "number" && Number.isFinite(bet) && bet > 0)) return true;
    return new Set(bets).size !== bets.length;
}

function fixBets(blueprint: Record<string, unknown>): boolean {
    if (!needsBetsFix(blueprint)) return false;
    const raw = Array.isArray(blueprint.availableBets) ? blueprint.availableBets : [];
    const valid = Array.from(new Set(raw.filter((bet): bet is number => typeof bet === "number" && Number.isFinite(bet) && bet > 0)));
    const next = valid.length > 0 ? [...valid].sort((left, right) => left - right) : randomBets();
    return assignIfChanged(blueprint, "availableBets", next);
}

// ---- Reels source ----

function reelCountForFix(blueprint: Record<string, unknown>): number {
    if (isPositiveInteger(blueprint.reels)) return blueprint.reels;
    for (const field of ["reelStrips", "reelStripGeneration", "reelSequences"] as const) {
        const source = blueprint[field];
        if (Array.isArray(source) && source.length > 0) return source.length;
    }
    return 5;
}

function rowsForFix(blueprint: Record<string, unknown>): number {
    return isPositiveInteger(blueprint.rows) ? blueprint.rows : 3;
}

function fixReelStripsSource(blueprint: Record<string, unknown>, symbols: string[]): boolean {
    const reels = reelCountForFix(blueprint);
    const rows = rowsForFix(blueprint);
    const known = new Set(symbols);
    const required = referencedSymbols(blueprint);
    const raw = Array.isArray(blueprint.reelStrips) ? blueprint.reelStrips : [];
    const strips = Array.from({length: reels}, (_, index) => {
        const source = Array.isArray(raw[index]) ? raw[index] : [];
        let strip = source.filter((symbol): symbol is string => typeof symbol === "string" && known.has(symbol));
        if (strip.length === 0) strip = [...symbols];
        for (const symbol of required) {
            if (!strip.includes(symbol)) strip.push(symbol);
        }
        const base = strip.slice();
        for (let cursor = 0; strip.length < rows; cursor += 1) {
            strip.push(base[cursor % base.length] as string);
        }
        return strip;
    });
    return assignIfChanged(blueprint, "reelStrips", strips);
}

function isValidExactSequenceEntry(entry: unknown, symbols: readonly string[]): boolean {
    if (!isRecord(entry) || entry.type !== "exact") return false;
    if (Object.keys(entry).some((key) => key !== "type" && key !== "symbols")) return false;
    if (!Array.isArray(entry.symbols) || entry.symbols.length === 0) return false;
    return entry.symbols.every((symbol) => typeof symbol === "string" && symbols.includes(symbol));
}

function isValidWeightedSequenceEntry(entry: unknown, symbols: readonly string[]): boolean {
    if (!isRecord(entry) || entry.type !== "weighted") return false;
    if (Object.keys(entry).some((key) => key !== "type" && key !== "variants")) return false;
    if (!Array.isArray(entry.variants) || entry.variants.length === 0) return false;
    let expectedLength: number | undefined;
    let hasPositiveWeight = false;
    const ids = new Set<string>();
    const sequences = new Set<string>();
    for (const variant of entry.variants) {
        if (!isRecord(variant)) return false;
        if (Object.keys(variant).some((key) => key !== "id" && key !== "symbols" && key !== "weight")) return false;
        if (typeof variant.id !== "string" || variant.id.trim().length === 0 || ids.has(variant.id)) return false;
        ids.add(variant.id);
        if (typeof variant.weight !== "number" || !Number.isFinite(variant.weight) || variant.weight < 0) return false;
        if (variant.weight > 0) hasPositiveWeight = true;
        if (!Array.isArray(variant.symbols) || variant.symbols.length === 0) return false;
        if (!variant.symbols.every((symbol) => typeof symbol === "string" && symbols.includes(symbol))) return false;
        if (expectedLength === undefined) expectedLength = variant.symbols.length;
        else if (variant.symbols.length !== expectedLength) return false;
        const key = JSON.stringify(variant.symbols);
        if (sequences.has(key)) return false;
        sequences.add(key);
    }
    return hasPositiveWeight;
}

function cleanWeightedVariants(rawVariants: unknown, symbols: readonly string[]):
    {id: string; weight: number; symbols: string[]}[] {
    if (!Array.isArray(rawVariants)) return [];
    const known = new Set(symbols);
    const usedIds = new Set<string>();
    const usedSequences = new Set<string>();
    let expectedLength: number | undefined;
    const variants: {id: string; weight: number; symbols: string[]}[] = [];
    rawVariants.forEach((raw, index) => {
        if (!isRecord(raw) || !Array.isArray(raw.symbols) || raw.symbols.length === 0) return;
        const sequence = raw.symbols.filter((symbol): symbol is string => typeof symbol === "string" && known.has(symbol));
        if (sequence.length === 0) return;
        if (expectedLength !== undefined && sequence.length !== expectedLength) return;
        const sequenceKey = JSON.stringify(sequence);
        if (usedSequences.has(sequenceKey)) return;
        let id = typeof raw.id === "string" && raw.id.trim().length > 0 ? raw.id : "";
        if (id.length === 0 || usedIds.has(id)) {
            let suffix = index + 1;
            let candidate = `variant-${suffix}`;
            while (usedIds.has(candidate)) {
                suffix += 1;
                candidate = `variant-${suffix}`;
            }
            id = candidate;
        }
        usedIds.add(id);
        usedSequences.add(sequenceKey);
        if (expectedLength === undefined) expectedLength = sequence.length;
        const weight = typeof raw.weight === "number" && Number.isFinite(raw.weight) && raw.weight >= 0 ? raw.weight : 1;
        variants.push({id, weight, symbols: sequence});
    });
    const first = variants[0];
    if (first !== undefined && !variants.some((variant) => variant.weight > 0)) {
        first.weight = 1;
    }
    return variants;
}

function cleanReelSequenceEntry(entry: unknown, symbols: readonly string[]): Record<string, unknown> {
    if (isValidExactSequenceEntry(entry, symbols) || isValidWeightedSequenceEntry(entry, symbols)) {
        return entry as Record<string, unknown>;
    }
    if (isRecord(entry)) {
        if (entry.type === "exact" || (entry.type !== "weighted" && Array.isArray(entry.symbols))) {
            if (Array.isArray(entry.symbols)) {
                const sequence = entry.symbols.filter((symbol): symbol is string => typeof symbol === "string" && symbols.includes(symbol));
                if (sequence.length > 0) return {type: "exact", symbols: sequence};
            }
        }
        if (entry.type === "weighted" || Array.isArray(entry.variants)) {
            const variants = cleanWeightedVariants(entry.variants, symbols);
            if (variants.length > 0) return {type: "weighted", variants};
        }
    }
    return {type: "exact", symbols: [...symbols]};
}

function fixReelSequencesSource(blueprint: Record<string, unknown>, symbols: string[]): boolean {
    const reels = reelCountForFix(blueprint);
    const raw = Array.isArray(blueprint.reelSequences) ? blueprint.reelSequences : [];
    const entries = Array.from({length: reels}, (_, index) => cleanReelSequenceEntry(raw[index], symbols));
    return assignIfChanged(blueprint, "reelSequences", entries);
}

function cleanGeneratedCounts(source: unknown, symbols: readonly string[]): Record<string, number> {
    const known = new Set(symbols);
    const counts: Record<string, number> = {};
    if (isRecord(source)) {
        for (const [symbol, value] of Object.entries(source)) {
            if (!known.has(symbol)) continue;
            counts[symbol] = typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : 1;
        }
    }
    const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
    if (Object.keys(counts).length === 0 || total === 0) {
        for (const symbol of symbols) counts[symbol] = 1;
    }
    return counts;
}

function cleanGeneratedWeights(source: unknown, symbols: readonly string[]): Record<string, number> {
    const known = new Set(symbols);
    const weights: Record<string, number> = {};
    if (isRecord(source)) {
        for (const [symbol, value] of Object.entries(source)) {
            if (!known.has(symbol)) continue;
            weights[symbol] = typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 1;
        }
    }
    if (Object.keys(weights).length === 0) {
        for (const symbol of symbols) weights[symbol] = 1;
    }
    return weights;
}

function cleanLockedPositions(
    source: unknown,
    length: number,
    symbols: readonly string[],
): Record<string, string> | undefined {
    if (!isRecord(source)) return undefined;
    const known = new Set(symbols);
    const cleaned: Record<string, string> = {};
    for (const [key, value] of Object.entries(source)) {
        const position = Number(key);
        if (!Number.isInteger(position) || position < 0 || position >= length) continue;
        if (typeof value !== "string" || !known.has(value)) continue;
        cleaned[String(position)] = value;
    }
    if (Object.keys(cleaned).length === 0 && Object.keys(source).length > 0) return undefined;
    return cleaned;
}

function cleanGeneratedEntry(source: Record<string, unknown>, symbols: readonly string[]): Record<string, unknown> {
    const next: Record<string, unknown> = {...source, type: "generated"};
    if (isRecord(source.symbolWeights)) {
        const weights = cleanGeneratedWeights(source.symbolWeights, symbols);
        next.symbolWeights = weights;
        Reflect.deleteProperty(next, "symbolCounts");
        if (!isPositiveInteger(next.length)) {
            const sum = Object.values(weights).reduce((total, weight) => total + weight, 0);
            next.length = Math.max(1, Math.round(sum));
        }
    } else {
        const counts = cleanGeneratedCounts(source.symbolCounts, symbols);
        next.symbolCounts = counts;
        Reflect.deleteProperty(next, "symbolWeights");
        if (!isPositiveInteger(next.length)) {
            next.length = Math.max(1, Object.values(counts).reduce((total, count) => total + count, 0));
        }
    }
    if (!(typeof next.seed === "number" && Number.isInteger(next.seed))) next.seed = 1;
    if (next.maxAttempts !== undefined && !isPositiveInteger(next.maxAttempts)) {
        Reflect.deleteProperty(next, "maxAttempts");
    }
    if (next.roundingPolicy !== undefined && !REEL_GENERATION_ROUNDING_POLICIES.includes(next.roundingPolicy as typeof REEL_GENERATION_ROUNDING_POLICIES[number])) {
        Reflect.deleteProperty(next, "roundingPolicy");
    }
    if (next.remainderTieBreakPolicy !== undefined && !REEL_GENERATION_TIE_BREAK_POLICIES.includes(next.remainderTieBreakPolicy as typeof REEL_GENERATION_TIE_BREAK_POLICIES[number])) {
        Reflect.deleteProperty(next, "remainderTieBreakPolicy");
    }
    if (next.constraints !== undefined && !Array.isArray(next.constraints)) {
        Reflect.deleteProperty(next, "constraints");
    }
    if (next.lockedPositions !== undefined) {
        const cleaned = cleanLockedPositions(next.lockedPositions, next.length as number, symbols);
        if (cleaned === undefined) Reflect.deleteProperty(next, "lockedPositions");
        else next.lockedPositions = cleaned;
    }
    return next;
}

function cleanLiteralEntry(source: Record<string, unknown> | undefined, symbols: readonly string[]): Record<string, unknown> {
    const known = new Set(symbols);
    const rawStrip = source !== undefined && Array.isArray(source.strip) ? source.strip : [];
    let strip = rawStrip.filter((symbol): symbol is string => typeof symbol === "string" && known.has(symbol));
    if (strip.length === 0) strip = [...symbols];
    return source === undefined ? {type: "literal", strip} : {...source, type: "literal", strip};
}

function fixReelStripGenerationSource(blueprint: Record<string, unknown>, symbols: string[]): boolean {
    const reels = reelCountForFix(blueprint);
    const required = referencedSymbols(blueprint);
    const raw = Array.isArray(blueprint.reelStripGeneration) ? blueprint.reelStripGeneration : [];
    const entries = Array.from({length: reels}, (_, index) => {
        const rawEntry = raw[index];
        if (isRecord(rawEntry) && rawEntry.type === "generated") return cleanGeneratedEntry(rawEntry, symbols);
        return cleanLiteralEntry(isRecord(rawEntry) ? rawEntry : undefined, symbols);
    });
    for (let index = 0; index < entries.length; index += 1) {
        const entry = entries[index];
        if (entry === undefined) continue;
        if (entry.type === "literal" && Array.isArray(entry.strip)) {
            const strip = entry.strip as string[];
            for (const symbol of required) {
                if (!strip.includes(symbol)) strip.push(symbol);
            }
            continue;
        }
        if (entry.type !== "generated") continue;
        if (isRecord(entry.symbolCounts)) {
            const counts = entry.symbolCounts as Record<string, number>;
            for (const symbol of required) counts[symbol] = Math.max(1, counts[symbol] ?? 0);
        } else if (isRecord(entry.symbolWeights)) {
            const weights = entry.symbolWeights as Record<string, number>;
            for (const symbol of required) {
                if (weights[symbol] === undefined) weights[symbol] = 1;
            }
        }
        const rawEntry = raw[index];
        if (isRecord(rawEntry) && isPositiveInteger(rawEntry.length)) continue;
        if (isRecord(entry.symbolCounts)) {
            const counts = entry.symbolCounts as Record<string, number>;
            entry.length = Math.max(1, Object.values(counts).reduce((total, count) => total + count, 0));
        } else if (isRecord(entry.symbolWeights)) {
            const weights = entry.symbolWeights as Record<string, number>;
            entry.length = Math.max(1, Math.round(Object.values(weights).reduce((total, weight) => total + weight, 0)));
        }
    }
    return assignIfChanged(blueprint, "reelStripGeneration", entries);
}

function fixSharedSymbolWeights(blueprint: Record<string, unknown>, symbols: string[]): boolean {
    const known = new Set(symbols);
    const source = isRecord(blueprint.symbolWeights) ? blueprint.symbolWeights : {};
    const next: Record<string, number> = {};
    for (const [symbol, weight] of Object.entries(source)) {
        if (!known.has(symbol)) continue;
        if (typeof weight === "number" && Number.isInteger(weight) && weight > 0) next[symbol] = weight;
        else if (typeof weight === "number" && Number.isFinite(weight) && weight > 0) next[symbol] = Math.max(1, Math.round(weight));
        else next[symbol] = 1;
    }
    if (Object.keys(next).length === 0) {
        for (const symbol of symbols) next[symbol] = 1;
    }
    for (const symbol of referencedSymbols(blueprint)) {
        if (next[symbol] === undefined) next[symbol] = 1;
    }
    return assignIfChanged(blueprint, "symbolWeights", next);
}

function fixReels(blueprint: Record<string, unknown>, symbols = cleanSymbols(blueprint)): boolean {
    if (symbols.length === 0) return false;
    let changed = false;
    if (blueprint.reelSequences !== undefined) {
        for (const key of ["reelStrips", "reelStripGeneration", "symbolWeights", "sequenceContext", "variantSampling"] as const) {
            if (blueprint[key] !== undefined) {
                Reflect.deleteProperty(blueprint, key);
                changed = true;
            }
        }
        return fixReelSequencesSource(blueprint, symbols) || changed;
    }
    if (blueprint.reelStrips !== undefined) {
        for (const key of ["reelStripGeneration", "symbolWeights"] as const) {
            if (blueprint[key] !== undefined) {
                Reflect.deleteProperty(blueprint, key);
                changed = true;
            }
        }
        return fixReelStripsSource(blueprint, symbols) || changed;
    }
    if (blueprint.reelStripGeneration !== undefined) {
        if (blueprint.symbolWeights !== undefined) {
            Reflect.deleteProperty(blueprint, "symbolWeights");
            changed = true;
        }
        return fixReelStripGenerationSource(blueprint, symbols) || changed;
    }
    if (blueprint.symbolWeights !== undefined) {
        return fixSharedSymbolWeights(blueprint, symbols) || changed;
    }
    return changed;
}

export function needsReelsFix(blueprint: Record<string, unknown>): boolean {
    const symbols = cleanSymbols(blueprint);
    if (symbols.length === 0) return false;
    return fixReels(JSON.parse(JSON.stringify(blueprint)) as Record<string, unknown>, symbols);
}

// ---- Public API ----

export function needsMissingFixForSection(blueprint: Record<string, unknown>, section: FixableBlueprintSection): boolean {
    switch (section) {
        case "basics":
            return needsBasicsFix(blueprint);
        case "layout":
            return needsLayoutFix(blueprint);
        case "symbols":
            return needsSymbolsFix(blueprint);
        case "reels":
            return needsReelsFix(blueprint);
        case "paytable":
            return needsPaytableFix(blueprint);
        case "bets":
            return needsBetsFix(blueprint);
    }
}

export function fixBlueprintMissingSection(blueprint: Record<string, unknown>, section: FixableBlueprintSection): boolean {
    switch (section) {
        case "basics":
            return fixBasics(blueprint);
        case "layout":
            return fixLayout(blueprint);
        case "symbols":
            return fixSymbols(blueprint);
        case "reels":
            return fixReels(blueprint);
        case "paytable": {
            let changed = false;
            if (cleanSymbols(blueprint).length === 0) changed = fixSymbols(blueprint) || changed;
            changed = fixPaytable(blueprint) || changed;
            return changed;
        }
        case "bets":
            return fixBets(blueprint);
    }
}

export function fixAllMissingBlueprintValues(blueprint: Record<string, unknown>): FixableBlueprintSection[] {
    const changed: FixableBlueprintSection[] = [];
    // Symbols before reels/paytable so generated ids are available to both sections immediately.
    for (const section of ["basics", "layout", "symbols", "reels", "paytable", "bets"] as const) {
        if (fixBlueprintMissingSection(blueprint, section)) changed.push(section);
    }
    return changed;
}

export function hasFixableMissingValues(blueprint: Record<string, unknown>): boolean {
    return FIXABLE_BLUEPRINT_SECTIONS.some((section) => needsMissingFixForSection(blueprint, section));
}

const AUTO_FIXABLE_ISSUE_CODES = new Set<string>([
    "blueprint-info-missing",
    "blueprint-reels-invalid",
    "blueprint-rows-invalid",
    "blueprint-winmodel-invalid-type",
    "blueprint-winmodel-invalid-minimumclustersize",
    "blueprint-winmodel-paylines-ignored",
    "blueprint-paylines-invalid",
    "blueprint-paylines-duplicate",
    "blueprint-paylines-required",
    "blueprint-payline-invalid",
    "blueprint-symbols-invalid",
    "blueprint-symbols-duplicate",
    "blueprint-wilds-invalid",
    "blueprint-wilds-duplicate",
    "blueprint-wilds-unknown-symbol",
    "blueprint-scatters-invalid",
    "blueprint-scatters-duplicate",
    "blueprint-scatters-unknown-symbol",
    "blueprint-wilds-scatters-overlap",
    "blueprint-reel-sequences-invalid",
    "blueprint-reelstrips-invalid",
    "blueprint-reelstrips-and-generation",
    "blueprint-reelstrips-and-weights",
    "blueprint-reelstrips-missing-symbol",
    "blueprint-reelstrip-invalid",
    "blueprint-reelstrip-too-short",
    "blueprint-reelstripgeneration-and-weights",
    "blueprint-reelstripgeneration-invalid",
    "blueprint-reelstripgeneration-invalid-entry",
    "blueprint-reelstripgeneration-invalid-entry-type",
    "blueprint-reelstripgeneration-invalid-literal",
    "blueprint-reelstripgeneration-invalid-length",
    "blueprint-reelstripgeneration-invalid-seed",
    "blueprint-reelstripgeneration-source-invalid",
    "blueprint-reelstripgeneration-invalid-symbolcounts",
    "blueprint-reelstripgeneration-invalid-symbolweights",
    "blueprint-reelstripgeneration-invalid-weight",
    "blueprint-reelstripgeneration-invalid-count",
    "blueprint-reelstripgeneration-invalid-lockedpositions",
    "blueprint-reelstripgeneration-invalid-lockedposition-index",
    "blueprint-reelstripgeneration-invalid-maxattempts",
    "blueprint-reelstripgeneration-invalid-roundingpolicy",
    "blueprint-reelstripgeneration-invalid-tiebreakpolicy",
    "blueprint-reelstripgeneration-invalid-constraints",
    "blueprint-reelstripgeneration-unknown-symbol",
    "blueprint-reelstripgeneration-missing-symbol",
    "blueprint-symbolweights-invalid",
    "blueprint-symbolweights-invalid-weight",
    "blueprint-symbolweights-unknown-symbol",
    "blueprint-symbolweights-missing-symbol",
    "blueprint-paytable-missing",
    "blueprint-paytable-empty",
    "blueprint-paytable-invalid-payouts",
    "blueprint-paytable-invalid-times",
    "blueprint-paytable-invalid-multiplier",
    "blueprint-paytable-unknown-symbol",
    "blueprint-paytable-wild-symbol",
    "blueprint-symbol-missing-payout",
    "blueprint-availablebets-invalid",
    "blueprint-availablebets-duplicate",
]);
const AUTO_FIXABLE_ISSUE_PREFIXES = ["blueprint-info-invalid-"] as const;

export function isAutoFixableIssueCode(code: string): boolean {
    return AUTO_FIXABLE_ISSUE_CODES.has(code) || AUTO_FIXABLE_ISSUE_PREFIXES.some((prefix) => code.startsWith(prefix));
}
