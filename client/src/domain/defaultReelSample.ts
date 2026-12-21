import {ReelsSymbolsSequencesGenerator, SeededRandomNumberGenerator} from "@fromstan/pokie-core/browser";

/**
 * Deterministic illustrative strips for a design with no authored reel model. The built game seeds
 * its own default strips from the saved blueprint, so these stops are a stable sample for inspection,
 * not a byte-for-byte prediction of the built reels.
 */
export function defaultSampleStrips(
    symbols: readonly string[],
    wilds: readonly string[],
    scatters: readonly string[],
    reels: number,
): string[][] {
    if (symbols.length === 0) return [];
    const seed = `studio-default-preview:${reels}:${symbols.join("\u0000")}|${wilds.join("\u0000")}|${scatters.join("\u0000")}`;
    return new ReelsSymbolsSequencesGenerator<string>(new SeededRandomNumberGenerator(seed))
        .generate(reels, [...symbols], [...wilds], [...scatters])
        .map((strip) => strip.toArray());
}
