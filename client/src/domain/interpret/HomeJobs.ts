import type {StudioJobView} from "../../api/types.js";

/**
 * `recovery-required` is a terminal state: the process that owned the executor is gone, and the only
 * possible next step is an explicit retry or abandonment. Treating it as active made a restarted
 * Studio show a dead opening job as “Active jobs” forever.
 */
export function isFinishedHomeJob(job: Pick<StudioJobView, "status">): boolean {
    return job.status === "completed" || job.status === "failed" || job.status === "cancelled" || job.status === "recovery-required";
}

export function homeJobNeedsAttention(job: Pick<StudioJobView, "status" | "operation">): boolean {
    // A failed or cancelled project opening has no durable result to investigate: the project list
    // has already shown the error inline, and the card still owns the retry action. Keeping the
    // terminal record in "Needs attention" only made an old, unsupported design reappear after every
    // reload. Restart-interrupted (recovery-required) openings stay visible because they need a
    // deliberate retry decision.
    if (job.operation === "project-open-materialization" && (job.status === "failed" || job.status === "cancelled")) {
        return false;
    }
    return job.status === "failed" || job.status === "cancelled" || job.status === "recovery-required";
}

export type HomeJobGroups = {
    readonly active: StudioJobView[];
    readonly needsAttention: StudioJobView[];
    /**
     * Completed jobs. Home currently keeps these records but does not render them: finished-job
     * history is temporarily hidden pending a dedicated Jobs/History surface (see HomePage's own
     * note). The group stays part of this split so that future UI does not have to re-derive it.
     */
    readonly archived: StudioJobView[];
};

/**
 * Presentation-only split for Home's job panel. An interrupted project opening remains prominent
 * (with its Retry action) instead of masquerading as still-running work or disappearing into the
 * collapsed finished-jobs list.
 */
export function groupHomeJobs(jobs: readonly StudioJobView[]): HomeJobGroups {
    const active: StudioJobView[] = [];
    const needsAttention: StudioJobView[] = [];
    const archived: StudioJobView[] = [];
    for (const job of jobs) {
        if (!isFinishedHomeJob(job)) {
            active.push(job);
        } else if (homeJobNeedsAttention(job)) {
            needsAttention.push(job);
        } else {
            archived.push(job);
        }
    }
    return {active, needsAttention, archived};
}
