/**
 * A running Blueprint math snapshot is server-owned, but its job id must survive tab navigation,
 * reloads and the editor's own unmount. This small browser-side record is the shared identity Home
 * and the project navigation use to render the activity spinner.
 */
const STORAGE_KEY = "pokie-studio:math-snapshot-job:v1";
const EVENT = "pokie:math-snapshot-activity";
const MAX_AGE_MS = 30 * 60 * 1000;

export type MathSnapshotActivity = {
    jobId: string;
    blueprintContent: string;
    projectRoot?: string;
    savedAt: number;
};

export function readMathSnapshotActivity(): MathSnapshotActivity | undefined {
    try {
        const raw = window.sessionStorage.getItem(STORAGE_KEY);
        if (raw === null) return undefined;
        const value = JSON.parse(raw) as Partial<MathSnapshotActivity> | null;
        if (value === null || typeof value !== "object"
            || typeof value.jobId !== "string"
            || typeof value.blueprintContent !== "string"
            || typeof value.savedAt !== "number"
            || Date.now() - value.savedAt > MAX_AGE_MS) {
            clearMathSnapshotActivity();
            return undefined;
        }
        return {
            jobId: value.jobId,
            blueprintContent: value.blueprintContent,
            ...(typeof value.projectRoot === "string" ? {projectRoot: value.projectRoot} : {}),
            savedAt: value.savedAt,
        };
    } catch {
        return undefined;
    }
}

export function saveMathSnapshotActivity(jobId: string, blueprintContent: string, projectRoot?: string): void {
    try {
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
            jobId,
            blueprintContent,
            ...(projectRoot === undefined ? {} : {projectRoot}),
            savedAt: Date.now(),
        } satisfies MathSnapshotActivity));
        window.dispatchEvent(new Event(EVENT));
    } catch {
        // Storage unavailable: the editor still polls while mounted; only cross-page activity is lost.
    }
}

/** Clear only the given job's record so a late completion cannot erase a newer calculation. */
export function clearMathSnapshotActivity(jobId?: string): void {
    try {
        if (jobId !== undefined) {
            const raw = window.sessionStorage.getItem(STORAGE_KEY);
            const current = raw === null ? undefined : JSON.parse(raw) as {jobId?: unknown} | undefined;
            if (current?.jobId !== jobId) return;
        }
        window.sessionStorage.removeItem(STORAGE_KEY);
        window.dispatchEvent(new Event(EVENT));
    } catch {
        // See saveMathSnapshotActivity.
    }
}

export function subscribeMathSnapshotActivity(listener: () => void): () => void {
    window.addEventListener(EVENT, listener);
    const onStorage = (event: StorageEvent): void => {
        if (event.key === STORAGE_KEY) listener();
    };
    window.addEventListener("storage", onStorage);
    return () => {
        window.removeEventListener(EVENT, listener);
        window.removeEventListener("storage", onStorage);
    };
}
