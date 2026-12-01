export type ParsedWasmCheckpoint =
    | {readonly status: "ok"; readonly value: Record<string, unknown>}
    | {readonly status: "error"; readonly message: string};

/**
 * The checkpoint must be a JSON object, not merely parseable JSON. A null/array/number checkpoint is
 * not a state this WASM build can restore; rejecting it here keeps the server's capability diagnostic
 * (which mentions runtime.serialize) for a genuinely unsupported artifact instead of a malformed paste.
 */
export function parseWasmCheckpoint(text: string): ParsedWasmCheckpoint {
    try {
        const value: unknown = JSON.parse(text);
        if (typeof value !== "object" || value === null || Array.isArray(value)) {
            return {
                status: "error",
                message: "Checkpoint JSON must be an object from this WASM build. The current session is preserved after a rejected restore.",
            };
        }
        return {status: "ok", value: value as Record<string, unknown>};
    } catch {
        return {
            status: "error",
            message: "Supply valid checkpoint JSON. The current session is preserved after a rejected restore.",
        };
    }
}
