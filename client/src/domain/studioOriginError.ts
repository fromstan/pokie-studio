// The Studio server deliberately rejects state-changing API calls whose browser Origin does not name
// the same local HTTP listener. The public HTTPS tunnel is useful for looking at a design, but its
// Origin is https://..., so validation, saves and previews are blocked before they inspect the draft.
// Keep this detection in one place so every panel can explain the address instead of blaming the game.
const STUDIO_ORIGIN_ERROR = /Studio API requests must come from the same Studio origin|Studio API requests with Origin must identify the same Studio origin|Remote Studio API writes require an explicitly trusted Studio origin|Remote Studio API writes require a same-origin Origin header/i;

export const STUDIO_ORIGIN_ERROR_MESSAGE = "This Studio address can't run design actions.";

export const STUDIO_ORIGIN_ERROR_HELP =
    "You are viewing Studio through a secure tunnel, so its local project API is protecting itself. " +
    "Open the local address printed in the Studio terminal (for example http://127.0.0.1:18082), or " +
    "use an SSH tunnel to that address. Saving, validation, the model preview and exact math work there.";

export function isStudioOriginError(message: string | undefined): boolean {
    return message !== undefined && STUDIO_ORIGIN_ERROR.test(message);
}
