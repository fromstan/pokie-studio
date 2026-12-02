import {validateRepositoryCommand, validateSessionCommand, type SessionCommand} from "@fromstan/pokie-core";
export type PlaySpinRequestInput = {bet?: unknown; mode?: unknown; requestId?: unknown; delivery?: unknown; roundId?: unknown; continuation?: unknown; maxSubrounds?: unknown; expectedVersion?: unknown; expectedSessionVersion?: unknown};

export type ValidatedPlaySpinRequest = Omit<SessionCommand, "kind"> & {requestId?: string; expectedVersion?: number};

// A Play spin accepts only the two choices the game's live session can apply immediately before
// evaluating this exact round.  The session/SpinCommandHandler remains the authority for whether a
// supplied value is actually available; this boundary only rejects malformed wire input.
export function validatePlaySpinRequest(input: PlaySpinRequestInput): ValidatedPlaySpinRequest {
    const {bet, mode} = input;
    // `expectedSessionVersion` belongs to the stateless HTTP serve API. Studio Play owns one live
    // in-process session and has no versioned store to compare against, so silently ignoring the
    // field (or leaking the core's unknown-field execution error) would be worse than rejecting it.
    if (input.expectedSessionVersion !== undefined) {
        throw new Error('"expectedSessionVersion" is not supported by Studio Play; omit it.');
    }
    if (bet !== undefined && (typeof bet !== "number" || !Number.isFinite(bet))) {
        throw new Error('"bet" must be a finite number when given.');
    }
    if (mode !== undefined && (typeof mode !== "string" || mode.trim().length === 0)) {
        throw new Error('"mode" must be a non-empty string when given.');
    }
    const invalid = validateSessionCommand({kind: "spin", ...input}) ?? validateRepositoryCommand({sessionId: "play", ...input});
    if (invalid) throw new Error(invalid);
    return input as ValidatedPlaySpinRequest;
}
