import type {StudioProjectCapability} from "../api/types.js";
import type {ProjectHeaderView} from "./interpret/ProjectDashboard.js";

/**
 * Deployment-target/mode discovery belongs to the Build/Export workflow. A project that cannot reach
 * that tab (for example a canonical WASM artifact) must not have Home prefetch `/deployment/targets`
 * or `/deployment/build-modes`: the server correctly rejects both, and the failed requests only add
 * console noise for a workflow the UI never offers.
 */
export function shouldPrefetchDeployment(
    header: ProjectHeaderView,
    buildExportCapabilities: readonly StudioProjectCapability[],
): boolean {
    if (header.status !== "loaded" && header.status !== "outcome-source" && header.status !== "artifact") {
        return false;
    }
    return buildExportCapabilities.some((capability) => header.capabilities.includes(capability));
}
