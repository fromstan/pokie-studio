// POST /api/project/outcome-source/sample reads the selected mode's own index directly from the
// outcome-library folder. A mode that was removed (or a source rewritten underneath Studio) makes
// that read throw a raw ENOENT/JSON.parse error; the route still has to answer with a client-safe
// message instead of letting the transport turn a stale selector into a 500.
export function describeOutcomeSourceSampleError(modeName: string, error: unknown): string {
    const code = typeof error === "object" && error !== null && "code" in error ? (error as {code?: unknown}).code : undefined;
    const message = error instanceof Error ? error.message : String(error);
    if (code === "ENOENT" && message.includes(`index_${modeName}.json`)) {
        return `Mode "${modeName}" is no longer available in this outcome library. Reopen the project to refresh its available modes.`;
    }
    return `Could not draw an outcome from this outcome library: ${message}`;
}
