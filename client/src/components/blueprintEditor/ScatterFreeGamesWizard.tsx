import {Alert, Anchor, Button, Chip, Collapse, Group, Modal, NumberInput, Paper, Progress, SegmentedControl, SimpleGrid, Stack, Switch, Text, TextInput, UnstyledButton} from "@mantine/core";
import {IconChevronDown} from "@tabler/icons-react";
import {useEffect, useRef, useState} from "react";
import {formatAnalysisNumber} from "../../domain/formatAnalysisNumber.js";
import {describeRtpSanityWarning} from "@fromstan/pokie-core/browser";
import {previewBlueprintMath} from "../../api/apiClient";
import type {StudioBlueprintMathPreviewView} from "../../api/types";
import {useStudioApi} from "../../context/StudioApiProvider";
import {errorMessage} from "../../domain/errorMessage";
import {asStringList} from "../../domain/asStringList";
import {
    applyScatterFreeGamesSetup,
    describeReelModel,
    placeWildOnEveryReel,
    readFreeGames,
    repeatSelectedReelStrips,
    type ReelGenerationMode,
} from "../../domain/blueprintFormOps";
import {MECHANIC_PRESET_LABELS} from "../../domain/mechanicPresets";
import {
    defaultScatterReels,
    previewScatterFreeGamesSetup,
    suggestScatterSymbolId,
    suggestWildSymbolId,
} from "../../domain/scatterFreeGamesSetup";
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";
import {ErrorState} from "../common/ErrorState";
import {LoadingState} from "../common/LoadingState";

function wildAwareDemoStopTarget(selectedReelCount: number): number {
    if (selectedReelCount >= 3) return 7;
    if (selectedReelCount === 2) return 8;
    return 9;
}

function Metric({label, value, hint, emphasis}: {label: string; value: string; hint?: string; emphasis?: boolean}) {
    return (
        <div className="studio-fg-metric">
            <Text size="xs" c="dimmed">{label}</Text>
            <Text size={emphasis ? "lg" : "md"} fw={700} className="studio-fg-metric-value">{value}</Text>
            {hint !== undefined && <Text size="xs" c="dimmed">{hint}</Text>}
        </div>
    );
}

type ExactPreviewState =
    | {status: "idle"}
    | {status: "loading"}
    | {status: "ok"; view: Extract<StudioBlueprintMathPreviewView, {status: "ok"}>}
    | {status: "unavailable"; message: string}
    | {status: "error"; message: string};

// One guided path for the two coupled edits that a first free-games feature always needs: a scatter
// symbol that exists in the reel model, and the free-games mechanic that uses it. Placement follows
// the current reel source instead of demanding literal strips; literal strips get a local trigger
// estimate, while other sources rely on the exact server check. A supercritical literal starter is
// still refused instead of letting the author discover an unbounded RTP later.
export function ScatterFreeGamesWizard({
    blueprint,
    mutate,
    opened,
    onClose,
    onAdded,
}: {
    blueprint: Record<string, unknown>;
    mutate: BlueprintMutate;
    opened: boolean;
    onClose: () => void;
    /** Lets the editor offer the required whole-round RTP rescale immediately after the feature lands. */
    onAdded?: () => void;
}) {
    const existing = readFreeGames(blueprint);
    const [symbolId, setSymbolId] = useState(() => suggestScatterSymbolId(blueprint));
    const existingWilds = asStringList(blueprint.wilds);
    const wildSymbolId = existingWilds[0] ?? suggestWildSymbolId(blueprint);
    const [addWild, setAddWild] = useState(() => existingWilds.length === 0);
    // A scatter belongs to the reel model, not to one representation of it. Read the current source
    // once so the dialog can offer the right placement, the right per-reel control (or none when the
    // source is shared across reels) and an honest trigger estimate.
    const reelModel = describeReelModel(blueprint);
    const perReelSelection = reelModel.perReelSelection;
    const literalStrips = reelModel.mode === "reelStrips";
    const reelStripLengths = literalStrips ? reelModel.reelLengths : [];
    const [selectedReels, setSelectedReels] = useState<number[]>(() =>
        perReelSelection ? defaultScatterReels(reelModel.reelCount) : []);
    // The optional wild starter appends one stop to each literal reel (unless that reel already has
    // the wild). Include that stop in the local trigger preview and in the demo-reel target so the
    // one-click starter still fits the 25,000-outcome exact-preview cap.
    const wildAlreadyOnEveryReel = literalStrips
        && Array.isArray(blueprint.reelStrips)
        && blueprint.reelStrips.length > 0
        && blueprint.reelStrips.every((strip) => Array.isArray(strip) && strip.includes(wildSymbolId));
    const wildAddsStop = literalStrips && addWild && !wildAlreadyOnEveryReel;
    const [longerDemoReels, setLongerDemoReels] = useState(true);
    const canUseLongerDemoReels = literalStrips && selectedReels.length > 0 && selectedReels.length <= 3;
    const useLongerDemoReels = literalStrips && longerDemoReels && canUseLongerDemoReels;
    // Repeating each selected strip preserves its symbol proportions, so the base-game mix is not
    // silently changed. With a wild appended to every reel, the selected strips need one fewer stop
    // than the old 10-stop target to stay under the 25,000-outcome exact-preview cap.
    const demoStopTarget = wildAddsStop ? wildAwareDemoStopTarget(selectedReels.length) : 10;
    const effectiveReelStripLengths = useLongerDemoReels
        ? reelStripLengths.map((length, index) =>
            selectedReels.includes(index) && length > 0
                ? Math.max(length, demoStopTarget)
                : length,
        )
        : reelStripLengths;
    const previewReelStripLengths = literalStrips
        ? effectiveReelStripLengths.map((length) => wildAddsStop && length > 0 ? length + 1 : length)
        : [];
    const effectiveOutcomeSpace = literalStrips
        ? previewReelStripLengths.reduce((product, length) => product * Math.max(1, length), 1)
        : 0;
    // A new demo must not start above 100% RTP with an unbounded retrigger tail. On the 5-stop starter
    // with the longer demo reels these awards land in the normal range; the exact preview below
    // remains the authority and shows the actual total for the current reels.
    const [awards, setAwards] = useState<Record<number, number | string>>(() => ({
        3: existing?.awardsByCount["3"] ?? 7,
        4: existing?.awardsByCount["4"] ?? 10,
        5: existing?.awardsByCount["5"] ?? 13,
    }));
    // A cap is part of the safe demo default for a *new* feature. An existing authored choice is
    // preserved (including an explicitly uncapped one); clearing the field still opts into the
    // uncapped path explicitly.
    const [maxFreeGames, setMaxFreeGames] = useState<number | string | undefined>(() =>
        existing === undefined ? 50 : existing.maxFreeGames,
    );
    // User-facing starting points. The exact preview still decides whether a choice is safe for
    // the current reels; these presets only save the author from inventing award/cap numbers first.
    const [awardPreset, setAwardPreset] = useState<"safe" | "conservative" | "generous" | "custom">(
        existing === undefined ? "safe" : "custom",
    );
    const applyAwardPreset = (value: string): void => {
        const preset = value as "safe" | "conservative" | "generous" | "custom";
        setAwardPreset(preset);
        if (preset === "safe") {
            setAwards({3: 7, 4: 10, 5: 13});
            setMaxFreeGames(50);
        } else if (preset === "conservative") {
            setAwards({3: 3, 4: 5, 5: 8});
            setMaxFreeGames(25);
        } else if (preset === "generous") {
            setAwards({3: 10, 4: 15, 5: 25});
            setMaxFreeGames(100);
        }
    };
    const [detailsOpen, setDetailsOpen] = useState(false);
    const rows = typeof blueprint.rows === "number" && blueprint.rows > 0 ? blueprint.rows : 3;
    const parsedAwards = {
        3: Number(awards[3] ?? 0),
        4: Number(awards[4] ?? 0),
        5: Number(awards[5] ?? 0),
    };
    const invalidAward = [3, 4, 5].some((count) => !Number.isFinite(parsedAwards[count as 3 | 4 | 5]) || parsedAwards[count as 3 | 4 | 5] < 0);
    const parsedMaxFreeGames = maxFreeGames === "" || maxFreeGames === undefined ? undefined : Number(maxFreeGames);
    const invalidMaxFreeGames =
        parsedMaxFreeGames !== undefined && (!Number.isSafeInteger(parsedMaxFreeGames) || parsedMaxFreeGames < 1);
    // The local estimate mirrors literal strips only. Generated, weighted and sequence models are
    // enumerated by the exact server check, which is already the authority for the final numbers.
    const localPreview = literalStrips
        ? previewScatterFreeGamesSetup({
            rows,
            reelStripLengths: previewReelStripLengths,
            selectedReels,
            awards: invalidAward ? {3: 0, 4: 0, 5: 0} : parsedAwards,
        })
        : undefined;
    const fetchImpl = useStudioApi();
    const [exactPreview, setExactPreview] = useState<ExactPreviewState>({status: "idle"});
    const [exactProgress, setExactProgress] = useState<{processed: bigint; total: bigint}>();
    const [exactElapsedSeconds, setExactElapsedSeconds] = useState(0);
    const exactLifecycle = useRef({generation: 0, active: undefined as AbortController | undefined});
    useEffect(() => {
        const lifecycleRef = exactLifecycle.current;
        lifecycleRef.generation++;
        lifecycleRef.active?.abort();
        lifecycleRef.active = undefined;
        setExactPreview({status: "idle"});
        setExactProgress(undefined);
        return () => {
            lifecycleRef.generation++;
            lifecycleRef.active?.abort();
        };
    }, [blueprint, symbolId, selectedReels, awards, maxFreeGames, longerDemoReels, fetchImpl]);
    // The exact request is opaque server work with no progress channel. An elapsed clock is the honest
    // signal that it is still running, especially once a 25,000-outcome preview passes a few seconds.
    useEffect(() => {
        if (exactPreview.status !== "loading") {
            setExactElapsedSeconds(0);
            return undefined;
        }
        const startedAt = Date.now();
        setExactElapsedSeconds(0);
        const timer = window.setInterval(() => {
            setExactElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
        }, 1000);
        return () => window.clearInterval(timer);
    }, [exactPreview.status]);
    const symbols = asStringList(blueprint.symbols);
    const trimmedId = symbolId.trim();
    const scatterReelCount = perReelSelection ? selectedReels.length : reelModel.reelCount;
    let error: string | undefined;
    if (trimmedId.length === 0) {
        error = "Enter a symbol id for the new scatter.";
    } else if (symbols.includes(trimmedId)) {
        error = `Symbol "${trimmedId}" already exists. Choose a new id, or mark the existing symbol as a scatter in Symbols.`;
    } else if (scatterReelCount < 3) {
        error = perReelSelection
            ? "Select at least three reels: the 3/4/5-scatter award table needs three visible scatters to trigger."
            : `This design has ${reelModel.reelCount} reels; the 3/4/5-scatter award table needs at least three.`;
    } else if (invalidAward) {
        error = "Enter a non-negative number of free games for each award.";
    } else if (invalidMaxFreeGames) {
        error = "Enter a whole-number free-games cap of at least 1, or leave the cap blank.";
    } else if (localPreview !== undefined && localPreview.retriggerFactor >= 1 && parsedMaxFreeGames === undefined) {
        error = "This setup can retrigger without a hard cap: trigger probability × average award ≥ 1 would leave total RTP unbounded. Reduce the awards, use fewer scatter reels, or set a maximum free-games cap.";
    }
    const applyToDraft = (draft: Record<string, unknown>): void => {
        if (useLongerDemoReels) repeatSelectedReelStrips(draft, selectedReels, demoStopTarget, {exactLength: true});
        applyScatterFreeGamesSetup(draft, trimmedId, perReelSelection ? selectedReels : [], parsedAwards, {
            maxFreeGames: parsedMaxFreeGames,
        });
        // Apply the wild after the scatter: the replacement helper prefers an unpaid symbol, so adding
        // the wild first would make it the likely stop replaced by the scatter.
        if (addWild) placeWildOnEveryReel(draft, wildSymbolId);
    };
    const calculateExactRtp = (): void => {
        if (error !== undefined) return;
        exactLifecycle.current.active?.abort();
        const controller = new AbortController();
        exactLifecycle.current.active = controller;
        const generation = ++exactLifecycle.current.generation;
        const isCurrent = (): boolean => exactLifecycle.current.generation === generation && !controller.signal.aborted;
        const draft = JSON.parse(JSON.stringify(blueprint)) as Record<string, unknown>;
        applyToDraft(draft);
        setExactPreview({status: "loading"});
        setExactProgress(undefined);
        previewBlueprintMath(fetchImpl, draft, controller.signal, (processed, total) => {
            if (isCurrent()) setExactProgress({processed, total});
        })
            .then((view) => {
                if (!isCurrent()) return;
                setExactPreview(view.status === "ok" ? {status: "ok", view} : {status: "unavailable", message: view.message});
            })
            .catch((failure: unknown) => {
                if (isCurrent()) setExactPreview({status: "error", message: errorMessage(failure)});
            })
            .finally(() => {
                if (isCurrent()) setExactProgress(undefined);
            });
    };
    const exactEtaSeconds =
        exactProgress !== undefined &&
        exactProgress.total > 0n &&
        exactProgress.processed > 0n &&
        exactProgress.processed < exactProgress.total &&
        exactElapsedSeconds >= 5
            ? Math.max(
                1,
                Math.round(
                    (exactElapsedSeconds / Number(exactProgress.processed)) *
                        Number(exactProgress.total - exactProgress.processed),
                ),
            )
            : undefined;
    const exactFreeGames = exactPreview.status === "ok" && exactPreview.view.freeGamesRtp.status === "available"
        ? exactPreview.view.freeGamesRtp
        : undefined;
    const exactWholeRoundMaxUpperBound =
        exactPreview.status === "ok" &&
        exactFreeGames !== undefined &&
        exactFreeGames.maxFreeGames !== undefined &&
        Number.isFinite(exactPreview.view.analysis.maxWin)
            ? (exactPreview.view.analysis.maxWin * (1 + exactFreeGames.maxFreeGames)) / exactPreview.view.stake
            : undefined;
    const exactWarning = exactPreview.status === "ok"
        ? describeRtpSanityWarning(exactFreeGames?.totalRtp ?? exactPreview.view.analysis.rtp)
        : undefined;
    let starterMathNote: string | undefined;
    if (localPreview === undefined) {
        starterMathNote = undefined;
    } else if (parsedMaxFreeGames !== undefined && Number.isSafeInteger(parsedMaxFreeGames) && parsedMaxFreeGames >= 1) {
        starterMathNote = `The ${parsedMaxFreeGames}-free-game cap keeps total RTP finite even when the retrigger factor is 1 or higher.`;
    } else if (localPreview.expectedFreeSpins === undefined) {
        starterMathNote = "The retrigger series does not converge; this starter would have unbounded total RTP.";
    } else {
        starterMathNote = `Expected free spins per trigger including retriggers: ${localPreview.expectedFreeSpins.toFixed(4)}.`;
    }
    const highScatterFrequency = localPreview !== undefined && localPreview.triggerProbability > 0.02;
    const addDemoTitle = exactPreview.status === "loading"
        ? "Wait for the exact RTP calculation to finish, or cancel it before adding."
        : undefined;
    const reelLengthDescription = reelModel.reelLengths.length === 0
        ? ""
        : new Set(reelModel.reelLengths).size === 1
            ? `${reelModel.reelLengths[0]} stops on each of ${reelModel.reelLengths.length} reels`
            : `${reelModel.reelLengths.join(" / ")} stops across the reels`;
    const reelModelLabels: Record<ReelGenerationMode, string> = {
        default: "engine default reels",
        reelStrips: "manual reel strips",
        symbolWeights: "shared symbol weights",
        reelStripGeneration: "per-reel generated reels",
        reelSequences: "whole-sequence reels",
    };
    const placementDescription = perReelSelection
        ? literalStrips
            ? `${reelLengthDescription}. One stop per selected reel is replaced.`
            : reelModel.mode === "reelSequences"
                ? "The scatter is appended to every variant of the selected reels."
                : "Selected reels gain one scatter stop."
        : reelModel.mode === "default"
            ? `The engine builds every strip and puts 3 scatter stops on each of ${reelModel.reelCount} reels.`
            : `The scatter gets weight 1 in the shared weights, so all ${reelModel.reelCount} reels can show it.`;
    const wildPlacementDescription = literalStrips
        ? "One wild stop on every reel."
        : reelModel.mode === "symbolWeights"
            ? "Weight 1 in the shared symbol weights."
            : reelModel.mode === "default"
                ? "The engine places wilds on every reel."
                : "Added to every reel.";
    const metricExactRtp = exactFreeGames !== undefined
        ? `${formatAnalysisNumber(exactFreeGames.totalRtp * 100, 2)}%`
        : exactPreview.status === "ok"
            ? `${formatAnalysisNumber(exactPreview.view.analysis.rtp * 100, 2)}%`
            : exactPreview.status === "loading"
                ? "…"
                : "—";
    const exactRtpHint = exactFreeGames !== undefined
        ? "whole round"
        : exactPreview.status === "ok"
            ? "paid spins only"
            : exactPreview.status === "loading"
                ? "running"
                : "not checked";
    const cancelExactRtp = (): void => {
        exactLifecycle.current.generation++;
        exactLifecycle.current.active?.abort();
        exactLifecycle.current.active = undefined;
        setExactPreview({status: "idle"});
        setExactProgress(undefined);
    };
    const progressPercent = exactProgress !== undefined && exactProgress.total > 0n
        ? Number((exactProgress.processed * 10_000n) / exactProgress.total) / 100
        : 0;
    return (
        <Modal
            opened={opened}
            onClose={onClose}
            title="Scatter + free games"
            size="xl"
            styles={{body: {display: "flex", flexDirection: "column", maxHeight: "82vh", overflow: "hidden"}}}
            data-pokie-free-games-dialog="true"
        >
            <div className="studio-fg-scroll" data-pokie-free-games-scroll="true">
                <Stack gap="md">
                    <Text size="sm" c="dimmed">
                        Adds a scatter symbol, turns on free games and tunes the awards.
                        The starting values are a demo, not a balanced game.
                    </Text>

                    <div className="studio-fg-grid">
                        <Paper withBorder radius="md" p="md" component="section" aria-label="Scatter">
                            <Stack gap="sm">
                                <Group gap={8}>
                                    <span className="studio-fg-step" aria-hidden="true">1</span>
                                    <Text fw={600} size="sm">Scatter</Text>
                                </Group>
                                <TextInput
                                    label="Scatter symbol id"
                                    value={symbolId}
                                    onChange={(event) => setSymbolId(event.currentTarget.value)}
                                    autoFocus
                                />
                                <div>
                                    <Text className="studio-fg-label" size="xs" c="dimmed" fw={600}>
                                        {perReelSelection ? "Reels carrying the scatter" : "Scatter placement"}
                                    </Text>
                                    {perReelSelection ? (
                                        <>
                                            <Chip.Group
                                                multiple
                                                value={selectedReels.map(String)}
                                                onChange={(values) => setSelectedReels(values.map(Number))}
                                            >
                                                <Group gap={6} mt={6}>
                                                    {Array.from({length: reelModel.reelCount}, (_, index) => (
                                                        <Chip key={index} value={String(index)} size="sm" radius="sm" variant="light">
                                                            Reel {index + 1}
                                                        </Chip>
                                                    ))}
                                                </Group>
                                            </Chip.Group>
                                            <Text size="xs" c="dimmed" mt={6}>{placementDescription}</Text>
                                        </>
                                    ) : (
                                        <>
                                            <Text size="sm" fw={600} mt={6}>All {reelModel.reelCount} reels</Text>
                                            <Text size="xs" c="dimmed" mt={2}>{placementDescription}</Text>
                                        </>
                                    )}
                                </div>
                                <Switch
                                    label={`Also add "${wildSymbolId}" as a Wild`}
                                    description={wildPlacementDescription}
                                    checked={addWild}
                                    onChange={(event) => setAddWild(event.currentTarget.checked)}
                                    data-pokie-wild-starter="true"
                                />
                                {literalStrips && (
                                    <Switch
                                        label="Longer demo reels"
                                        description={`${demoStopTarget} stops on each scatter reel.`}
                                        checked={useLongerDemoReels}
                                        disabled={!canUseLongerDemoReels}
                                        onChange={(event) => setLongerDemoReels(event.currentTarget.checked)}
                                    />
                                )}
                                {literalStrips && selectedReels.length > 3 && (
                                    <Text size="xs" c="dimmed">Longer reels support up to 3 scatter reels.</Text>
                                )}
                            </Stack>
                        </Paper>

                        <Paper withBorder radius="md" p="md" component="section" aria-label="Awards">
                            <Stack gap="sm">
                                <Group gap={8}>
                                    <span className="studio-fg-step" aria-hidden="true">2</span>
                                    <Text fw={600} size="sm">Awards</Text>
                                </Group>
                                <Text className="studio-fg-label" size="xs" c="dimmed" fw={600}>Starting values</Text>
                                <SegmentedControl
                                    className="studio-fg-segmented"
                                    fullWidth
                                    size="xs"
                                    value={awardPreset}
                                    onChange={applyAwardPreset}
                                    data={[
                                        {label: MECHANIC_PRESET_LABELS.safe, value: "safe"},
                                        {label: MECHANIC_PRESET_LABELS.conservative, value: "conservative"},
                                        {label: MECHANIC_PRESET_LABELS.generous, value: "generous"},
                                        {label: "Custom", value: "custom"},
                                    ]}
                                />
                                <SimpleGrid cols={3} spacing="xs">
                                    {([3, 4, 5] as const).map((count) => (
                                        <NumberInput
                                            key={count}
                                            label={`${count} scatters`}
                                            aria-label={`${count} scatters free games awarded`}
                                            min={0}
                                            value={awards[count]}
                                            onChange={(value) => {
                                                setAwardPreset("custom");
                                                setAwards((current) => ({...current, [count]: value}));
                                            }}
                                        />
                                    ))}
                                </SimpleGrid>
                                <NumberInput
                                    label="Free-game cap"
                                    aria-label="Maximum free games per feature"
                                    placeholder="No cap"
                                    description="Blank = uncapped; retriggers can run indefinitely."
                                    min={1}
                                    value={maxFreeGames}
                                    onChange={(value) => {
                                        setAwardPreset("custom");
                                        setMaxFreeGames(value);
                                    }}
                                />
                                {scatterReelCount < 5 && (
                                    <Text size="xs" c="dimmed">
                                        Unlisted counts pay zero; 4- and 5-scatter awards need 4 and 5 reels.
                                    </Text>
                                )}
                            </Stack>
                        </Paper>
                    </div>

                    <Paper withBorder radius="md" p="md" component="section" aria-label="Preview">
                        <Group justify="space-between" align="flex-start" gap="md">
                            <div className="studio-fg-metrics">
                                <Metric
                                    label="Trigger"
                                    value={localPreview === undefined ? "—" : `${(localPreview.triggerProbability * 100).toFixed(2)}%`}
                                    hint={localPreview === undefined ? undefined : "per 100 spins"}
                                />
                                <Metric
                                    label="Average award"
                                    value={localPreview === undefined ? "—" : localPreview.expectedAward.toFixed(2)}
                                    hint={localPreview === undefined ? undefined : "free games"}
                                />
                                <Metric
                                    label="Retrigger"
                                    value={localPreview === undefined ? "—" : localPreview.retriggerFactor.toFixed(2)}
                                    hint={localPreview === undefined
                                        ? undefined
                                        : localPreview.retriggerFactor >= 1 ? "needs a cap" : "safe below 1"}
                                />
                                <Metric label="Exact RTP" value={metricExactRtp} hint={exactRtpHint} emphasis />
                            </div>
                            <Button
                                variant="default"
                                size="xs"
                                onClick={calculateExactRtp}
                                loading={exactPreview.status === "loading"}
                                disabled={error !== undefined}
                            >
                                Calculate exact RTP
                            </Button>
                        </Group>

                        {exactPreview.status === "loading" && (
                            <Stack gap={6} mt="sm">
                                <Group justify="space-between" gap="xs">
                                    <Text size="xs" c="dimmed" role="status" aria-live="polite">
                                        Enumerating this setup… {exactElapsedSeconds}s
                                        {exactEtaSeconds === undefined ? "" : ` · about ${exactEtaSeconds}s left`}
                                    </Text>
                                    <Button size="compact-xs" variant="subtle" color="gray" onClick={cancelExactRtp}>
                                        Cancel
                                    </Button>
                                </Group>
                                {exactProgress !== undefined && exactProgress.total > 0n && (
                                    <Progress value={progressPercent} aria-label="Exact RTP progress" size="sm" />
                                )}
                                {exactProgress !== undefined && (
                                    <Text size="xs" c="dimmed">
                                        {exactProgress.processed === exactProgress.total
                                            ? "All raw combinations enumerated; finalizing the exact analysis…"
                                            : `${exactProgress.processed.toLocaleString("en-US")} / ${exactProgress.total.toLocaleString("en-US")} raw combinations`}
                                    </Text>
                                )}
                                {exactProgress === undefined && (
                                    <Text size="xs" c="dimmed">Preparing the exact enumeration…</Text>
                                )}
                                <Text size="xs" c="dimmed">Add unlocks when the check finishes, or cancel it and add now.</Text>
                            </Stack>
                        )}

                        {exactPreview.status === "unavailable" && (
                            <Alert color="yellow" variant="light" mt="sm" title="Exact RTP is unavailable for this setup">
                                {exactPreview.message}
                            </Alert>
                        )}
                        {exactPreview.status === "error" && (
                            <ErrorState message="Could not calculate exact RTP for this setup." detail={exactPreview.message} />
                        )}
                        {exactPreview.status === "ok" && (
                            <Alert
                                mt="sm"
                                color={exactWarning === undefined ? "blue" : "yellow"}
                                variant="light"
                                title="Exact RTP for this setup"
                            >
                                {exactFreeGames !== undefined ? (
                                    <Text size="sm">
                                        Total RTP {formatAnalysisNumber(exactFreeGames.totalRtp * 100, 4)}% ={" "}
                                        {formatAnalysisNumber(exactFreeGames.baseRtp * 100, 4)}% paid-spin +{" "}
                                        {formatAnalysisNumber(exactFreeGames.featureRtp * 100, 4)}% free games.
                                    </Text>
                                ) : (
                                    <Text size="sm">
                                        Paid-spin RTP {formatAnalysisNumber(exactPreview.view.analysis.rtp * 100, 4)}%.
                                        {exactPreview.view.freeGamesRtp.status === "available" ? "" : ` ${exactPreview.view.freeGamesRtp.reason}`}
                                    </Text>
                                )}
                                {exactFreeGames !== undefined && (
                                    <Text size="sm" mt={4}>
                                        Max whole-round win:{" "}
                                        {exactFreeGames.maxFreeGames === undefined
                                            ? "unbounded without a cap"
                                            : `${formatAnalysisNumber(exactWholeRoundMaxUpperBound ?? 0, 4)}× bet (upper bound with cap)`}.
                                    </Text>
                                )}
                                {exactFreeGames?.wholeRound !== undefined && (
                                    <Text size="sm" mt={4}>
                                        Whole-round hit frequency:{" "}
                                        <strong>{formatAnalysisNumber(exactFreeGames.wholeRound.hitFrequency * 100, 4)}%</strong>;
                                        whole-round volatility:{" "}
                                        <strong>{formatAnalysisNumber(exactFreeGames.wholeRound.standardDeviation, 4)}</strong> σ.
                                    </Text>
                                )}
                                {exactWarning !== undefined && <Text size="sm" mt={4}>{exactWarning}</Text>}
                                <Text size="xs" c="dimmed" mt={4}>Draft only — nothing was saved.</Text>
                            </Alert>
                        )}
                    </Paper>

                    {error !== undefined && (
                        <Alert color="red" variant="light" title="Not ready to add">
                            <Text size="sm">{error}</Text>
                            {localPreview !== undefined && localPreview.retriggerFactor >= 1 && parsedMaxFreeGames === undefined && (
                                <Button
                                    size="xs"
                                    variant="light"
                                    color="red"
                                    mt="xs"
                                    onClick={() => {
                                        setAwardPreset("custom");
                                        setMaxFreeGames(50);
                                    }}
                                >
                                    Use a 50-free-game cap
                                </Button>
                            )}
                        </Alert>
                    )}

                    {highScatterFrequency && (
                        <Alert color="yellow" variant="light" title="Scatter frequency is high for production">
                            <Text size="sm">
                                {(localPreview.triggerProbability * 100).toFixed(4)}% trigger per spin. Lengthen the reels; a cap only bounds retriggers.
                            </Text>
                            <Anchor
                                href="#/docs/reel-strip-generation"
                                target="_blank"
                                rel="noreferrer"
                                size="sm"
                                mt={4}
                                display="block"
                            >
                                Reel-strip generation
                            </Anchor>
                        </Alert>
                    )}

                    {useLongerDemoReels && effectiveOutcomeSpace > 25_000 && (
                        <Text size="xs" c="dimmed">
                            {effectiveOutcomeSpace.toLocaleString("en-US")} combinations exceeds the 25,000-outcome exact-preview cap.
                            Turn off longer demo reels or use Simulation.
                        </Text>
                    )}

                    <div>
                        <UnstyledButton
                            className="studio-fg-details-toggle"
                            onClick={() => setDetailsOpen((current) => !current)}
                            aria-expanded={detailsOpen}
                        >
                            <span>Math details</span>
                            <IconChevronDown
                                size={14}
                                stroke={1.7}
                                className={detailsOpen ? "studio-fg-details-chevron is-open" : "studio-fg-details-chevron"}
                                aria-hidden="true"
                            />
                        </UnstyledButton>
                        <Collapse expanded={detailsOpen}>
                            {localPreview === undefined ? (
                                <Text size="xs" c="dimmed" mt={6}>
                                    The exact check evaluates {reelModelLabels[reelModel.mode]}; the local strip
                                    estimate only applies to literal strips.
                                </Text>
                            ) : (
                                <>
                                    <Text size="xs" c="dimmed" mt={6}>
                                        Trigger probability: {(localPreview.triggerProbability * 100).toFixed(4)}%;
                                        average award {localPreview.expectedAward.toFixed(4)} free games;
                                        retrigger factor {localPreview.retriggerFactor.toFixed(4)}. {starterMathNote}
                                    </Text>
                                    <Text size="xs" c="dimmed" mt={4}>
                                        {reelLengthDescription}. A quick demo works with these strips; production needs a rarer scatter.
                                    </Text>
                                </>
                            )}
                        </Collapse>
                    </div>
                </Stack>
            </div>
            <Group
                className="studio-fg-actions"
                justify="flex-end"
                pt="sm"
                style={{borderTop: "1px solid var(--mantine-color-default-border)"}}
                data-pokie-free-games-actions="true"
            >
                <Button variant="default" onClick={onClose}>Cancel</Button>
                <Button
                    disabled={error !== undefined || exactPreview.status === "loading"}
                    title={addDemoTitle}
                    onClick={() => {
                        mutate((draft) => applyToDraft(draft));
                        onAdded?.();
                        onClose();
                    }}
                >
                    Add scatter and free games
                </Button>
            </Group>
        </Modal>
    );
}
