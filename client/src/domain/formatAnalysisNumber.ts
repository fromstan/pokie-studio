// Preserve ordinary fixed-decimal output, but keep nonzero metrics/deltas visible below its resolution.
// Exact analysis can overflow to Infinity while still reporting a finite RTP (for example after an
// extreme authored payout); JSON transports such a value as null. Treat a missing/non-finite metric as
// unavailable rather than letting a formatting call crash the whole project page.
export function formatAnalysisNumber(value: number | null | undefined, decimals: number): string {
    if (value === null || value === undefined || !Number.isFinite(value)) return "—";
    const fixed = value.toFixed(decimals);
    return value !== 0 && Number(fixed) === 0 ? value.toExponential(decimals) : fixed;
}
