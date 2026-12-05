// POKIE's package export map does not expose the name generator on its own, and importing the
// package root would pull its server-only modules into the browser bundle. This one module and its
// transitive imports are pure and browser-safe.
import {SlotGameNameGenerator} from "../../../node_modules/@fromstan/pokie-core/dist/esm/generated/SlotGameNameGenerator.js";

const nameGenerator = new SlotGameNameGenerator();

// A compact Latin transliteration for the names people actually type in Studio. Without it, a
// Cyrillic display name would derive an empty id even though the name itself is perfectly valid.

const CYRILLIC_TO_LATIN: Readonly<Record<string, string>> = {
    а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z",
    і: "i", ї: "yi", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p",
    р: "r", с: "s", т: "t", у: "u", ў: "u", ф: "f", х: "kh", ц: "ts", ч: "ch",
    ш: "sh", щ: "shch", ы: "y", ь: "", э: "e", ъ: "", ю: "yu", я: "ya",
    є: "ye", ґ: "g",
};

/** A stable, URL/file-safe key for a display name. Empty when the name has no usable letters or digits. */
export function deriveGameIdFromName(name: string): string {
    const normalized = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const transliterated = [...normalized].map((character) => CYRILLIC_TO_LATIN[character] ?? character).join("");
    return transliterated.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** Reuse POKIE's own themed slot-name generator instead of maintaining a second vocabulary. */
export function createRandomGameName(): string {
    return nameGenerator.generate().title;
}
