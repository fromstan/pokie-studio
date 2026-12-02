import {parseNumericDraft} from "./numericInput";

// Keep this value aligned with @fromstan/pokie-cli/server/replay/StudioReplayLimits. Studio replays a
// target round by playing a fresh session forward, so the server puts a safe ceiling on one request.
// The client needs the same contract to reject an impossible target before loading or running it.
export const MAX_STUDIO_REPLAY_ROUND = 100_000;

export function getReplayRoundError(round: unknown): string | null {
    if (typeof round === "number" && Number.isInteger(round) && round >= 1 && round <= MAX_STUDIO_REPLAY_ROUND) {
        return null;
    }
    return `Round must be a whole number between 1 and ${MAX_STUDIO_REPLAY_ROUND.toLocaleString("en-US")}.`;
}

/**
 * Parse one target-round draft the way the simulation budget is parsed: the exact text decides, so a
 * fractional, negative, empty or scientific-notation value is either understood or rejected visibly
 * instead of being silently sanitized by a number input.
 */
export function parseReplayRoundInput(input: string): {value: number} | {error: string} {
    const parsed = parseNumericDraft(input);
    if (parsed === undefined) {
        return {error: getReplayRoundError(undefined) ?? "Enter a whole round number."};
    }
    const error = getReplayRoundError(parsed);
    return error === null ? {value: parsed} : {error};
}
