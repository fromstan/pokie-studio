import type {LogicalRoundDelivery} from "@fromstan/pokie-core";
import {useLayoutEffect, useRef, useState, type ReactNode} from "react";
import {createPortal} from "react-dom";
import {
    createPlayerRoundElements,
    deriveWinHighlightsFromRoundRecordWins,
    renderPlayerRound,
    type FeatureCounter,
    type GenericRoundRecordWin,
    type LineDefinitionView,
    type PaytableView as PaytableViewData,
    type PlayerRoundElements,
} from "@fromstan/pokie-core/client/player";
import {useActiveSymbolArtwork, type SymbolArtwork} from "./SymbolPresentation";

// The one place Studio's round-inspection surfaces (Play, Replay -- recorded/recreated/simulation-
// sampled rounds, Session Spin -- an Outcome Source draw) actually mount src/client/player's
// own renderPlayerRound entrypoint, via refs -- not a second, independently-maintained React/Mantine
// re-presentation of the same screen/wins/paytable/bets/modes/features data (see this repo's own
// cli/client/main.ts and pokie-examples' src/ui/ui.ts for the two other consumers of that exact module).
// React only mounts Player's container elements and re-invokes that idempotent entrypoint when props
// change; it never composes individual player sections. Only a win's own already-computed
// winningPositions/metadata.definition are read (via deriveWinHighlightsFromRoundRecordWins) -- no win,
// line, or feature outcome is calculated here.
//
// A section only mounts at all when its caller actually has that data -- RoundRecord carries no
// paytable/bets/modes/feature-counter fields today (see PaytableView.tsx's own doc comment for the same
// story about paytable specifically), so those sections are simply absent for every current Studio
// caller, the same honest "not available" default src/client/player's own renderBetInfo/renderModeInfo
// already apply when a session never reports more than one choice.
export function CanonicalPlayerView({
    reelsSymbols,
    logicalRound,
    sequenceSelections,
    sequenceStatistics,
    wins,
    visibleRowCoverage,
    paytable,
    featureCounters,
    lines,
    availableBets,
    currentBet,
    onSelectBet,
    availableModeIds,
    currentModeId,
    onSelectMode,
    credits,
    totalWin,
    payoutMultiplier,
    artwork,
    afterGrid,
}: {
    reelsSymbols: string[][];
    logicalRound?: LogicalRoundDelivery;
    sequenceSelections?: readonly import("@fromstan/pokie-core").ReelSequenceSelection[];
    sequenceStatistics?: readonly import("@fromstan/pokie-core").ReelSequenceStatistics[];
    visibleRowCoverage?: readonly number[];
    wins?: readonly GenericRoundRecordWin[];
    paytable?: PaytableViewData;
    featureCounters?: FeatureCounter[];
    lines?: LineDefinitionView[];
    availableBets?: number[];
    currentBet?: number;
    onSelectBet?: (bet: number) => void;
    availableModeIds?: string[];
    currentModeId?: string;
    onSelectMode?: (modeId: string) => void;
    credits?: number;
    totalWin?: number;
    payoutMultiplier?: number;
    /** Optional in-memory Blueprint artwork map; omitted callers resolve the active project artwork. */
    artwork?: SymbolArtwork;
    /** Rendered inside the player card immediately after the grid and its round totals. */
    afterGrid?: ReactNode;
}) {
    const displayedScreen = logicalRound?.currentStep ? logicalRound.currentStep.screen.map(reel => [...reel]) as string[][] : reelsSymbols;
    const displayedWins = logicalRound?.currentStep?.wins ?? wins;
    const displayedWin = logicalRound?.currentStep?.totalWin ?? totalWin;
    // A saved cascade delivery can show a zero-win step after its subround was already settled.
    // Normalize that step's win to the entry bet, never to the caller's aggregate artifact ratio.
    const rawMultiplier = logicalRound?.currentStep
        ? logicalRound.currentStep.totalWin / logicalRound.entry.bet
        : payoutMultiplier;
    // A free spin has stake 0, so "win / stake" is not a meaningful multiplier. A positive win next
    // to a literal "0.00×" reads as a contradiction; hide the row rather than inventing a ratio.
    const displayedMultiplier = rawMultiplier !== undefined && Number.isFinite(rawMultiplier) &&
        !(displayedWin !== undefined && displayedWin > 0 && rawMultiplier === 0)
        ? rawMultiplier
        : undefined;
    // A feature round shows one screen at a time. Calling the step's own win "Win" next to a
    // paid-round total above it reads as a contradiction when the last free spin paid nothing.
    const stepScoped = (logicalRound?.subrounds.length ?? 0) > 1;
    const displayedCoverage = logicalRound?.currentStep?.visibleRowCoverage ?? visibleRowCoverage;
    const activeArtwork = useActiveSymbolArtwork(artwork === undefined);
    const artworkMap = artwork ?? activeArtwork;
    const playerRootRef = useRef<HTMLDivElement>(null);
    const [afterGridSlot, setAfterGridSlot] = useState<HTMLDivElement | null>(null);
    const afterGridSlotRef = useRef<HTMLDivElement | null>(null);
    // The player owns its own DOM contract. Rebuilding that skeleton on every Studio render would
    // reset native <details> state (Paylines/Paytable) while the user is reading it, so mount the
    // skeleton once per root and let renderPlayerRound update the existing elements in place.
    const playerElementsRef = useRef<{root: HTMLDivElement; elements: PlayerRoundElements} | null>(null);
    const pinnedHighlightRef = useRef<{target: "win" | "line"; index: number} | undefined>(undefined);
    const playerScreenIdentityRef = useRef<string | undefined>(undefined);

    useLayoutEffect(() => {
        const root = playerRootRef.current;
        if (!root) {
            return;
        }
        const highlights = deriveWinHighlightsFromRoundRecordWins(displayedWins ?? [], displayedScreen.length);
        const screenIdentity = [
            logicalRound?.roundId ?? "",
            logicalRound?.currentStep?.index ?? "",
            credits ?? "",
            displayedWin ?? "",
            displayedScreen.map((reel) => reel.join(",")).join(";"),
        ].join("|");
        if (playerScreenIdentityRef.current !== screenIdentity) {
            playerScreenIdentityRef.current = screenIdentity;
            pinnedHighlightRef.current = undefined;
        }
        let mounted = playerElementsRef.current;
        if (mounted === null || mounted.root !== root) {
            mounted = {root, elements: createPlayerRoundElements(root)};
            playerElementsRef.current = mounted;
        }
        const elements = mounted.elements;
        if (afterGrid !== undefined && (afterGridSlotRef.current === null || !afterGridSlotRef.current.isConnected)) {
            const slot = root.ownerDocument.createElement("div");
            slot.className = "studio-player-outcome-slot";
            elements.totals?.parentElement?.insertAdjacentElement("afterend", slot);
            afterGridSlotRef.current = slot;
            setAfterGridSlot(slot);
        }
        if (logicalRound?.currentStep) {
            const winLabel = elements.totalWinRow?.querySelector("dt");
            const multiplierLabel = elements.payoutMultiplierRow?.querySelector("dt");
            if (winLabel) winLabel.textContent = stepScoped ? "Win on this screen" : "Win";
            if (multiplierLabel) multiplierLabel.textContent = stepScoped ? "Screen win multiplier (× bet)" : "Win multiplier (× bet)";
        }
        renderPlayerRound(
            elements,
            {
                credits,
                totalWin: displayedWin,
                roundWin: stepScoped ? logicalRound?.totalWin : undefined,
                payoutMultiplier: displayedMultiplier,
                formatCredits: (value) => value.toFixed(2),
                formatTotalWin: (value) => value.toFixed(2),
                formatPayoutMultiplier: (value) => value.toFixed(2),
                reelsSymbols: displayedScreen,
                visibleRowCoverage: displayedCoverage,
                highlights,
                featureCounters,
                lines,
                paytable,
                availableBets,
                currentBet,
                onSelectBet,
                availableModeIds,
                currentModeId,
                onSelectMode,
                artworkUrlForSymbol: (symbolId) => {
                    const reference = artworkMap[symbolId];
                    return reference === undefined ? undefined : `/api/project/symbol-artwork?path=${encodeURIComponent(reference)}`;
                },
            },
        );
        const clearTrace = (): void => {
            for (const cell of root.querySelectorAll<HTMLElement>(".player-cell")) {
                delete cell.dataset.studioTrace;
            }
            for (const button of root.querySelectorAll<HTMLElement>(".player-highlight-button")) {
                delete button.dataset.studioSelected;
                button.removeAttribute("aria-pressed");
            }
        };
        const cellFor = (reelIndex: number, rowIndex: number): HTMLElement | null =>
            elements.gridContainer.querySelector<HTMLElement>(`[data-cell="${rowIndex}:${reelIndex}"]`);
        const paintPinned = (): void => {
            clearTrace();
            const pinned = pinnedHighlightRef.current;
            if (pinned === undefined) return;
            if (pinned.target === "win") {
                const highlight = highlights[pinned.index];
                if (highlight === undefined) {
                    pinnedHighlightRef.current = undefined;
                    return;
                }
                if (highlight.kind === "line" && highlight.paylinePositions !== undefined) {
                    const winning = new Set(highlight.positions.map(([reelIndex, rowIndex]) => `${rowIndex}:${reelIndex}`));
                    for (const [reelIndex, rowIndex] of highlight.paylinePositions) {
                        const cell = cellFor(reelIndex, rowIndex);
                        if (cell !== null) cell.dataset.studioTrace = winning.has(`${rowIndex}:${reelIndex}`) ? "win" : "path";
                    }
                } else {
                    for (const [reelIndex, rowIndex] of highlight.positions) {
                        const cell = cellFor(reelIndex, rowIndex);
                        if (cell !== null) cell.dataset.studioTrace = "win";
                    }
                }
                const button = elements.winsList.querySelectorAll<HTMLElement>(".player-highlight-button")[pinned.index];
                if (button !== undefined) {
                    button.dataset.studioSelected = "true";
                    button.setAttribute("aria-pressed", "true");
                }
                return;
            }
            const line = lines?.[pinned.index];
            if (line === undefined) {
                pinnedHighlightRef.current = undefined;
                return;
            }
            line.definition.forEach((rowIndex, reelIndex) => {
                const cell = cellFor(reelIndex, rowIndex);
                if (cell !== null) cell.dataset.studioTrace = "path";
            });
            const button = elements.linesList.querySelectorAll<HTMLElement>(".player-highlight-button")[pinned.index];
            if (button !== undefined) {
                button.dataset.studioSelected = "true";
                button.setAttribute("aria-pressed", "true");
            }
        };
        paintPinned();
        const handleClick = (event: MouseEvent): void => {
            const target = event.target;
            if (!(target instanceof Element)) return;
            const button = target.closest<HTMLElement>(".player-highlight-button");
            if (button === null || !root.contains(button)) return;
            const groups = [
                {target: "win" as const, list: elements.winsList},
                {target: "line" as const, list: elements.linesList},
            ];
            for (const group of groups) {
                if (!group.list.contains(button)) continue;
                const buttons = Array.from(group.list.querySelectorAll<HTMLElement>(".player-highlight-button"));
                const index = buttons.indexOf(button);
                if (index < 0) continue;
                const current = pinnedHighlightRef.current;
                pinnedHighlightRef.current = current?.target === group.target && current.index === index
                    ? undefined
                    : {target: group.target, index};
                paintPinned();
                return;
            }
        };
        root.addEventListener("click", handleClick);
        return () => root.removeEventListener("click", handleClick);
    }, [artworkMap, availableBets, availableModeIds, credits, currentBet, currentModeId, featureCounters, lines, onSelectBet, onSelectMode, paytable, displayedMultiplier, displayedScreen, displayedWin, displayedCoverage, displayedWins, logicalRound?.currentStep, logicalRound?.subrounds.length, logicalRound?.totalWin, stepScoped, afterGrid !== undefined]);

    return <><div className="pokie-player-card" ref={playerRootRef} />{afterGridSlot !== null && afterGrid !== undefined ? createPortal(afterGrid, afterGridSlot) : null}{sequenceSelections?.length || sequenceStatistics?.length ? <section aria-label="Reel sequence selections">
        <h4>Reel sequences</h4>
        <ul>{sequenceSelections?.map(selection => <li key={selection.reelIndex}>Reel {selection.reelIndex + 1}: {selection.variantId} ({selection.context})</li>)}</ul>
        {sequenceStatistics?.map(reel => <div key={reel.reelIndex}>Reel {reel.reelIndex + 1}, {reel.selections} selections<ul>{reel.variants.map(variant => <li key={variant.id}>{variant.id}: configured {variant.probability}, observed {variant.frequency} ({variant.count})</li>)}</ul></div>)}
    </section> : null}</>;
}
