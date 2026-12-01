import path from "path";
import {resolveProjectDirectory, type ResolveProjectDirectoryResult} from "@fromstan/pokie-core";

export const DEPLOYMENT_OUTPUT_DIRNAME = "deployment";
export const LOCAL_JSON_TARGET_DIRNAME = "local-json-example";

// The local JSON target is the only deployment target Studio itself registers, and its destination
// is fixed beneath the project. Resolve it with the same lexical-plus-realpath containment check every
// other project-scoped write target uses: a checked-in `deployment` symlink must not let a deploy write
// outside the project it belongs to. Unlike a user-picked outDir, this path is never allowed to leave
// the project root at all.
export function resolveDeploymentOutputDirectory(
    projectRoot: string,
    realpath?: (resolvedPath: string) => string,
): ResolveProjectDirectoryResult {
    return resolveProjectDirectory(projectRoot, path.join(DEPLOYMENT_OUTPUT_DIRNAME, LOCAL_JSON_TARGET_DIRNAME), realpath);
}
