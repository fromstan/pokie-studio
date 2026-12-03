// The single place every catch normalizes an unknown thrown value to display text -- ported verbatim
// from the old dom.ts.
export function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

// A project switch aborts in-flight panel reads. The local server can still turn the resulting
// cancellation into a 500 whose body is this message, so callers should treat it as an expected
// aborted read rather than surfacing a transient panel error.
export function isAbortedRequestMessage(error: unknown): boolean {
    return /^(?:this |the )?operation was aborted\.?$|signal is aborted without reason/i.test(errorMessage(error).trim());
}
