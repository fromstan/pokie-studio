// Home discovers the active Project by reading /api/context. A registry-only operation such as
// Relocate can change that server-owned root without navigating, so the Project-operations card needs
// an explicit refresh signal rather than waiting for a full page reload.
export const PROJECT_CONTEXT_CHANGED_EVENT = "pokie:project-context-changed";
