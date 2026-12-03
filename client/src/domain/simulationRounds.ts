import {parseNumericDraft} from "./numericInput";

// Keep this value aligned with @fromstan/pokie-cli/server/simulation/StudioSimulationLimits.
// The client cannot import the server package into the browser bundle; this is a single
// numeric contract, not duplicated server behavior.
export const MAX_STUDIO_SIMULATION_ROUNDS = 10_000_000;

export function getSimulationRoundsError(rounds: unknown): string | null {
    if (typeof rounds === "number" && Number.isInteger(rounds) && rounds >= 1 && rounds <= MAX_STUDIO_SIMULATION_ROUNDS) {
        return null;
    }
    return `Plays must be a positive integer between 1 and ${MAX_STUDIO_SIMULATION_ROUNDS.toLocaleString("en-US")}.`;
}

/**
 * Parse a spin budget from the field's exact text. Scientific notation means what it says: `1e3` is
 * 1000, not the 13 a sanitizing number input used to produce by dropping the `e`. Non-integer or
 * out-of-range values stay rejected rather than being rounded or clamped silently.
 */
export function parseSimulationRoundsInput(input: string): {value: number} | {error: string} {
    const parsed = parseNumericDraft(input);
    if (parsed === undefined) {
        return {error: getSimulationRoundsError(undefined) ?? "Enter a whole number of spins."};
    }
    const error = getSimulationRoundsError(parsed);
    return error === null ? {value: parsed} : {error};
}
