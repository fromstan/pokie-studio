// A real filesystem path is already bounded by the platform (typically 4096 bytes on Linux), and a
// user-selected Studio project path is far shorter in practice. Rejecting absurdly long strings before
// any realpath/stat call keeps a 10 MiB request from turning into an ENAMETOOLONG 500 whose error text
// echoes the entire input back to the caller.
export const MAX_STUDIO_PATH_LENGTH = 4096;

export function assertStudioPathLength(value: string, field: string): void {
    if (value.includes("\0")) {
        throw new Error(`"${field}" must not contain NUL characters.`);
    }
    if (value.length > MAX_STUDIO_PATH_LENGTH) {
        throw new Error(`"${field}" must be at most ${MAX_STUDIO_PATH_LENGTH} characters.`);
    }
}
