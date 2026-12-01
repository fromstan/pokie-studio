// Studio-local copy of the generic recursive freeze helper. Studio owns this file so core does not
// need a Studio-specific public entry point.
export function deepFreeze<T>(value: T): T {
    if (value === null || (typeof value !== "object" && typeof value !== "function") || Object.isFrozen(value)) {
        return value;
    }
    Object.freeze(value);
    for (const key of Reflect.ownKeys(value as object)) {
        deepFreeze((value as Record<PropertyKey, unknown>)[key]);
    }
    return value;
}
