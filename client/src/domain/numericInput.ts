/**
 * Parse the text an author typed into a numeric field without letting the browser or a component
 * rewrite it into a different number first. Scientific notation is accepted as the number it means
 * (`1e3` is 1000), never as a concatenation of its digits (`13`). Correctly grouped thousands
 * separators are ignored so a pasted `1,000` keeps working; malformed grouping such as `1,2` is
 * rejected instead of silently becoming 12. Text, empty input, `NaN` and infinities stay invalid.
 */
export function parseNumericDraft(input: string): number | undefined {
    const trimmed = input.trim();
    if (trimmed.length === 0) {
        return undefined;
    }
    let text = trimmed;
    if (trimmed.includes(",")) {
        if (!/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d*)?(?:[eE][+-]?\d+)?$/.test(trimmed)) {
            return undefined;
        }
        text = trimmed.replace(/,/g, "");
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
