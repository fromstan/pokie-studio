import {Badge, Button, Group, Text} from "@mantine/core";
import {IconRecycle} from "@tabler/icons-react";
import {useState} from "react";
import type {
    GameModelProjection,
    GameModelReel,
    GameModelReelWindowCell,
    GameModelReels,
    GameModelSymbol,
} from "../../api/types";
import {AdvancedDisclosure} from "../common/AdvancedDisclosure";
import {EmptyState} from "../common/EmptyState";
import {SymbolPresentation, type SymbolArtwork} from "../common/SymbolPresentation";
import {AnalysisTable} from "./ReelStripGenerationEditor";
import {SummaryCard, SummaryUnavailable, type SummaryEditProps} from "./SummaryShared";

function isResolvedReel(reel: GameModelReel): reel is Extract<GameModelReel, {positions: unknown}> {
    return "positions" in reel;
}

function reelWindowCells(reel: GameModelReel, symbolMap: Map<string, GameModelSymbol>): GameModelReelWindowCell[] {
    if (isResolvedReel(reel)) {
        return reel.positions.map((position) => ({
            symbolId: position.symbolId,
            isWild: position.isWild,
            isScatter: position.isScatter,
        }));
    }
    const variant = reel.weightedVariants?.find((entry) => entry.weight > 0) ?? reel.weightedVariants?.[0];
    return (variant?.symbols ?? []).map((symbolId) => {
        const symbol = symbolMap.get(symbolId);
        return {symbolId, isWild: symbol?.isWild ?? false, isScatter: symbol?.isScatter ?? false};
    });
}

function reelSourceLabel(reel: GameModelReel): string {
    if (reel.weightedVariants !== undefined) return "Weighted";
    if (!isResolvedReel(reel)) return "Unresolved";
    if (reel.source === "literal") return "Literal";
    if (reel.source === "generated") return "Generated";
    return "Sample";
}

function describeReelMode(mode: GameModelReels["generationMode"]): string {
    if (mode === "reelSequences") return "Whole-sequence variants";
    if (mode === "reelStrips") return "Manual reel strips";
    if (mode === "reelStripGeneration") return "Per-reel modeler";
    if (mode === "symbolWeights") return "Symbol weights";
    return "Engine default";
}

function tokenClass(cell: GameModelReelWindowCell): string {
    return `studio-summary-token${cell.isWild ? " is-wild" : cell.isScatter ? " is-scatter" : ""}`;
}

/**
 * Reels panel: the live game window and every strip sit side by side, so the board window and its
 * source strips can be compared at a glance. Switching the stop animates the window as one reel step.
 */
export function SummaryReelsPanel({
    section,
    symbols,
    artwork,
    sampleControls,
    onEdit,
    editId,
}: {
    section: GameModelProjection["reels"];
    symbols: GameModelSymbol[];
    artwork?: SymbolArtwork;
    sampleControls?: {onNewSample: () => void; loading: boolean};
} & SummaryEditProps) {
    const [stop, setStop] = useState(0);
    const [spin, setSpin] = useState<{key: number; direction: "up" | "down"}>({key: 0, direction: "up"});
    const moveStop = (delta: number): void => {
        setSpin((current) => ({key: current.key + 1, direction: delta >= 0 ? "up" : "down"}));
        setStop((value) => value + delta);
    };
    const data = section.status === "available" ? section.data : undefined;
    const symbolMap = new Map(symbols.map((symbol) => [symbol.id, symbol]));
    const reels = data?.reels ?? [];
    const columns = reels.map((reel) => reelWindowCells(reel, symbolMap));
    const rows = data?.gameWindow.rows ?? 0;
    const rowOffset = data?.gameWindow.screenGeometry?.visible.rowOffset ?? 0;
    const windowColumns = columns.map((column) => {
        if (column.length === 0 || rows <= 0) return [];
        return Array.from({length: rows}, (_, row) => column[(((stop + rowOffset + row) % column.length) + column.length) % column.length]);
    });
    const resolvedReels = reels.filter(isResolvedReel);
    const hasNoFixedStrip = data?.generationMode === "symbolWeights" || data?.generationMode === "default";

    return (
        <SummaryCard
            title="Reels"
            icon={<IconRecycle size={17} stroke={1.7} aria-hidden="true" />}
            className="studio-summary-reels"
            onEdit={onEdit}
            editId={editId}
            badges={data === undefined ? undefined : (
                <>
                    <Badge variant="light" tt="none">{describeReelMode(data.generationMode)}</Badge>
                    <span className="studio-summary-pill">{data.gameWindow.reels} × {data.gameWindow.rows}</span>
                    {hasNoFixedStrip && sampleControls !== undefined && (
                        <Button size="compact-xs" variant="default" loading={sampleControls.loading} onClick={sampleControls.onNewSample}>
                            New sample
                        </Button>
                    )}
                </>
            )}
        >
            {section.status === "unavailable" ? (
                <SummaryUnavailable reason={section.reason} />
            ) : data !== undefined && (
                <>
                    <div className="studio-summary-reels-layout">
                        <div className="studio-summary-window-panel">
                            {windowColumns.length === 0 || rows === 0 ? (
                                <EmptyState message="No reels configured yet." />
                            ) : (
                                <>
                                    <div
                                        key={spin.key}
                                        data-spin={spin.key === 0 ? "none" : spin.direction}
                                        className="studio-summary-window-grid studio-reel-step"
                                        style={{gridTemplateColumns: `repeat(${windowColumns.length}, minmax(0, 1fr))`}}
                                        role="img"
                                        aria-label={`Game window at stop ${stop}: ${windowColumns.length} reels by ${rows} rows`}
                                    >
                                        {Array.from({length: rows}, (_, rowIndex) => windowColumns.map((column, reelIndex) => {
                                            const cell = column[rowIndex];
                                            if (cell === undefined) {
                                                return <span key={`${rowIndex}-${reelIndex}`} className="studio-summary-window-cell is-empty">—</span>;
                                            }
                                            return (
                                                <span
                                                    key={`${rowIndex}-${reelIndex}`}
                                                    className={`studio-summary-window-cell${cell.isWild ? " is-wild" : cell.isScatter ? " is-scatter" : ""}`}
                                                    title={cell.isWild ? "Wild" : cell.isScatter ? "Scatter" : cell.symbolId}
                                                >
                                                    <SymbolPresentation symbolId={cell.symbolId} artwork={artwork} size={24} label="none" fill />
                                                </span>
                                            );
                                        }))}
                                    </div>
                                    <div className="studio-summary-window-controls">
                                        <Button size="compact-xs" variant="default" aria-label="Previous reel stop" onClick={() => moveStop(-1)}>‹ Prev</Button>
                                        <span className="studio-summary-stop-pill" data-pokie-summary-stop={stop}>Stop {stop}</span>
                                        <Button size="compact-xs" variant="default" aria-label="Next reel stop" onClick={() => moveStop(1)}>Next ›</Button>
                                    </div>
                                    {symbols.some((symbol) => symbol.isWild || symbol.isScatter) && (
                                        <div className="studio-summary-window-legend">
                                            {symbols.some((symbol) => symbol.isWild) && <span><i className="studio-summary-swatch is-wild" /> Wild</span>}
                                            {symbols.some((symbol) => symbol.isScatter) && <span><i className="studio-summary-swatch is-scatter" /> Scatter</span>}
                                        </div>
                                    )}
                                </>
                            )}
                        </div>

                        {reels.length > 0 && (
                            <div className="studio-summary-strip-grid">
                                {reels.map((reel) => {
                                    const cells = columns[reel.reelIndex] ?? [];
                                    const variants = reel.weightedVariants ?? [];
                                    return (
                                        <div key={reel.reelIndex} className="studio-summary-strip-card">
                                            <Group justify="space-between" gap={4} mb={6} wrap="nowrap">
                                                <Text fw={700} size="sm">Reel {reel.reelIndex + 1}</Text>
                                                <Badge size="xs" variant="light" tt="none">{reelSourceLabel(reel)}</Badge>
                                            </Group>
                                            {variants.length > 0 ? (
                                                <div className="studio-summary-variants">
                                                    {variants.map((variant) => (
                                                        <div key={variant.id} className="studio-summary-variant-row">
                                                            <span className="studio-summary-variant-label">{variant.id} · w{variant.weight}</span>
                                                            <div className="studio-summary-token-row">
                                                                {variant.symbols.map((symbolId, index) => {
                                                                    const symbol = symbolMap.get(symbolId);
                                                                    return (
                                                                        <span
                                                                            key={`${variant.id}-${index}`}
                                                                            className={`studio-summary-token${symbol?.isWild ? " is-wild" : symbol?.isScatter ? " is-scatter" : ""}`}
                                                                        >
                                                                            {symbolId}
                                                                        </span>
                                                                    );
                                                                })}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : cells.length > 0 ? (
                                                <>
                                                    <div className="studio-summary-token-row">
                                                        {cells.slice(0, 12).map((cell, index) => (
                                                            <span key={index} className={tokenClass(cell)} title={cell.isWild ? "Wild" : cell.isScatter ? "Scatter" : cell.symbolId}>
                                                                {cell.symbolId}
                                                            </span>
                                                        ))}
                                                        {cells.length > 12 && <span className="studio-summary-token-more">+{cells.length - 12}</span>}
                                                    </div>
                                                    <Text size="xs" c="dimmed" mt={6}>{cells.length} stops</Text>
                                                </>
                                            ) : isResolvedReel(reel) ? (
                                                <Text size="xs" c="dimmed">No stops on this reel.</Text>
                                            ) : (
                                                <div>
                                                    <Text size="xs" c="orange.8">Reel could not be resolved.</Text>
                                                    <details className="studio-summary-details">
                                                        <summary>Details</summary>
                                                        <pre>{reel.reason}</pre>
                                                    </details>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {resolvedReels.length > 0 && (
                        <AdvancedDisclosure label="reel frequency analysis">
                            <div className="studio-summary-analysis-grid">
                                {resolvedReels.map((reel) => (
                                    <div key={reel.reelIndex}>
                                        <Text fw={600} size="sm" mb={4}>Reel {reel.reelIndex + 1}</Text>
                                        <AnalysisTable analysis={reel.analysis} />
                                    </div>
                                ))}
                            </div>
                        </AdvancedDisclosure>
                    )}
                </>
            )}
        </SummaryCard>
    );
}
