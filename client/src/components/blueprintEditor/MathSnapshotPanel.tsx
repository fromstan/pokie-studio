import {Alert, Badge, Button, Group, NumberInput, Progress, Select, Table, Text, Title} from "@mantine/core";
import {IconAlertTriangle, IconChartBar, IconPlayerPlay} from "@tabler/icons-react";
import {useEffect, useRef, useState, type ReactNode} from "react";
import {formatAnalysisNumber} from "../../domain/formatAnalysisNumber.js";
import {describeRtpSanityWarning} from "@fromstan/pokie-core/browser";
import {cancelBlueprintMathSnapshotJob, getBlueprintMathSnapshotJob, startBlueprintMathSnapshot} from "../../api/apiClient";
import type {StudioBlueprintMathSnapshotView} from "../../api/types";
import {useStudioApi} from "../../context/StudioApiProvider";
import {errorMessage, isAbortedRequestMessage} from "../../domain/errorMessage";
import {isStudioOriginError, STUDIO_ORIGIN_ERROR_HELP, STUDIO_ORIGIN_ERROR_MESSAGE} from "../../domain/studioOriginError";
import {describeFeatureEventLabel} from "../../domain/featureEventLabels";
import {
    describePaytableBalanceMetricRows,
    describePaytableBalanceScope,
    type PaytableBalanceNotice,
    type PaytableBalanceScope,
} from "../../domain/paytableBalance";
import {ErrorState} from "../common/ErrorState";
import {LoadingState} from "../common/LoadingState";
import {PageSection} from "../common/PageSection";
import {SummaryCard} from "./SummaryShared";

export type BlueprintMathPreviewStatus = "idle" | "loading" | "ok" | "unavailable" | "error";

type SnapshotOk = Extract<StudioBlueprintMathSnapshotView, {status: "ok"}>;

type SnapshotState =
    | {status: "idle"}
    | {status: "loading"}
    | {status: "ok"; result: SnapshotOk}
    | {status: "unavailable"; message: string; outcomeSpaceSize?: string}
    | {status: "error"; message: string; interrupted?: boolean};

function SnapshotSection({embedded, children}: {embedded: boolean; children: ReactNode}) {
    return embedded
        ? (
            <SummaryCard
                title="Math snapshot"
                icon={<IconChartBar size={17} stroke={1.7} aria-hidden="true" />}
                span="full"
                className="studio-summary-math-card"
            >
                <div data-pokie-math-preview="true" data-pokie-math-snapshot="true">{children}</div>
            </SummaryCard>
        )
        : <PageSection legend="Math snapshot">{children}</PageSection>;
}

function formatInteger(value: string | number): string {
    const numeric = typeof value === "number" ? value : Number(value);
    return Number.isFinite(numeric) ? numeric.toLocaleString("en-US") : String(value);
}

// A running snapshot is a server-side job. Keep its id in this tab so a refresh can reattach to the
// same job instead of losing the calculation; only a matching draft may resume it. The server prunes
// finished jobs after 30 minutes, so an older record is stale by definition.
const RESUMABLE_JOB_STORAGE_KEY = "pokie-studio:math-snapshot-job:v1";
const RESUMABLE_JOB_MAX_AGE_MS = 30 * 60 * 1000;

type ResumableMathSnapshotJob = {jobId: string; blueprintContent: string; savedAt: number};

function readResumableJob(): ResumableMathSnapshotJob | undefined {
    try {
        const raw = window.sessionStorage.getItem(RESUMABLE_JOB_STORAGE_KEY);
        if (raw === null) return undefined;
        const value = JSON.parse(raw) as Partial<ResumableMathSnapshotJob> | null;
        if (value === null || typeof value !== "object"
            || typeof value.jobId !== "string"
            || typeof value.blueprintContent !== "string"
            || typeof value.savedAt !== "number"
            || Date.now() - value.savedAt > RESUMABLE_JOB_MAX_AGE_MS) {
            clearResumableJob();
            return undefined;
        }
        return {jobId: value.jobId, blueprintContent: value.blueprintContent, savedAt: value.savedAt};
    } catch {
        return undefined;
    }
}

function saveResumableJob(jobId: string, blueprintContent: string): void {
    try {
        window.sessionStorage.setItem(RESUMABLE_JOB_STORAGE_KEY, JSON.stringify({jobId, blueprintContent, savedAt: Date.now()} satisfies ResumableMathSnapshotJob));
    } catch {
        // Storage unavailable: the current view still polls normally; only a refresh loses the resume.
    }
}

/** Clear only the given job's record so a late completion cannot erase a newer calculation. */
function clearResumableJob(jobId?: string): void {
    try {
        if (jobId !== undefined) {
            const current = readResumableJobRaw();
            if (current?.jobId !== jobId) return;
        }
        window.sessionStorage.removeItem(RESUMABLE_JOB_STORAGE_KEY);
    } catch {
        // See saveResumableJob.
    }
}

function readResumableJobRaw(): {jobId?: unknown} | undefined {
    try {
        const raw = window.sessionStorage.getItem(RESUMABLE_JOB_STORAGE_KEY);
        return raw === null ? undefined : JSON.parse(raw) as {jobId?: unknown};
    } catch {
        return undefined;
    }
}

function RtpGauge({rtpPct}: {rtpPct: number}) {
    const target = 96;
    const scaleMax = 150;
    const position = Math.min(100, Math.max(0, (rtpPct / scaleMax) * 100));
    const targetPosition = (target / scaleMax) * 100;
    return (
        <div className="studio-math-rtp-gauge" data-pokie-math-rtp-gauge="true">
            <div className="studio-math-rtp-gauge-head">
                <Text size="xs" c="dimmed">RTP at a glance</Text>
                <Badge variant="light" size="sm" tt="none">{formatAnalysisNumber(rtpPct, 4)}%</Badge>
            </div>
            <div className="studio-math-rtp-gauge-track" role="img" aria-label={`RTP ${formatAnalysisNumber(rtpPct, 4)} percent, target ${target} percent`}>
                <span className="studio-math-rtp-gauge-fill" style={{width: `${position}%`}} />
                <i className="studio-math-rtp-gauge-target" style={{left: `${targetPosition}%`}} />
            </div>
            <div className="studio-math-rtp-gauge-labels">
                <span>0%</span>
                <strong>96% target</strong>
                <span>150%+</span>
            </div>
        </div>
    );
}

/**
 * Overview's explicit current-state check. Opening Overview never performs expensive work: the author
 * presses Calculate, sees progress and can cancel. Small spaces are enumerated exactly; larger spaces
 * produce a clearly labelled sampled estimate instead of a dead "preview cap" error.
 */
export function MathSnapshotPanel({
    blueprint,
    mode = "draft",
    disabledReason,
    onRetryDisabled,
    onStatusChange,
    onOpenOverview,
    onSaveAndTune,
    saveAndTuneDisabledReason,
    onBalancePaytable,
    balancePaytablePending = false,
    balancePaytableNotice,
    balancePaytableProgress,
    hasFreeGames = false,
    onSaveAsNewProject,
    embedded = false,
}: {
    blueprint: unknown;
    mode?: "draft" | "saved";
    embedded?: boolean;
    disabledReason?: string;
    onRetryDisabled?: () => void;
    onStatusChange?: (status: BlueprintMathPreviewStatus) => void;
    onOpenOverview?: () => void;
    onSaveAndTune?: () => void;
    saveAndTuneDisabledReason?: string;
    onBalancePaytable?: (request: {targetRtp: number; scope: PaytableBalanceScope}) => void;
    balancePaytablePending?: boolean;
    balancePaytableNotice?: PaytableBalanceNotice;
    balancePaytableProgress?: {phase: "before" | "after"; processed?: bigint; total?: bigint};
    hasFreeGames?: boolean;
    onSaveAsNewProject?: () => void;
}) {
    const fetchImpl = useStudioApi();
    const [state, setState] = useState<SnapshotState>({status: "idle"});
    const [progress, setProgress] = useState<{processed: bigint; total: bigint}>();
    const [elapsedSeconds, setElapsedSeconds] = useState(0);
    const [targetRtpPct, setTargetRtpPct] = useState<number | string>(96);
    const [balanceScope, setBalanceScope] = useState<PaytableBalanceScope>(hasFreeGames ? "whole" : "paid");
    const effectiveTargetRtpPct = typeof targetRtpPct === "number" && Number.isFinite(targetRtpPct)
        ? Math.min(98, Math.max(90, targetRtpPct))
        : 96;
    const blueprintContent = JSON.stringify(blueprint);
    const lifecycle = useRef({
        generation: 0,
        jobId: undefined as string | undefined,
        pollTimer: undefined as ReturnType<typeof setTimeout> | undefined,
        polling: false,
    });
    const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const retriedContent = useRef<string | undefined>(undefined);

    function stopPolling(): void {
        if (lifecycle.current.pollTimer !== undefined) {
            clearTimeout(lifecycle.current.pollTimer);
            lifecycle.current.pollTimer = undefined;
        }
        lifecycle.current.polling = false;
    }

    function cancelBackgroundJob(): void {
        const jobId = lifecycle.current.jobId;
        lifecycle.current.jobId = undefined;
        stopPolling();
        if (jobId !== undefined) {
            void cancelBlueprintMathSnapshotJob(fetchImpl, jobId);
        }
    }

    function applySnapshotResult(result: StudioBlueprintMathSnapshotView, generation: number): void {
        if (lifecycle.current.generation !== generation) return;
        stopPolling();
        clearResumableJob(lifecycle.current.jobId);
        if (result.status === "ok") {
            setState({status: "ok", result});
            retriedContent.current = undefined;
            setProgress(undefined);
        } else {
            setState({status: "unavailable", message: result.message, ...(result.outcomeSpaceSize === undefined ? {} : {outcomeSpaceSize: result.outcomeSpaceSize})});
            setProgress(undefined);
        }
    }

    function pollJob(jobId: string, generation: number): void {
        if (lifecycle.current.generation !== generation || lifecycle.current.jobId !== jobId) return;
        if (lifecycle.current.polling) return;
        lifecycle.current.polling = true;
        getBlueprintMathSnapshotJob(fetchImpl, jobId)
            .then((job) => {
                lifecycle.current.polling = false;
                if (lifecycle.current.generation !== generation || lifecycle.current.jobId !== jobId) return;
                if (job.status === "completed") {
                    applySnapshotResult(job.result, generation);
                    return;
                }
                if (job.status === "failed") {
                    lifecycle.current.jobId = undefined;
                    stopPolling();
                    clearResumableJob(jobId);
                    setProgress(undefined);
                    setState({status: "error", message: job.error});
                    return;
                }
                if (job.status === "cancelled") {
                    lifecycle.current.jobId = undefined;
                    stopPolling();
                    clearResumableJob(jobId);
                    setProgress(undefined);
                    setState({status: "idle"});
                    return;
                }
                if (job.progress.total !== "0") {
                    setProgress({processed: BigInt(job.progress.processed), total: BigInt(job.progress.total)});
                }
                lifecycle.current.pollTimer = setTimeout(() => pollJob(jobId, generation), 600);
            })
            .catch((error: unknown) => {
                lifecycle.current.polling = false;
                if (lifecycle.current.generation !== generation || lifecycle.current.jobId !== jobId) return;
                // The server dropped the job (restart or 30-minute retention). There is nothing left to
                // resume; clear the record silently and let Calculate start a fresh one.
                if (/not found or expired/i.test(errorMessage(error))) {
                    lifecycle.current.jobId = undefined;
                    stopPolling();
                    clearResumableJob(jobId);
                    setProgress(undefined);
                    setState({status: "idle"});
                    return;
                }
                // Polling is only a view of a server-side job. A hidden/throttled tab or brief network
                // drop must not turn a still-running calculation into an error; retry the poll quietly.
                lifecycle.current.pollTimer = setTimeout(() => pollJob(jobId, generation), 1_500);
            });
    }

    useEffect(() => {
        lifecycle.current.generation++;
        const hadActiveJob = lifecycle.current.jobId !== undefined;
        cancelBackgroundJob();
        // A design edit invalidates the job and its resume record. The first mount after a refresh has
        // no in-memory job yet, so a record for the draft that is still loading stays available until
        // the editor's content settles and matches it.
        if (hadActiveJob) clearResumableJob();
        retriedContent.current = undefined;
        if (retryTimer.current !== undefined) clearTimeout(retryTimer.current);
        const resumable = readResumableJob();
        if (resumable !== undefined && resumable.blueprintContent === blueprintContent) {
            lifecycle.current.jobId = resumable.jobId;
            setState({status: "loading"});
            setProgress(undefined);
            pollJob(resumable.jobId, lifecycle.current.generation);
        } else {
            setState({status: "idle"});
            setProgress(undefined);
        }
        setElapsedSeconds(0);
        return () => {
            lifecycle.current.generation++;
            cancelBackgroundJob();
            if (retryTimer.current !== undefined) clearTimeout(retryTimer.current);
        };
    }, [blueprintContent]);

    useEffect(() => {
        const onVisible = (): void => {
            if (document.visibilityState === "visible") {
                const jobId = lifecycle.current.jobId;
                if (jobId !== undefined) pollJob(jobId, lifecycle.current.generation);
            }
        };
        document.addEventListener("visibilitychange", onVisible);
        return () => document.removeEventListener("visibilitychange", onVisible);
        // pollJob reads current refs; no state dependency is needed for the visibility listener.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        onStatusChange?.(balancePaytableNotice?.status === "ok" ? "ok" : state.status);
    }, [balancePaytableNotice, onStatusChange, state.status]);

    useEffect(() => {
        if (state.status !== "loading") {
            setElapsedSeconds(0);
            return undefined;
        }
        const startedAt = Date.now();
        setElapsedSeconds(0);
        const timer = window.setInterval(() => setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1_000);
        return () => window.clearInterval(timer);
    }, [state.status]);

    function calculate(): void {
        if (disabledReason !== undefined) return;
        if (retryTimer.current !== undefined) {
            clearTimeout(retryTimer.current);
            retryTimer.current = undefined;
        }
        cancelBackgroundJob();
        clearResumableJob();
        const generation = ++lifecycle.current.generation;
        setState({status: "loading"});
        setProgress(undefined);
        startBlueprintMathSnapshot(fetchImpl, blueprint, 200_000)
            .then((job) => {
                if (lifecycle.current.generation !== generation) {
                    // A newer calculation or draft replacement superseded this start response.
                    if (job.status === "running") void cancelBlueprintMathSnapshotJob(fetchImpl, job.jobId);
                    return;
                }
                retriedContent.current = undefined;
                if (job.status === "completed") {
                    applySnapshotResult(job.result, generation);
                    return;
                }
                if (job.status === "failed") {
                    setState({status: "error", message: job.error});
                    return;
                }
                if (job.status === "cancelled") {
                    setState({status: "idle"});
                    return;
                }
                lifecycle.current.jobId = job.jobId;
                saveResumableJob(job.jobId, blueprintContent);
                if (job.progress.total !== "0") {
                    setProgress({processed: BigInt(job.progress.processed), total: BigInt(job.progress.total)});
                }
                lifecycle.current.pollTimer = setTimeout(() => pollJob(job.jobId, generation), 300);
            })
            .catch((error: unknown) => {
                if (lifecycle.current.generation !== generation) return;
                const message = errorMessage(error);
                const interrupted = isAbortedRequestMessage(error)
                    || /failed to fetch|networkerror|load failed|network request/i.test(message);
                setState({
                    status: "error",
                    message: interrupted
                        ? "The calculation could not be started. Check the connection and press Calculate again; nothing was applied to the design."
                        : message,
                    interrupted,
                });
                if (!interrupted && retriedContent.current !== blueprintContent) {
                    retriedContent.current = blueprintContent;
                    retryTimer.current = setTimeout(() => {
                        retryTimer.current = undefined;
                        if (lifecycle.current.generation === generation) calculate();
                    }, 1_000);
                }
            });
    }

    function cancel(): void {
        lifecycle.current.generation++;
        cancelBackgroundJob();
        clearResumableJob();
        if (retryTimer.current !== undefined) {
            clearTimeout(retryTimer.current);
            retryTimer.current = undefined;
        }
        setProgress(undefined);
        setState({status: "idle"});
    }

    const exact = state.status === "ok" && state.result.kind === "exact" ? state.result.exact : undefined;
    const sample = state.status === "ok" && state.result.kind === "sample" ? state.result : undefined;
    const freeGamesTotal = exact?.freeGamesRtp.status === "available" ? exact.freeGamesRtp : undefined;
    const featureEvents = exact?.featureBreakdown.featureEvents ?? [];
    const paidSpinLabel = freeGamesTotal !== undefined ? "Paid-spin RTP" : featureEvents.length > 0 ? "Exact RTP (paid spins)" : "Exact RTP";
    const sampleRtpWarning = sample === undefined ? undefined : describeRtpSanityWarning(sample.rtp);

    return (
        <div data-pokie-exact-math-state={state.status} data-pokie-math-kind={state.status === "ok" ? state.result.kind : undefined}>
            <SnapshotSection embedded={embedded}>
                {!embedded && <Title order={3}>Math snapshot</Title>}
                <Text size="sm" c="dimmed" mb="sm">
                    A conscious check of the current design: RTP, hit frequency, volatility and max win.
                    Small spaces use exact enumeration; larger spaces use a clearly labelled sampled estimate.
                </Text>

                <Group gap="sm" align="center" wrap="wrap" mb="sm">
                    <Button
                        variant="filled"
                        leftSection={<IconPlayerPlay size={16} stroke={1.8} aria-hidden="true" />}
                        loading={state.status === "loading"}
                        disabled={disabledReason !== undefined}
                        onClick={calculate}
                        data-pokie-calculate-math="true"
                    >
                        {state.status === "idle" ? "Calculate" : "Calculate again"}
                    </Button>
                    {state.status === "loading" && (
                        <Button variant="default" onClick={cancel} data-pokie-cancel-math="true">
                            Cancel
                        </Button>
                    )}
                    {state.status === "ok" && (
                        <Badge color={state.result.kind === "exact" ? "teal" : "blue"} variant="light" size="lg" tt="none">
                            {state.result.kind === "exact" ? "Exact" : "Estimated · sampled"}
                        </Badge>
                    )}
                    {state.status === "idle" && (
                        <Text size="xs" c="dimmed">Nothing runs until you press Calculate.</Text>
                    )}
                </Group>

                {disabledReason !== undefined && (
                    <Alert color="yellow" title="Math snapshot is not ready" mb="sm">
                        <Text size="sm">{disabledReason}</Text>
                        {onRetryDisabled !== undefined && (
                            <Button size="xs" variant="default" mt="sm" onClick={onRetryDisabled}>
                                Retry loading saved design
                            </Button>
                        )}
                    </Alert>
                )}

                {state.status === "loading" && (
                    <div className="studio-summary-math-status">
                        <LoadingState label={`Calculating the current math… ${elapsedSeconds}s`} />
                        {progress !== undefined && progress.total > 0n ? (
                            <div>
                                <Progress
                                    value={Number((progress.processed * 10_000n) / progress.total) / 100}
                                    aria-label="Math snapshot progress"
                                />
                                <Text size="xs" c="dimmed" mt={4}>
                                    {progress.processed.toLocaleString("en-US")} / {progress.total.toLocaleString("en-US")} processed
                                </Text>
                            </div>
                        ) : (
                            <Text size="xs" c="dimmed" mt={4}>Preparing the calculation…</Text>
                        )}
                    </div>
                )}

                {state.status === "unavailable" && (
                    <Alert
                        color="yellow"
                        title="Math snapshot isn't available"
                        icon={<IconAlertTriangle size={17} stroke={1.7} aria-hidden="true" />}
                        mb="sm"
                    >
                        <Text size="sm">{state.message}</Text>
                        {state.outcomeSpaceSize !== undefined && (
                            <Text size="xs" c="dimmed" mt={4}>
                                Reel-stop space: {formatInteger(state.outcomeSpaceSize)} combinations.
                            </Text>
                        )}
                    </Alert>
                )}

                {state.status === "error" && (
                    state.interrupted === true ? (
                        <Alert color="yellow" variant="light" title="Calculation could not start" mb="sm" data-pokie-math-interrupted="true">
                            <Text size="sm">{state.message}</Text>
                            <Button variant="default" size="sm" mt="sm" onClick={calculate} data-pokie-calculate-math-retry="true">
                                Calculate again
                            </Button>
                        </Alert>
                    ) : (
                        <ErrorState
                            message={isStudioOriginError(state.message)
                                ? STUDIO_ORIGIN_ERROR_MESSAGE
                                : "We couldn't calculate the math snapshot for this design."}
                            detail={isStudioOriginError(state.message) ? STUDIO_ORIGIN_ERROR_HELP : state.message}
                        />
                    )
                )}

                {sample !== undefined && (
                    <>
                        <Alert color="blue" variant="light" title="Sampled estimate" mb="sm" data-pokie-math-sample="true">
                            <Text size="sm">{sample.note}</Text>
                            <Text size="xs" c="dimmed" mt={4}>
                                {formatInteger(sample.rounds)} completed rounds
                                {sample.rtpConfidenceInterval95 === undefined
                                    ? ""
                                    : ` · 95% RTP interval ${formatAnalysisNumber(sample.rtpConfidenceInterval95.low * 100, 2)}%–${formatAnalysisNumber(sample.rtpConfidenceInterval95.high * 100, 2)}%`}.
                                Use Simulation or an Outcome Library when you need exact numbers.
                            </Text>
                        </Alert>
                        <RtpGauge rtpPct={sample.rtp * 100} />
                        <div className="studio-summary-metric-grid" data-pokie-summary-metrics="true">
                            {[
                                {label: "Sampled RTP", value: `${formatAnalysisNumber(sample.rtp * 100, 4)}%`, accent: "primary"},
                                {label: "Hit frequency", value: `${formatAnalysisNumber(sample.hitFrequency * 100, 4)}%`},
                                {label: "Volatility (σ, bet units)", value: formatAnalysisNumber(sample.volatility, 4)},
                                {label: "Max observed win (× bet)", value: formatAnalysisNumber(sample.maxWin, 4)},
                                {label: "Sampled rounds", value: formatInteger(sample.rounds)},
                                {label: "Reel-stop space", value: formatInteger(sample.outcomeSpaceSize)},
                            ].map((metric) => (
                                <div key={metric.label} className={`studio-summary-metric${metric.accent === undefined ? "" : ` studio-summary-metric--${metric.accent}`}`}>
                                    <Text size="xs" c="dimmed" className="studio-summary-metric-label">{metric.label}</Text>
                                    <Text fw={700} className="studio-summary-metric-value">{metric.value}</Text>
                                </div>
                            ))}
                        </div>
                        <Text size="xs" c="dimmed" mt="sm">
                            Sampled metrics are useful for a fast current-state read, but they do not prove exact RTP or certification limits.
                        </Text>
                    </>
                )}

                {exact !== undefined && (
                    <>
                        {freeGamesTotal !== undefined && (
                            <Alert color="blue" variant="light" title={freeGamesTotal.maxFreeGames === undefined ? "Free-games RTP included" : "Free-games RTP included (capped)"} mb="sm">
                                <Text size="sm">
                                    Total RTP: paid spin {formatAnalysisNumber(freeGamesTotal.baseRtp * 100, 4)}% + free games{" "}
                                    {formatAnalysisNumber(freeGamesTotal.featureRtp * 100, 4)}% ={" "}
                                    <strong>{formatAnalysisNumber(freeGamesTotal.totalRtp * 100, 4)}%</strong>.
                                </Text>
                            </Alert>
                        )}
                        {featureEvents.length > 0 && freeGamesTotal === undefined && (
                            <Alert color="yellow" variant="light" title="Paid-spin preview" mb="sm">
                                <Text size="sm">
                                    Exact RTP covers paid spins only; later feature payouts ({featureEvents.map((event) => describeFeatureEventLabel(event.key)).join(", ")}) need Simulation.
                                </Text>
                            </Alert>
                        )}
                        {describeRtpSanityWarning(freeGamesTotal?.totalRtp ?? exact.analysis.rtp) !== undefined && (
                            <Alert color="yellow" variant="light" title="RTP looks unusual" mb="sm">
                                <Text size="sm">{describeRtpSanityWarning(freeGamesTotal?.totalRtp ?? exact.analysis.rtp)}</Text>
                            </Alert>
                        )}
                        <RtpGauge rtpPct={(freeGamesTotal?.totalRtp ?? exact.analysis.rtp) * 100} />
                        <div className="studio-summary-metric-grid" data-pokie-summary-metrics="true">
                            {[
                                ...(freeGamesTotal === undefined ? [] : [{label: "Total RTP (paid + free games)", value: `${formatAnalysisNumber(freeGamesTotal.totalRtp * 100, 4)}%`, accent: "primary"}]),
                                {label: paidSpinLabel, value: `${formatAnalysisNumber(exact.analysis.rtp * 100, 4)}%`, accent: freeGamesTotal === undefined ? "primary" : "secondary"},
                                {label: "Hit frequency", value: `${formatAnalysisNumber(exact.analysis.hitFrequency * 100, 4)}%`},
                                {label: "Volatility (σ, bet units)", value: formatAnalysisNumber(exact.analysis.standardDeviation, 4)},
                                {label: "Max win (× bet)", value: formatAnalysisNumber(exact.analysis.maxWin / exact.stake, 4)},
                                {label: "Exact outcomes", value: formatInteger(exact.outcomeCount)},
                                {label: "Reel-stop space", value: formatInteger(state.status === "ok" ? state.result.outcomeSpaceSize : "—")},
                            ].map((metric) => (
                                <div key={metric.label} className={`studio-summary-metric${metric.accent === undefined ? "" : ` studio-summary-metric--${metric.accent}`}`}>
                                    <Text size="xs" c="dimmed" className="studio-summary-metric-label">{metric.label}</Text>
                                    <Text fw={700} className="studio-summary-metric-value">{metric.value}</Text>
                                </div>
                            ))}
                        </div>
                        <Text size="xs" c="dimmed" mt="sm">
                            Exact enumeration of this revision. Nothing was saved; editing the design clears this result.
                        </Text>
                    </>
                )}

                {exact !== undefined && onSaveAndTune !== undefined && (
                    <div className="studio-summary-math-actions">
                        <Button variant="default" onClick={onSaveAndTune} disabled={saveAndTuneDisabledReason !== undefined} data-pokie-save-and-tune="true">
                            Save and tune RTP
                        </Button>
                        <Text size="xs" c="dimmed">
                            Saves and opens Optimize math.{saveAndTuneDisabledReason === undefined ? "" : ` ${saveAndTuneDisabledReason}`}
                        </Text>
                    </div>
                )}

                {exact !== undefined && mode === "saved" && onOpenOverview !== undefined && (
                    <Group mt="sm">
                        <Button size="xs" variant="default" onClick={onOpenOverview}>
                            Open Overview to save the exact table
                        </Button>
                    </Group>
                )}

                {onBalancePaytable !== undefined && exact !== undefined && (
                    <div className="studio-summary-tune-panel">
                        <Text fw={600} size="sm">Balance paytable</Text>
                        <Text size="xs" c="dimmed" mb="xs">
                            Uniformly scale authored payouts and rerun exact math. Fixed feature awards do not scale.
                        </Text>
                        <Group align="end" gap="sm" wrap="wrap">
                            <NumberInput
                                label="Target RTP (%)"
                                aria-label="Target RTP for paytable scaling"
                                value={targetRtpPct}
                                onChange={setTargetRtpPct}
                                min={90}
                                max={98}
                                step={0.01}
                                decimalScale={2}
                                allowDecimal
                                disabled={balancePaytablePending}
                                style={{width: 150}}
                            />
                            {hasFreeGames && (
                                <Select
                                    label="Scale target"
                                    aria-label="Paytable scale RTP scope"
                                    data={[
                                        {value: "whole", label: "Whole paid round (incl. free games)"},
                                        {value: "paid", label: "Paid spin only"},
                                    ]}
                                    value={balanceScope}
                                    allowDeselect={false}
                                    onChange={(value) => {
                                        if (value === "paid" || value === "whole") setBalanceScope(value);
                                    }}
                                    disabled={balancePaytablePending}
                                    style={{width: 280}}
                                />
                            )}
                            <Button
                                variant="default"
                                onClick={() => onBalancePaytable({targetRtp: effectiveTargetRtpPct / 100, scope: balanceScope})}
                                loading={balancePaytablePending}
                                title={`Uniformly scale every authored paytable payout to about ${effectiveTargetRtpPct}% exact ${describePaytableBalanceScope(balanceScope)} RTP.`}
                            >
                                Scale paytable to {effectiveTargetRtpPct}% RTP
                            </Button>
                        </Group>
                    </div>
                )}

                {balancePaytableProgress !== undefined && (
                    <Alert color="blue" variant="light" mt="sm" title={balancePaytableProgress.phase === "before" ? "Calculating the current exact RTP" : "Calculating the scaled exact RTP"} role="status">
                        <Text size="sm">Exact enumeration can take a while on a larger game. The result replaces this message when it finishes.</Text>
                        {balancePaytableProgress.total !== undefined && balancePaytableProgress.total > 0n && balancePaytableProgress.processed !== undefined ? (
                            <div>
                                <Progress mt="xs" value={Number((balancePaytableProgress.processed * 10_000n) / balancePaytableProgress.total) / 100} aria-label="Paytable scale exact RTP progress" />
                                <Text size="xs" c="dimmed" mt={4}>
                                    {balancePaytableProgress.processed.toLocaleString("en-US")} / {balancePaytableProgress.total.toLocaleString("en-US")} raw combinations
                                </Text>
                            </div>
                        ) : (
                            <Text size="xs" c="dimmed" mt={4}>Preparing the exact enumeration…</Text>
                        )}
                    </Alert>
                )}

                {balancePaytableNotice?.status === "ok" && (
                    <Alert className="studio-success-alert" color="teal" variant="light" title="Paytable scaled" mt="sm" data-pokie-balance-paytable-result="true">
                        <Text size="sm">
                            Target {describePaytableBalanceScope(balancePaytableNotice.scope)} RTP{" "}
                            <strong>{formatAnalysisNumber(balancePaytableNotice.targetRtp * 100, 4)}%</strong>; exact result{" "}
                            <strong>{formatAnalysisNumber(balancePaytableNotice.after.rtp * 100, 4)}%</strong>.
                        </Text>
                        <Table mt="xs" withRowBorders={false} aria-label="Paytable scale before and after">
                            <Table.Thead><Table.Tr><Table.Th>Metric</Table.Th><Table.Th>Before</Table.Th><Table.Th>After</Table.Th></Table.Tr></Table.Thead>
                            <Table.Tbody>
                                {describePaytableBalanceMetricRows(balancePaytableNotice.before, balancePaytableNotice.after).map((row) => (
                                    <Table.Tr key={row.label}><Table.Td>{row.label}</Table.Td><Table.Td>{row.before}</Table.Td><Table.Td>{row.after}</Table.Td></Table.Tr>
                                ))}
                            </Table.Tbody>
                        </Table>
                        {onSaveAsNewProject !== undefined && (
                            <Button size="xs" variant="default" mt="xs" onClick={onSaveAsNewProject} data-pokie-balance-save-as-new="true">
                                Save as new project
                            </Button>
                        )}
                    </Alert>
                )}

                {balancePaytableNotice?.status === "error" && (
                    <Alert color="yellow" variant="light" title="Could not scale this paytable" mt="sm">
                        {balancePaytableNotice.message}
                    </Alert>
                )}

                {sampleRtpWarning !== undefined && (
                    <Alert color="yellow" variant="light" title="RTP looks unusual" mt="sm">
                        <Text size="sm">{sampleRtpWarning}</Text>
                    </Alert>
                )}
            </SnapshotSection>
        </div>
    );
}
