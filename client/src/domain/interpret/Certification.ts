import type {
    CertificationPackIndex,
    StudioCertificationBuildView,
    StudioCertificationSourceValidateView,
    StudioJobView,
    ValidationIssue,
} from "../../api/types";

// Pure view-model transforms for the Certification tab -- same role as OutcomeLibraries.ts's own
// describe*/isStale* functions. Every hash/metric shown by this tab is exactly what
// CertificationPackBuilder/CertificationPackValidator already computed server-side
// -- nothing here recomputes a hash, samples a round, or re-derives an outcome's own analysis; these
// functions only add idle/loading/network-error states around the server's own DTOs and turn
// already-computed data into plain-language labels.

export type CertificationSourceValidateRequestView =
    | {status: "idle"}
    | {status: "loading"}
    | {status: "network-error"; message: string}
    | StudioCertificationSourceValidateView;

export function describeCertificationSourceValidateResult(result: StudioCertificationSourceValidateView): CertificationSourceValidateRequestView {
    return result;
}

// "network-error" (a thrown fetch failure) is kept distinct from StudioCertificationBuildView's own
// domain-level "error" status (a diagnosable build failure, with issues) -- both can't share the
// literal "error" without colliding in this union's own discriminant.
export type CertificationBuildRequestView =
    | {status: "idle"}
    | {status: "loading"}
    | {status: "network-error"; message: string}
    | StudioCertificationBuildView;

export function describeCertificationBuildResult(result: StudioCertificationBuildView): CertificationBuildRequestView {
    return result;
}

export type RestoredCertificationBuild = {
    libraryDir: string;
    outDir: string;
    modes: {modeName: string; seed: string; sampleCount: number}[];
    build: Extract<CertificationBuildRequestView, {status: "ok"}>;
};

function isCertificationModeInput(value: unknown): value is {modeName: string; seed: string; sampleCount: number} {
    if (typeof value !== "object" || value === null) return false;
    const record = value as Record<string, unknown>;
    return typeof record.modeName === "string" && typeof record.seed === "string" && typeof record.sampleCount === "number";
}

function stringRecord(value: unknown): Record<string, string> | undefined {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
    const entries = Object.entries(value);
    return entries.every(([, entry]) => typeof entry === "string")
        ? Object.fromEntries(entries) as Record<string, string>
        : undefined;
}

// A completed certification job is durable server history, while the Certification tab itself only
// restores its form fields after a reload or project switch. Rebuild the Inspect/Export view from the
// job's retained provenance so a built evidence pack does not become unreachable until it is rebuilt.
export function describeCompletedCertificationBuild(job: StudioJobView | undefined): RestoredCertificationBuild | undefined {
    if (job === undefined || job.operation !== "certification-build" || job.status !== "completed") return undefined;
    const libraryDir = typeof job.request.libraryDir === "string" ? job.request.libraryDir : undefined;
    const outDir = typeof job.request.outDir === "string" ? job.request.outDir : undefined;
    const provenance = job.result?.provenance;
    const index = provenance?.index as CertificationPackIndex | undefined;
    if (libraryDir === undefined || outDir === undefined || index === undefined || !Array.isArray(index.modes) || typeof index.evidenceContentHash !== "string") {
        return undefined;
    }
    const requestedModes = Array.isArray(job.request.modes)
        ? job.request.modes.filter(isCertificationModeInput)
        : [];
    const modes = requestedModes.length > 0
        ? requestedModes
        : index.modes.map((mode) => ({modeName: mode.modeName, seed: mode.sampleSeed, sampleCount: mode.sampleCount}));
    const files = (job.result?.outputs ?? []).flatMap((output) => typeof output.path === "string" ? [output.path] : []);
    const fileHashes = stringRecord(provenance?.fileHashes);
    return {
        libraryDir,
        outDir,
        modes,
        build: {
            status: "ok",
            index,
            files,
            ...(fileHashes === undefined ? {} : {fileHashes}),
            warnings: [],
        },
    };
}

// Every outcome a Validate/Build step can end up in, in the language a non-technical user would
// recognize -- never re-validating anything, only reading whether the response's own errors/warnings
// (already computed server-side) are non-empty. "partial" means "succeeded, but with warnings worth
// reviewing" -- never a blocker; "invalid" means the step produced no usable result at all.
export type CertificationOutcome = "success" | "partial" | "invalid";

export function describeCertificationOutcome(view: {errors: readonly ValidationIssue[]; warnings: readonly ValidationIssue[]}): CertificationOutcome {
    if (view.errors.length > 0) {
        return "invalid";
    }
    if (view.warnings.length > 0) {
        return "partial";
    }
    return "success";
}

function stripTrailingSeparators(value: string): string {
    const trimmed = value.trim();
    if (trimmed === "/" || /^[A-Za-z]:[\\/]?$/.test(trimmed)) return trimmed;
    return trimmed.replace(/[\\/]+$/, "");
}

function isAbsolutePath(value: string): boolean {
    return /^(?:[A-Za-z]:[\\/]|[\\/])/.test(value.trim());
}

// An outcome-library project's own root is the source bundle. Certification's pack writer refuses
// overlapping source/output paths, so the default project-relative "certification" folder would land
// inside the source. Detect that case and offer a sibling folder outside the bundle instead.
export function certificationSourceIsProjectRoot(source: string, projectRoot: string | undefined): boolean {
    if (projectRoot === undefined) return false;
    const normalizedSource = stripTrailingSeparators(source).replace(/\\/g, "/");
    if (normalizedSource === ".") return true;
    if (normalizedSource.length === 0) return false;
    return normalizedSource === stripTrailingSeparators(projectRoot).replace(/\\/g, "/");
}

export function defaultCertificationOutputDirectory(source: string, currentOutDir: string, projectRoot: string | undefined): string | undefined {
    if (!certificationSourceIsProjectRoot(source, projectRoot)) return undefined;
    const outDir = currentOutDir.trim();
    if (isAbsolutePath(outDir) || outDir === ".." || /^\.\.[\\/]/.test(outDir)) return undefined;
    const root = stripTrailingSeparators(projectRoot!);
    const lastSeparator = Math.max(root.lastIndexOf("/"), root.lastIndexOf("\\"));
    if (lastSeparator < 0) return undefined;
    const separator = root.includes("\\") && !root.includes("/") ? "\\" : "/";
    return `${root.slice(0, lastSeparator)}${separator}certification`;
}

// A one-line, plain-language summary of a built certification/evidence bundle's own recorded identity
// -- purely a human-readable restatement of fields the manifest already carries.
export function describeCertificationProvenanceSummary(index: CertificationPackIndex): string {
    const modeCount = index.modes.length;
    return (
        `Certification evidence for ${index.game.name} v${index.game.version}, ` +
        `built from ${modeCount} mode${modeCount === 1 ? "" : "s"} of the source outcome-library bundle ` +
        `(pokie v${index.pokieVersion}). Evidence hash ${index.evidenceContentHash}. ` +
        `Model coverage: ${index.pack?.support.coverage ?? "unavailable"}. Certification-ready preparation only; integrity verification is not regulatory approval, independent RNG certification or compliance sign-off.`
    );
}
