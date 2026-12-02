/**
 * Parse the text an author typed into a numeric field without letting the browser or a component
 * rewrite it into a different number first. Scientific notation is accepted as the number it means
 * (`1e3` is 1000), never as a concatenation of its digits (`13`). Thousands separators are ignored so
 * a pasted `1,000` keeps working, while text, empty input, `NaN` and infinities stay invalid.
 */
export function parseNumericDraft(input: string): number | undefined {
    const text = input.trim().replace(/,/g, "");
    if (text.length === 0) {
        return undefined;
    }
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) {
        return undefined;
    }
    const parsed = Number(text);
    return Number.isFinite(parsed) ? parsed : undefined;
}

/** Bet amounts and other strictly positive design values. */
export function getPositiveDesignNumberError(value: number, label = "value"): string | undefined {
    if (!Number.isFinite(value) || value <= 0) {
        return `Enter a ${label} greater than 0.`;
    }
    return undefined;
}
