export type BlueprintValidationRequestInput = {blueprint?: unknown; requestId?: unknown};

export type ValidatedBlueprintValidationRequest = {blueprint: unknown; requestId?: string};

// The one place a POST /api/home/blueprints/validate body is turned into a trusted request — throws a
// plain, client-safe Error (StudioServer catches this and maps it to 400) when `blueprint` is missing or
// is not a JSON object; the blueprint's own required fields remain GameBlueprintValidator's job. Every
// endpoint sharing this validator (validate, game-model-preview, reel-strip preview, math preview) must
// reject null/arrays at the same boundary instead of leaking a projector's TypeError.
export function validateBlueprintValidationRequest(input: BlueprintValidationRequestInput): ValidatedBlueprintValidationRequest {
    if (input.blueprint === undefined) {
        throw new Error('"blueprint" is required.');
    }
    if (typeof input.blueprint !== "object" || input.blueprint === null || Array.isArray(input.blueprint)) {
        throw new Error('"blueprint" must be a JSON object.');
    }
    if (input.requestId !== undefined && (typeof input.requestId !== "string" || input.requestId.trim().length === 0)) {
        throw new Error('"requestId" must be a non-empty string when present.');
    }
    return {blueprint: input.blueprint, ...(input.requestId === undefined ? {} : {requestId: input.requestId})};
}
