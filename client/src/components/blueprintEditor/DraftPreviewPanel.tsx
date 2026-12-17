import {ActionIcon, Button, Text, Tooltip} from "@mantine/core";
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
import {describeRoundRecord} from "../../domain/interpret/Replay";
import {describeRuntimeSessionScreen} from "../../domain/interpret/Runtime";
import {useDraftPreviewSession} from "../../hooks/useDraftPreviewSession";
import {GameScreenView} from "../common/GameScreenView";
import {LoadingState} from "../common/LoadingState";
import {describeRoundPresentation} from "../common/roundPresentation";
import {symbolArtworkFromBlueprint} from "../common/SymbolPresentation";

function Blocker({checking, blockReason, onOpenSummary}: {checking: boolean; blockReason?: string; onOpenSummary?: () => void}) {
    return (
        <section className="studio-preview-blocker" data-pokie-preview-blocked="true">
            {checking ? (
                <LoadingState label="Checking the design…" />
            ) : (
                <>
                    <span className="studio-preview-blocker-icon" aria-hidden="true"><IconPlayerPlay size={24} stroke={1.7} /></span>
                    <Text fw={700}>Finish the design first</Text>
                    {blockReason !== undefined && <Text size="sm" c="dimmed">{blockReason}</Text>}
                    {onOpenSummary !== undefined && (
                        <Button size="sm" variant="default" onClick={onOpenSummary}>Open Summary</Button>
                    )}
                </>
            )}
        </section>
    );
}

export function DraftPreviewPanel({
    blueprint,
    active,
    ready,
    checking = false,
    blockReason,
    onOpenSummary,
}: {
    blueprint: Record<string, unknown>;
    active: boolean;
    ready: boolean;
    checking?: boolean;
    blockReason?: string;
    onOpenSummary?: () => void;
}) {
    const {phase, session, sessionId, message, busy, spin, restart} = useDraftPreviewSession({blueprint, active, ready});
    const [selectedBet, setSelectedBet] = useState<number>();
    const [selectedMode, setSelectedMode] = useState<string>();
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

    if (!ready) {
        return <Blocker checking={checking} blockReason={blockReason} onOpenSummary={onOpenSummary} />;
    }

    const bet = selectedBet ?? primaryBet ?? availableBets[0];
    const mode = selectedMode ?? primaryMode ?? availableModes[0];
    const artwork = symbolArtworkFromBlueprint(blueprint);
    const pending = session?.logicalRound?.status === "pending";
    const screen = session === undefined ? [] : describeRuntimeSessionScreen(session) ?? artifact?.screen ?? [];
    const visibleRowCoverage = session?.logicalRound?.currentStep?.visibleRowCoverage
        ?? (Array.isArray(raw?.visibleRowCoverage) ? raw.visibleRowCoverage as number[] : undefined);
    const totalWin = session?.logicalRound?.currentStep?.totalWin ?? (typeof session?.win === "number" ? session.win : undefined);
    const payoutMultiplier = session !== undefined && typeof session.bet === "number" && session.bet !== 0
        && typeof totalWin === "number" ? totalWin / session.bet : undefined;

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
                <div className="studio-preview-player" data-pokie-preview-player="true">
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
                            <div className="studio-preview-controls">
                                <div className="studio-preview-actions">
                                    <Button
                                        size="lg"
                                        radius="xl"
                                        leftSection={pending ? <IconFlag size={18} stroke={1.8} aria-hidden="true" /> : <IconArrowsShuffle size={18} stroke={1.8} aria-hidden="true" />}
                                        loading={busy}
                                        onClick={() => spin(false, {bet, mode})}
                                        data-pokie-preview-spin="true"
                                    >
                                        {pending ? "Continue" : "Spin"}
                                    </Button>
                                    {pending && (
                                        <Button
                                            size="lg"
                                            radius="xl"
                                            variant="default"
                                            loading={busy}
                                            onClick={() => spin(true, {bet, mode})}
                                            data-pokie-preview-finish="true"
                                        >
                                            Finish round
                                        </Button>
                                    )}
                                    <Tooltip label="Restart preview" withArrow>
                                        <ActionIcon
                                            size="lg"
                                            radius="xl"
                                            variant="default"
                                            aria-label="Restart preview"
                                            data-pokie-preview-restart="true"
                                            disabled={busy}
                                            onClick={() => {
                                                setSelectedBet(undefined);
                                                setSelectedMode(undefined);
                                                restart();
                                            }}
                                        >
                                            <IconRefresh size={18} stroke={1.7} aria-hidden="true" />
                                        </ActionIcon>
                                    </Tooltip>
                                </div>
                                {message !== undefined && (
                                    <Text size="sm" c="dimmed" role="alert" className="studio-preview-message">{message}</Text>
                                )}
                            </div>
                        )}
                    />
                </div>
            )}
        </div>
    );
}
