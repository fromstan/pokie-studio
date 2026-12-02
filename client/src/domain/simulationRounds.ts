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
