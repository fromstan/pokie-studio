import {useEffect, useState} from "react";
import {getBlueprintMathSnapshotJob, type FetchLike} from "../api/apiClient";
import {errorMessage} from "../domain/errorMessage";
import {
    clearMathSnapshotActivity,
    readMathSnapshotActivity,
    subscribeMathSnapshotActivity,
    type MathSnapshotActivity,
} from "../domain/mathSnapshotActivity";

/** Whether the shared math-snapshot job is still running for this project. */
export function useMathSnapshotActivity(fetchImpl: FetchLike, projectRoot: string | undefined, enabled = true): boolean {
    const [activity, setActivity] = useState<MathSnapshotActivity | undefined>(() => readMathSnapshotActivity());
    const [running, setRunning] = useState(false);

    useEffect(() => {
        if (!enabled) return undefined;
        const sync = (): void => setActivity(readMathSnapshotActivity());
        sync();
        return subscribeMathSnapshotActivity(sync);
    }, [enabled]);

    useEffect(() => {
        if (!enabled || activity === undefined || projectRoot === undefined || activity.projectRoot !== projectRoot) {
            setRunning(false);
            return undefined;
        }
        let cancelled = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const poll = (): void => {
            getBlueprintMathSnapshotJob(fetchImpl, activity.jobId)
                .then((job) => {
                    if (cancelled) return;
                    if (job.status === "running") {
                        setRunning(true);
                        timer = setTimeout(poll, 1_000);
                        return;
                    }
                    // Keep the terminal record for the editor: when the user returns it can apply the
                    // completed result (or show the failure) and clear the record itself.
                    setRunning(false);
                })
                .catch((error: unknown) => {
                    if (cancelled) return;
                    if (/not found or expired/i.test(errorMessage(error))) {
                        setRunning(false);
                        clearMathSnapshotActivity(activity.jobId);
                        return;
                    }
                    // The server owns the job; a brief transport failure must not turn the spinner off.
                    timer = setTimeout(poll, 2_000);
                });
        };
        setRunning(true);
        poll();
        return () => {
            cancelled = true;
            if (timer !== undefined) clearTimeout(timer);
        };
    }, [activity, enabled, fetchImpl, projectRoot]);

    return enabled && running;
}
