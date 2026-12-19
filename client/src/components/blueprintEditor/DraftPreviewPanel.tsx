import {Button, Text} from "@mantine/core";
import {IconAlertTriangle, IconArrowsShuffle, IconFlag, IconPlayerPlay, IconRefresh} from "@tabler/icons-react";
import {useEffect, useMemo, useState} from "react";
import {
    deriveAvailableBetModeIds,
    deriveAvailableBets,
    deriveBetModeId,
    deriveFeatureCounters,
    deriveLineDefinitions,
    derivePaytableView,
} from "@fromstan/pokie-core/client/player";
import {readFreeGames} from "../../domain/blueprintFormOps";
import {BLUEPRINT_SECTIONS, type BlueprintSectionId} from "../../domain/interpret/BlueprintSections";
import {describeRoundRecord} from "../../domain/interpret/Replay";
import {describeRuntimeSessionScreen} from "../../domain/interpret/Runtime";
import {useDraftPreviewSession} from "../../hooks/useDraftPreviewSession";
import {GameScreenView} from "../common/GameScreenView";
import {LoadingState} from "../common/LoadingState";
import {describeRoundPresentation} from "../common/roundPresentation";
import {symbolArtworkFromBlueprint} from "../common/SymbolPresentation";
import {PreviewScenariosButton, PreviewScenariosPanel, readPreviewSymbolScenarios} from "./PreviewScenarios";

function Blocker({
    checking,
    blockReason,
    blockingIssues,
    onOpenSummary,
    onOpenSection,
}: {
    checking: boolean;
    blockReason?: string;
    blockingIssues: Array<{section?: BlueprintSectionId; message: string}>;
    onOpenSummary?: () => void;
    onOpenSection?: (section: BlueprintSectionId) => void;
}) {
    const issues = blockingIssues;
    return (
        <section className="studio-preview-blocker" data-pokie-preview-blocked="true">
            {checking ? (
                <LoadingState label="Checking the design…" />
            ) : (
                <>
                    <span className="studio-preview-blocker-icon" aria-hidden="true"><IconPlayerPlay size={24} stroke={1.7} /></span>
                    <Text fw={700}>Finish the design first</Text>
                    {issues.length > 0 ? (
                        <ul className="studio-preview-issue-list" data-pokie-preview-issues="true">
                            {issues.map((issue, index) => {
                                const label = issue.section === undefined
                                    ? undefined
                                    : BLUEPRINT_SECTIONS.find((section) => section.id === issue.section)?.label;
                                return (
                                    <li key={`${issue.section ?? "other"}-${index}`}>
                                        {label !== undefined && issue.section !== undefined && onOpenSection !== undefined ? (
                                            <button
                                                type="button"
                                                className="studio-preview-issue-section"
                                                onClick={() => onOpenSection(issue.section as BlueprintSectionId)}
                                            >
                                                {label}
                                            </button>
                                        ) : label !== undefined ? (
                                            <span className="studio-preview-issue-section">{label}</span>
                                        ) : null}
                                        <span>{issue.message}</span>
                                    </li>
                                );
                            })}
                        </ul>
                    ) : blockReason !== undefined && <Text size="sm" c="dimmed">{blockReason}</Text>}
                    {onOpenSummary !== undefined && (
                        <Button size="sm" variant="default" onClick={onOpenSummary}>Open Overview</Button>
                    )}
                </>
            )}
        </section>
    );
}

function formatMetric(value: number | undefined): string {
    if (value === undefined || !Number.isFinite(value)) return "—";
    return value.toLocaleString("en-US", {minimumFractionDigits: 2, maximumFractionDigits: 2});
}

export function DraftPreviewPanel({
    blueprint,
    active,
    ready,
    checking = false,
    blockReason,
    blockingIssues = [],
    onOpenSummary,
    onOpenSection,
}: {
    blueprint: Record<string, unknown>;
    active: boolean;
    ready: boolean;
    checking?: boolean;
    blockReason?: string;
    blockingIssues?: Array<{section?: BlueprintSectionId; message: string}>;
    onOpenSummary?: () => void;
    onOpenSection?: (section: BlueprintSectionId) => void;
}) {
    const {phase, session, sessionId, message, busy, activity, spin, runScenario, restart} = useDraftPreviewSession({blueprint, active, ready});
    const [selectedBet, setSelectedBet] = useState<number>();
    const [selectedMode, setSelectedMode] = useState<string>();
    const [scenariosOpen, setScenariosOpen] = useState(false);
    const raw = session as Record<string, unknown> | undefined;
    const presentation = useMemo(
        () => session === undefined ? undefined : describeRoundPresentation(
            session.debug?.stateBefore,
            session.debug?.stateAfter,
            session.debug?.artifact?.betMode,
            undefined,
            session as Record<string, unknown>,
        ),
        [session],
    );
    const artifact = useMemo(
        () => session?.debug?.artifact === undefined ? undefined : describeRoundRecord(session.debug.artifact),
        [session],
    );
    const availableBets = useMemo(
        () => deriveAvailableBets(presentation?.availableBets ?? raw?.availableBets),
        [presentation, raw],
    );
    const availableModes = useMemo(
        () => deriveAvailableBetModeIds(presentation?.availableModeIds ?? raw?.availableBetModeIds ?? raw?.availableModeIds),
        [presentation, raw],
    );
    const primaryBet = presentation?.currentBet ?? (typeof session?.bet === "number" ? session.bet : undefined);
    const primaryMode = presentation?.currentModeId ?? deriveBetModeId(raw?.betModeId);

    useEffect(() => {
        setSelectedBet((previous) => previous !== undefined && availableBets.includes(previous)
            ? previous
            : primaryBet !== undefined && availableBets.includes(primaryBet)
                ? primaryBet
                : availableBets[0]);
    }, [availableBets, primaryBet, sessionId]);
    useEffect(() => {
        setSelectedMode((previous) => previous !== undefined && availableModes.includes(previous)
            ? previous
            : primaryMode !== undefined && availableModes.includes(primaryMode)
                ? primaryMode
                : availableModes[0]);
    }, [availableModes, primaryMode, sessionId]);

    const symbolScenarios = useMemo(() => readPreviewSymbolScenarios(blueprint), [blueprint]);
    const hasFreeGames = useMemo(() => readFreeGames(blueprint) !== undefined, [blueprint]);

    if (!ready) {
        return (
            <Blocker
                checking={checking}
                blockReason={blockReason}
                blockingIssues={blockingIssues}
                onOpenSummary={onOpenSummary}
                onOpenSection={onOpenSection}
            />
        );
    }

    const bet = selectedBet ?? primaryBet ?? availableBets[0];
    const mode = selectedMode !== undefined && availableModes.includes(selectedMode)
        ? selectedMode
        : primaryMode !== undefined && availableModes.includes(primaryMode)
            ? primaryMode
            : availableModes[0];
    const artwork = symbolArtworkFromBlueprint(blueprint);
    const pending = session?.logicalRound?.status === "pending";
    const screen = session === undefined ? [] : describeRuntimeSessionScreen(session) ?? artifact?.screen ?? [];
    const visibleRowCoverage = session?.logicalRound?.currentStep?.visibleRowCoverage
        ?? (Array.isArray(raw?.visibleRowCoverage) ? raw.visibleRowCoverage as number[] : undefined);
    const totalWin = session?.logicalRound?.currentStep?.totalWin
        ?? (typeof session?.win === "number" ? session.win : typeof raw?.totalWin === "number" ? raw.totalWin : 0);
    const payoutMultiplier = session !== undefined && typeof session.bet === "number" && session.bet !== 0
        ? totalWin / session.bet
        : 0;
    const statusText = activity === "scenario"
        ? "Searching scenarios…"
        : message;

    return (
        <div className="studio-preview-stage" data-pokie-preview-state={phase}>
            {phase !== "ready" && phase !== "error" && (
                <div className="studio-preview-pending" data-pokie-preview-loading="true">
                    <LoadingState label="Building preview…" />
                </div>
            )}
            {phase === "error" && (
                <div className="studio-preview-pending studio-preview-pending--error" data-pokie-preview-error="true">
                    <span className="studio-preview-blocker-icon" aria-hidden="true"><IconAlertTriangle size={24} stroke={1.7} /></span>
                    <Text fw={700}>Couldn&apos;t build this preview</Text>
                    <Text size="sm" c="dimmed">{message ?? "The design could not be loaded."}</Text>
                    <Button variant="default" onClick={restart}>Try again</Button>
                </div>
            )}
            {phase === "ready" && session !== undefined && (
                <div className="studio-preview-player studio-preview-card" data-pokie-preview-player="true">
                    <GameScreenView
                        key={sessionId ?? "preview"}
                        logicalRound={session.logicalRound}
                        sequenceSelections={session.sequenceSelections}
                        sequenceStatistics={session.sequenceStatistics}
                        screen={screen}
                        visibleRowCoverage={visibleRowCoverage}
                        wins={artifact?.wins}
                        credits={session.credits}
                        totalWin={totalWin}
                        payoutMultiplier={payoutMultiplier}
                        paytable={presentation?.paytable ?? derivePaytableView(raw?.paytable)}
                        featureCounters={presentation?.featureCounters ?? deriveFeatureCounters(raw ?? {})}
                        lines={presentation?.lines ?? deriveLineDefinitions(raw?.linesDefinitions)}
                        availableBets={availableBets}
                        currentBet={bet}
                        onSelectBet={setSelectedBet}
                        availableModeIds={availableModes}
                        currentModeId={mode}
                        onSelectMode={setSelectedMode}
                        artwork={artwork}
                        afterGrid={(
                            <div className="studio-preview-response">
                                <div className="studio-preview-hud" data-pokie-preview-hud="true">
                                    <div className="studio-preview-metric">
                                        <span className="studio-preview-metric-label">Credits</span>
                                        <span className="studio-preview-metric-value" data-pokie-preview-credits="true">{formatMetric(session.credits)}</span>
                                    </div>
                                    <div className="studio-preview-metric">
                                        <span className="studio-preview-metric-label">Win</span>
                                        <span className="studio-preview-metric-value">{formatMetric(totalWin)}</span>
                                    </div>
                                    <div className="studio-preview-metric">
                                        <span className="studio-preview-metric-label">Multiplier</span>
                                        <span className="studio-preview-metric-value">{formatMetric(payoutMultiplier)}<span className="studio-preview-metric-unit">×</span></span>
                                    </div>
                                    <div className="studio-preview-metric">
                                        <span className="studio-preview-metric-label">Bet</span>
                                        <span className="studio-preview-metric-value">{bet === undefined ? "—" : formatMetric(bet)}</span>
                                    </div>
                                </div>
                                <div className={`studio-preview-actions${pending ? " studio-preview-actions--pending" : ""}`}>
                                    <Button
                                        variant="filled"
                                        size="lg"
                                        radius="xl"
                                        className="studio-preview-spin"
                                        leftSection={pending ? <IconFlag size={18} stroke={1.8} aria-hidden="true" /> : <IconArrowsShuffle size={18} stroke={1.8} aria-hidden="true" />}
                                        disabled={busy}
                                        aria-busy={activity === "spin" || undefined}
                                        onClick={() => {
                                            setScenariosOpen(false);
                                            spin(false, {bet, mode});
                                        }}
                                        data-pokie-preview-spin="true"
                                    >
                                        {pending ? "Continue" : "Spin"}
                                    </Button>
                                    <PreviewScenariosButton
                                        open={scenariosOpen}
                                        disabled={busy || pending}
                                        loading={activity === "scenario"}
                                        onToggle={() => setScenariosOpen((open) => !open)}
                                    />
                                    {pending && (
                                        <Button
                                            variant="default"
                                            size="lg"
                                            radius="xl"
                                            className="studio-preview-finish"
                                            disabled={busy}
                                            onClick={() => {
                                                setScenariosOpen(false);
                                                spin(true, {bet, mode});
                                            }}
                                            data-pokie-preview-finish="true"
                                        >
                                            Finish round
                                        </Button>
                                    )}
                                    <Button
                                        variant="default"
                                        size="lg"
                                        radius="xl"
                                        className="studio-preview-restart"
                                        aria-label="Restart preview"
                                        leftSection={<IconRefresh size={17} stroke={1.7} aria-hidden="true" />}
                                        data-pokie-preview-restart="true"
                                        disabled={busy}
                                        onClick={() => {
                                            setScenariosOpen(false);
                                            setSelectedBet(undefined);
                                            setSelectedMode(undefined);
                                            restart();
                                        }}
                                    >
                                        Restart
                                    </Button>
                                </div>
                                <div className="studio-preview-status" role="status" aria-live="polite" data-pokie-preview-status="true">
                                    {statusText !== undefined && (
                                        <Text size="xs" role="alert" className="studio-preview-message">{statusText}</Text>
                                    )}
                                </div>
                                {scenariosOpen && (
                                    <PreviewScenariosPanel
                                        hasFreeGames={hasFreeGames}
                                        symbolScenarios={symbolScenarios}
                                        disabled={busy || pending}
                                        onRun={(kind, symbol) => {
                                            setScenariosOpen(false);
                                            if (kind === "symbol-win" && symbol !== undefined) {
                                                runScenario("symbol-win", {bet, mode, symbolId: symbol.symbolId, matchCount: symbol.matchCount});
                                            } else if (kind !== "symbol-win") {
                                                runScenario(kind, {bet, mode});
                                            }
                                        }}
                                    />
                                )}
                            </div>
                        )}
                    />
                </div>
            )}
        </div>
    );
}
