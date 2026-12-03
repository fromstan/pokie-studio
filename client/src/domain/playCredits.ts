export type PlayCreditAction = "spin" | "scenario";

export type PlayCreditShortfall = {
    requiredCredits: number;
    message: string;
};

// A scenario search always attempts at least one paid spin and, when it does not match, immediately
// attempts the next one. A balance that can fund only a single attempt can therefore never complete a
// search honestly; it would be blocked by the server on the next attempt. Treat "at least two paid
// spins" as the preflight minimum so the button explains the shortfall instead of starting a search
// that is guaranteed to stop early.
const SCENARIO_MINIMUM_ATTEMPTS = 2;

function formatCredits(value: number): string {
    return value.toLocaleString("en-US", {minimumFractionDigits: 2, maximumFractionDigits: 2});
}

/**
 * Preflight a Play action against the session's real credits. Returns undefined when the action can
 * start (or when the session does not expose enough information to judge), otherwise the amount the
 * session would need and an actionable message.
 */
export function getPlayCreditShortfall(
    credits: number | undefined,
    bet: number | undefined,
    action: PlayCreditAction,
    modeCostMultiplier = 1,
): PlayCreditShortfall | undefined {
    if (credits === undefined || bet === undefined) {
        return undefined;
    }
    if (!Number.isFinite(credits) || !Number.isFinite(bet) || credits < 0 || bet <= 0) {
        return undefined;
    }
    // A buy-feature or ante mode can charge more than the visible base bet. Preflight the actual entry
    // cost, not just the bet chip, or the UI offers a spin the server must reject.
    const multiplier = Number.isFinite(modeCostMultiplier) && modeCostMultiplier > 0 ? modeCostMultiplier : 1;
    const entryCost = bet * multiplier;
    const attempts = action === "scenario" ? SCENARIO_MINIMUM_ATTEMPTS : 1;
    const requiredCredits = entryCost * attempts;
    if (credits >= requiredCredits) {
        return undefined;
    }
    if (action === "scenario") {
        return {
            requiredCredits,
            message: multiplier === 1
                ? `Not enough Play credits for a scenario search. A search needs at least ${attempts} paid spins at the selected bet (${formatCredits(requiredCredits)} credits), and this session has ${formatCredits(credits)}. Reset Play with more starting credits before searching.`
                : `Not enough Play credits for a scenario search. A search needs at least ${attempts} paid spins at the selected bet in this ${multiplier}× mode (${formatCredits(requiredCredits)} credits), and this session has ${formatCredits(credits)}. Reset Play with more starting credits before searching.`,
        };
    }
    return {
        requiredCredits,
        message: multiplier === 1
            ? `Not enough Play credits for this spin. The selected bet is ${formatCredits(bet)} credits, and this session has ${formatCredits(credits)}. Reset Play with more starting credits.`
            : `Not enough Play credits for this spin. The selected ${formatCredits(bet)} bet in this ${multiplier}× mode costs ${formatCredits(requiredCredits)} credits, and this session has ${formatCredits(credits)}. Reset Play with more starting credits.`,
    };
}
