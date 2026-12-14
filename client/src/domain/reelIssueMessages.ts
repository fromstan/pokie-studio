// The core validator reports issues with JSON paths because it serves both the editor and CLI.
// The Reels workspace shows the same facts in author-facing language instead of raw paths and
// technical field names, while retaining the original wording for anything this helper doesn't know.
function cleanRest(rest: string): string {
    return rest
        .replace(/must be a non-negative integer\.?/i, "must be a whole number of 0 or more.")
        .replace(/must be a positive integer\.?/i, "must be a positive whole number.")
        .replace(/must be a positive, finite number\.?/i, "must be a positive number.")
        .replace(/must be an integer\.?/i, "must be a whole number.");
}

function formatSequenceError(index: number, rest: string): string {
    const reel = index + 1;
    if (rest.startsWith(".variants: expected a nonempty variant array")) return `Reel ${reel}: add at least one weighted variant.`;
    if (rest.startsWith(".symbols: expected a nonempty exact array of known symbols")) {
        return `Reel ${reel}: add at least one known symbol to the exact sequence.`;
    }
    if (rest.startsWith(".type: expected exact or weighted")) return `Reel ${reel}: choose Exact or Weighted.`;
    const variantMatch = /^\.variants\[(\d+)\](?:\.[^:]+)?:\s*(.*)$/.exec(rest);
    if (variantMatch) return `Reel ${reel}, variant ${Number(variantMatch[1]) + 1}: ${cleanRest(variantMatch[2] ?? "")}`;
    const cleaned = rest.replace(/^\./, "").replace(/^variants\[(\d+)\]/g, (_, raw: string) => `variant ${Number(raw) + 1}`);
    return `Reel ${reel}: ${cleaned.replace(/:/g, " —")}`;
}

export function describeReelIssue(message: string): string {
    const sequence = /^reelSequences\[(\d+)\](.*)$/.exec(message);
    if (sequence) return formatSequenceError(Number(sequence[1]), sequence[2] ?? "");
    if (message === "reelSequences: expected exactly one definition per reel.") return "Add one sequence definition per reel.";
    if (message.startsWith("reelSequences: reels must be a positive integer")) return "Set the number of reels to a positive whole number.";
    if (message.startsWith("reelSequences: rows must be a positive integer")) return "Set the rows per reel to a positive whole number.";
    if (message.startsWith("reelSequences: exactly one reel source is allowed")) return "Choose only one reel source.";
    if (message.startsWith("reelSequences: ")) return `Whole sequences: ${message.slice("reelSequences: ".length)}`;

    const generated = /^"reelStripGeneration\[(\d+)\](?:\.([^"]+))?" (.*)$/.exec(message);
    if (generated) {
        const reel = Number(generated[1]) + 1;
        const field = generated[2] ?? "";
        const rest = generated[3] ?? "";
        if (field === "strip") return `Reel ${reel}: add at least one known symbol to its literal strip.`;
        if (field === "length") return `Reel ${reel}: length must be a positive whole number.`;
        if (field === "seed") return `Reel ${reel}: seed must be a whole number.`;
        if (field === "type") return `Reel ${reel}: choose Literal or Generated.`;
        const counts = /^symbolCounts\.(.+)$/.exec(field);
        if (counts) return `Reel ${reel}: count for ${counts[1]} ${cleanRest(rest)}`;
        if (field === "symbolCounts") return `Reel ${reel}: counts must contain at least one symbol.`;
        const weights = /^symbolWeights\.(.+)$/.exec(field);
        if (weights) return `Reel ${reel}: weight for ${weights[1]} ${cleanRest(rest)}`;
        if (field === "symbolWeights") return `Reel ${reel}: weights ${cleanRest(rest)}`;
        if (field === "maxAttempts") return `Reel ${reel}: max attempts ${cleanRest(rest)}`;
        if (field.startsWith("lockedPositions")) return `Reel ${reel}: locked positions ${cleanRest(rest)}`;
        if (field.startsWith("constraints")) return `Reel ${reel}: rules ${cleanRest(rest)}`;
        return `Reel ${reel}${field.length > 0 ? ` (${field})` : ""}: ${cleanRest(rest)}`;
    }
    if (message.startsWith('"reelStripGeneration" ')) return `Per-reel modeler: ${message.slice('"reelStripGeneration" '.length)}`;

    const literal = /^"reelStrips\[(\d+)\]" (.*)$/.exec(message);
    if (literal) {
        const reel = Number(literal[1]) + 1;
        const rest = literal[2] ?? "";
        if (rest.startsWith("must be a non-empty array")) return `Reel ${reel}: add at least one known symbol.`;
        return `Reel ${reel}: ${rest}`;
    }
    if (message.startsWith('"reelStrips" ')) return `Manual reel strips: ${message.slice('"reelStrips" '.length)}`;

    const weight = /^"symbolWeights\.([^"]+)" (.*)$/.exec(message);
    if (weight) return `Symbol ${weight[1]}: weight ${cleanRest(weight[2] ?? "")}`;
    if (message.startsWith('"symbolWeights" ')) return `Symbol weights: ${message.slice('"symbolWeights" '.length)}`;
    return message;
}
