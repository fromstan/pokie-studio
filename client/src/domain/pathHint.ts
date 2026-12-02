/**
 * Which directory a PathInput's "resolves to" hint should be resolved against.
 *
 * Destination fields are resolved by the server relative to its own working directory, so the hint
 * must use that same base. The server's browse endpoint understands "." as its current process
 * directory (it calls path.resolve(base)); leaving the base blank instead resolves against Studio's
 * installed client directory, which is not where a relative output path is written.
 *
 * Project-scoped fields pass their project root explicitly and keep using it.
 */
export function resolvePathHintBase(pathPurpose: "existing" | "destination", relevantDirectory?: string): string | undefined {
    const explicitBase = relevantDirectory?.trim();
    if (explicitBase !== undefined && explicitBase.length > 0) {
        return explicitBase;
    }
    return pathPurpose === "destination" ? "." : undefined;
}
