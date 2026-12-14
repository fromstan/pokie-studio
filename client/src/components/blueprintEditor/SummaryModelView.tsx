import {Badge, Button, Group, Text} from "@mantine/core";
import {
    IconAdjustments,
    IconCards,
    IconCoins,
    IconCurrencyDollar,
    IconInfoCircle,
    IconLayoutGrid,
    IconRecycle,
    IconSettings,
} from "@tabler/icons-react";
import {useState, type ReactNode} from "react";
import type {
    GameModelLayout,
    GameModelMechanics,
    GameModelPaytableRow,
    GameModelProjection,
    GameModelReel,
    GameModelReelWindowCell,
    GameModelReels,
    GameModelSection,
    GameModelSymbol,
} from "../../api/types";
import {AdvancedDisclosure} from "../common/AdvancedDisclosure";
import {EmptyState} from "../common/EmptyState";
import {ErrorState} from "../common/ErrorState";
import {PageSection} from "../common/PageSection";
import {SymbolPresentation, type SymbolArtwork} from "../common/SymbolPresentation";
import {BoardPreview} from "./BoardPreview";
import {AnalysisTable} from "./ReelStripGenerationEditor";

function unavailable(reason: string) {
    return (
        <div>
            <Text size="sm" c="dimmed">This part of the model is not available yet.</Text>
            <details className="studio-summary-details">
                <summary>Technical details</summary>
                <pre>{reason}</pre>
            </details>
        </div>
    );
}

function formatNumber(value: number): string {
    if (!Number.isFinite(value)) return "—";
    return value.toLocaleString("en-US", {maximumFractionDigits: 4});
}

function SummaryCard({
    legend,
    icon,
    children,
}: {
    legend: string;
    icon: ReactNode;
    children: ReactNode;
}) {
    return (
        <PageSection legend={legend} icon={icon} className="studio-summary-card">
            {children}
        </PageSection>
    );
}

function SummaryBasicsSection({section}: {section: GameModelProjection["basics"]}) {
    return (
        <SummaryCard legend="Game basics" icon={<IconInfoCircle size={17} stroke={1.7} aria-hidden="true" />}>
            {section.status === "unavailable" ? unavailable(section.reason) : (
                <dl className="studio-summary-facts">
                    <div><dt>Game name</dt><dd>{section.data.name ?? "—"}</dd></div>
                    <div><dt>Game id</dt><dd className="studio-summary-mono">{section.data.id ?? "—"}</dd></div>
                    <div><dt>Version</dt><dd>{section.data.version ?? "—"}</dd></div>
                    <div><dt>Max win cap</dt><dd>{section.data.maxWin === undefined ? "No cap" : `${formatNumber(section.data.maxWin)}× bet`}</dd></div>
                    <div><dt>Author</dt><dd>{section.data.author ?? "—"}</dd></div>
                    <div className="studio-summary-fact--wide"><dt>Description</dt><dd>{section.data.description ?? "—"}</dd></div>
                </dl>
            )}
        </SummaryCard>
    );
}

function winModelLabel(layout: GameModelLayout): string {
    if (layout.winModel.type === "lines") return "Lines";
    if (layout.winModel.type === "ways") return "Ways";
    return layout.winModel.minimumClusterSize === undefined
        ? "Clusters"
        : `Clusters · minimum ${layout.winModel.minimumClusterSize}`;
}

function SummaryLayoutSection({section}: {section: GameModelProjection["layout"]}) {
    const [hoveredLine, setHoveredLine] = useState<number>();
    const [pinnedLine, setPinnedLine] = useState<number>();
    const activeLine = hoveredLine ?? pinnedLine;
    const data = section.status === "available" ? section.data : undefined;
    const reels = data?.reels ?? 1;
    const rows = data?.rows ?? 1;
    const isLines = data?.winModel.type === "lines";
    const paylines = data?.paylines ?? [];
    const windowCount = data?.winModel.type === "ways" ? Math.pow(rows, reels) : undefined;
    const clusterSize = data?.winModel.type === "clusters" ? Math.max(1, data.winModel.minimumClusterSize ?? 1) : undefined;
    const clusterCells = clusterSize === undefined ? [] : (() => {
        const cells: Array<{reel: number; row: number}> = [];
        for (let row = 0; row < rows && cells.length < clusterSize; row += 1) {
            for (let reel = 0; reel < reels && cells.length < clusterSize; reel += 1) {
                cells.push({reel, row});
            }
        }
        return cells;
    })();

    return (
        <SummaryCard legend="Layout" icon={<IconLayoutGrid size={17} stroke={1.7} aria-hidden="true" />}>
            {section.status === "unavailable" ? unavailable(section.reason) : (
                <>
                    <div className="studio-summary-layout-grid">
                        <div className="studio-summary-board-panel" data-pokie-summary-board="true">
                            <Text className="studio-summary-visual-label">Board preview</Text>
                            <BoardPreview
                                reels={reels}
                                rows={rows}
                                paylines={isLines ? paylines : []}
                                activeLine={isLines ? activeLine : undefined}
                                highlightedCells={clusterCells}
                            />
                            <Text size="xs" c="dimmed">
                                {reels} {reels === 1 ? "reel" : "reels"} × {rows} {rows === 1 ? "row" : "rows"} · rows numbered from the top
                            </Text>
                        </div>
                        <div className="studio-summary-layout-summary">
                            <dl className="studio-summary-facts studio-summary-facts--compact">
                                <div><dt>Reels</dt><dd>{reels}</dd></div>
                                <div><dt>Rows</dt><dd>{rows}</dd></div>
                                <div><dt>Win model</dt><dd>{winModelLabel(data as GameModelLayout)}</dd></div>
                                {isLines && <div><dt>Paylines</dt><dd>{data?.paylineCount ?? paylines.length}</dd></div>}
                                {windowCount !== undefined && <div><dt>Ways</dt><dd>{formatNumber(windowCount)}</dd></div>}
                            </dl>
                            {isLines && paylines.length > 0 && (
                                <Text size="xs" c="dimmed">
                                    Hover, focus or select a payline to isolate it on the board. All rows are 1-based from the top.
                                </Text>
                            )}
                            {data?.winModel.type === "ways" && (
                                <div className="studio-summary-callout">
                                    <Badge variant="light">{formatNumber(windowCount ?? 0)} ways</Badge>
                                    <Text size="xs" c="dimmed">Adjacent symbols from the leftmost reel pay across any visible rows.</Text>
                                </div>
                            )}
                            {data?.winModel.type === "clusters" && (
                                <div className="studio-summary-callout">
                                    <Badge variant="light">{clusterSize}+ connected</Badge>
                                    <Text size="xs" c="dimmed">Adjacent matching symbols form a cluster. The highlighted cells show an example shape.</Text>
                                </div>
                            )}
                        </div>
                    </div>

                    {isLines && (
                        paylines.length > 0 ? (
                            <div className="studio-summary-paylines">
                                <div className="studio-summary-subheading">
                                    <Text fw={600} size="sm">Paylines</Text>
                                    <Text size="xs" c="dimmed">Each card draws one authored line on a miniature board.</Text>
                                </div>
                                <div className="studio-summary-payline-grid">
                                    {paylines.map((line, lineIndex) => {
                                        const active = activeLine === lineIndex;
                                        return (
                                            <button
                                                key={lineIndex}
                                                type="button"
                                                className="studio-summary-payline"
                                                data-active={active ? "true" : "false"}
                                                aria-pressed={active}
                                                aria-label={`Highlight payline ${lineIndex + 1}`}
                                                onMouseEnter={() => setHoveredLine(lineIndex)}
                                                onMouseLeave={() => setHoveredLine(undefined)}
                                                onFocus={() => setHoveredLine(lineIndex)}
                                                onBlur={() => setHoveredLine(undefined)}
                                                onClick={() => setPinnedLine((current) => current === lineIndex ? undefined : lineIndex)}
                                            >
                                                <span className="studio-summary-payline-number">{lineIndex + 1}</span>
                                                <span className="studio-summary-payline-board">
                                                    <BoardPreview reels={reels} rows={rows} paylines={[line]} compact />
                                                </span>
                                                <span className="studio-summary-payline-label">
                                                    Payline {lineIndex + 1}: {line.map((row) => row + 1).join(" → ")}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        ) : (
                            <div className="studio-summary-note">No paylines authored for this line-model game.</div>
                        )
                    )}
                </>
            )}
        </SummaryCard>
    );
}

function SummarySymbolsSection({
    section,
    artwork,
}: {
    section: GameModelProjection["symbols"];
    artwork?: SymbolArtwork;
}) {
    if (section.status === "unavailable") {
        return (
            <SummaryCard legend="Symbols" icon={<IconCards size={17} stroke={1.7} aria-hidden="true" />}>
                {unavailable(section.reason)}
            </SummaryCard>
        );
    }
    const symbols = section.data;
    const wildCount = symbols.filter((symbol) => symbol.isWild).length;
    const scatterCount = symbols.filter((symbol) => symbol.isScatter).length;
    return (
        <SummaryCard legend="Symbols" icon={<IconCards size={17} stroke={1.7} aria-hidden="true" />}>
            {symbols.length === 0 ? (
                <EmptyState message="No symbols configured." />
            ) : (
                <>
                    <div className="studio-summary-inline-summary">
                        <Badge variant="light">{symbols.length} symbols</Badge>
                        <Badge variant="light" color="grape">{wildCount} wild</Badge>
                        <Badge variant="light" color="orange">{scatterCount} scatter</Badge>
                    </div>
                    <div className="studio-summary-symbol-grid">
                        {symbols.map((symbol) => (
                            <div
                                key={symbol.id}
                                className="studio-summary-symbol-card"
                                data-role={symbol.isWild ? "wild" : symbol.isScatter ? "scatter" : "regular"}
                            >
                                <span className="studio-summary-symbol-art">
                                    <SymbolPresentation symbolId={symbol.id} artwork={artwork} size={34} />
                                </span>
                                <Group gap={4}>
                                    {symbol.isWild && <Badge size="xs" variant="light" color="grape">Wild</Badge>}
                                    {symbol.isScatter && <Badge size="xs" variant="light" color="orange">Scatter</Badge>}
                                    {!symbol.isWild && !symbol.isScatter && <Badge size="xs" variant="light" color="gray">Regular</Badge>}
                                </Group>
                            </div>
                        ))}
                    </div>
                </>
            )}
        </SummaryCard>
    );
}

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
    if (reel.weightedVariants !== undefined) return "Weighted variants";
    if (!isResolvedReel(reel)) return "Unresolved";
    if (reel.source === "literal") return "Literal";
    if (reel.source === "generated") return "Generated";
    return "Sample";
}

function describeReelMode(mode: GameModelReels["generationMode"]): {label: string; description: string} {
    if (mode === "reelSequences") {
        return {label: "Whole-sequence variants", description: "Each reel picks from complete sequences using relative weights."};
    }
    if (mode === "reelStrips") {
        return {label: "Manual reel strips", description: "Every reel uses its authored stop order."};
    }
    if (mode === "reelStripGeneration") {
        return {label: "Per-reel modeler", description: "Each reel is authored independently as a literal or generated strip."};
    }
    if (mode === "symbolWeights") {
        return {label: "Symbol weights", description: "Shared relative weights generate fresh strips each session."};
    }
    return {label: "Default", description: "The engine default weights generate fresh strips each session."};
}

function SummaryReelsSection({
    section,
    symbols,
    artwork,
    sampleControls,
}: {
    section: GameModelProjection["reels"];
    symbols: GameModelSymbol[];
    artwork?: SymbolArtwork;
    sampleControls?: {onNewSample: () => void; loading: boolean};
}) {
    const [stop, setStop] = useState(0);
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
    const hasNoFixedStrip = data?.generationMode === "symbolWeights" || data?.generationMode === "default";
    const resolvedReels = reels.filter(isResolvedReel);

    return (
        <SummaryCard legend="Reels" icon={<IconRecycle size={17} stroke={1.7} aria-hidden="true" />}>
            {section.status === "unavailable" ? unavailable(section.reason) : data !== undefined && (
                <>
                    <div className="studio-summary-reels-top">
                        <div className="studio-summary-window-panel">
                            <div className="studio-summary-subheading">
                                <Text fw={600} size="sm">Game window</Text>
                                <Text size="xs" c="dimmed">One visible spin at stop {stop}; each reel wraps around its own strip.</Text>
                            </div>
                            {windowColumns.length === 0 || rows === 0 ? (
                                <EmptyState message="No reels configured yet." />
                            ) : (
                                <>
                                    <div
                                        className="studio-summary-window-grid"
                                        style={{gridTemplateColumns: `repeat(${windowColumns.length}, minmax(38px, 1fr))`}}
                                        role="img"
                                        aria-label={`Game window at stop ${stop}: ${windowColumns.length} reels by ${rows} rows`}
                                    >
                                        {windowColumns.map((_, reelIndex) => (
                                            <span key={`header-${reelIndex}`} className="studio-summary-window-col-label">{reelIndex + 1}</span>
                                        ))}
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
                                                    <SymbolPresentation symbolId={cell.symbolId} artwork={artwork} size={22} />
                                                </span>
                                            );
                                        }))}
                                    </div>
                                    <div className="studio-summary-window-controls">
                                        <Button size="compact-xs" variant="default" aria-label="Previous reel stop" onClick={() => setStop((value) => value - 1)}>‹ Prev stop</Button>
                                        <Text size="xs" c="dimmed" data-pokie-summary-stop={stop}>Stop {stop}</Text>
                                        <Button size="compact-xs" variant="default" aria-label="Next reel stop" onClick={() => setStop((value) => value + 1)}>Next stop ›</Button>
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
                        <div className="studio-summary-reels-meta">
                            <div className="studio-summary-inline-summary">
                                <Badge variant="light">{describeReelMode(data.generationMode).label}</Badge>
                                <span className="studio-summary-dim-chip">{data.gameWindow.reels} × {data.gameWindow.rows}</span>
                            </div>
                            <Text size="sm" c="dimmed">{describeReelMode(data.generationMode).description}</Text>
                            {hasNoFixedStrip && (
                                <div className="studio-summary-sample-note">
                                    <Text size="xs" c="dimmed">
                                        This mode has no fixed strip — the preview shows one reproducible sample
                                        {data.sharedWeightsSample === undefined ? "" : ` (seed ${data.sharedWeightsSample.seed}, ${data.sharedWeightsSample.sampleLength} stops)`}.
                                    </Text>
                                    {sampleControls !== undefined && (
                                        <Button size="xs" variant="default" loading={sampleControls.loading} onClick={sampleControls.onNewSample}>
                                            Another deterministic sample
                                        </Button>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>

                    {reels.length > 0 && (
                        <div className="studio-summary-strips">
                            <div className="studio-summary-subheading">
                                <Text fw={600} size="sm">Reel strips</Text>
                                <Text size="xs" c="dimmed">Ordered stops per reel; wild and scatter symbols are tinted.</Text>
                            </div>
                            <div className="studio-summary-strip-grid">
                                {reels.map((reel) => {
                                    const cells = columns[reel.reelIndex] ?? [];
                                    const variants = reel.weightedVariants ?? [];
                                    return (
                                        <div key={reel.reelIndex} className="studio-summary-strip-card">
                                            <Group justify="space-between" gap={4} mb={6} wrap="nowrap">
                                                <Text fw={600} size="sm">Reel {reel.reelIndex + 1}</Text>
                                                <Badge size="xs" variant="light">{reelSourceLabel(reel)}</Badge>
                                            </Group>
                                            {variants.length > 0 ? (
                                                <div className="studio-summary-variants">
                                                    {variants.map((variant) => (
                                                        <div key={variant.id} className="studio-summary-variant-row">
                                                            <Text size="xs" c="dimmed">{variant.id} · weight {variant.weight}</Text>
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
                                                            <span
                                                                key={index}
                                                                className={`studio-summary-token${cell.isWild ? " is-wild" : cell.isScatter ? " is-scatter" : ""}`}
                                                                title={cell.isWild ? "Wild" : cell.isScatter ? "Scatter" : cell.symbolId}
                                                            >
                                                                {cell.symbolId}
                                                            </span>
                                                        ))}
                                                        {cells.length > 12 && <span className="studio-summary-token-more">+{cells.length - 12}</span>}
                                                    </div>
                                                    <Text size="xs" c="dimmed" mt={6}>{cells.length} stops · wraps around</Text>
                                                </>
                                            ) : isResolvedReel(reel) ? (
                                                <Text size="xs" c="dimmed">No stops on this reel.</Text>
                                            ) : (
                                                <div>
                                                    <Text size="xs" c="orange.8">This reel could not be resolved. Check its generation settings.</Text>
                                                    <details className="studio-summary-details">
                                                        <summary>Technical details</summary>
                                                        <pre>{reel.reason}</pre>
                                                    </details>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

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

function SummaryPaytableSection({
    section,
    symbols,
    artwork,
}: {
    section: GameModelProjection["paytable"];
    symbols: GameModelSymbol[];
    artwork?: SymbolArtwork;
}) {
    if (section.status === "unavailable") {
        return (
            <SummaryCard legend="Paytable" icon={<IconCoins size={17} stroke={1.7} aria-hidden="true" />}>
                {unavailable(section.reason)}
            </SummaryCard>
        );
    }
    const rows = section.data;
    if (rows.length === 0) {
        return (
            <SummaryCard legend="Paytable" icon={<IconCoins size={17} stroke={1.7} aria-hidden="true" />}>
                <EmptyState message="No paytable entries configured." />
            </SummaryCard>
        );
    }
    const symbolMap = new Map(symbols.map((symbol) => [symbol.id, symbol]));
    const grouped = new Map<string, GameModelPaytableRow[]>();
    for (const row of rows) {
        const group = grouped.get(row.symbolId) ?? [];
        group.push(row);
        grouped.set(row.symbolId, group);
    }
    const maxPayout = Math.max(...rows.map((row) => Math.max(0, row.payout)), 0);

    return (
        <SummaryCard legend="Paytable" icon={<IconCoins size={17} stroke={1.7} aria-hidden="true" />}>
            <Text size="sm" c="dimmed" mb="sm">
                Payouts are written in × bet. Bar length compares each tier against the largest payout in the table.
            </Text>
            <div className="studio-summary-paytable">
                {[...grouped.entries()].map(([symbolId, tiers]) => {
                    const symbol = symbolMap.get(symbolId);
                    return (
                        <div key={symbolId} className="studio-summary-paytable-symbol">
                            <div className="studio-summary-paytable-symbol-head">
                                <span className="studio-summary-symbol-art">
                                    <SymbolPresentation symbolId={symbolId} artwork={artwork} size={30} />
                                </span>
                                {symbol?.isScatter && <Badge size="xs" color="orange" variant="light">Pays anywhere</Badge>}
                                {symbol?.isWild && <Badge size="xs" color="grape" variant="light">Wild</Badge>}
                            </div>
                            <div className="studio-summary-paytable-tiers">
                                {[...tiers].sort((left, right) => left.matchCount - right.matchCount).map((row) => {
                                    const width = maxPayout > 0 && row.payout > 0
                                        ? Math.max(4, Math.min(100, (row.payout / maxPayout) * 100))
                                        : 0;
                                    return (
                                        <div key={`${symbolId}-${row.matchCount}`} className="studio-summary-paytable-tier">
                                            <div className="studio-summary-tier-head">
                                                <Text size="xs" c="dimmed">{row.matchCount} {row.matchCount === 1 ? "match" : "matches"}</Text>
                                                <Text fw={700} size="sm">{formatNumber(row.payout)}×</Text>
                                            </div>
                                            <div className="studio-summary-tier-bar" aria-hidden="true">
                                                <span style={{width: `${width}%`}} />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    );
                })}
            </div>
        </SummaryCard>
    );
}

function SummaryBetsSection({section}: {section: GameModelProjection["betsAndModes"]}) {
    return (
        <SummaryCard legend="Bets & modes" icon={<IconCurrencyDollar size={17} stroke={1.7} aria-hidden="true" />}>
            {section.status === "unavailable" ? unavailable(section.reason) : (
                <>
                    <Text fw={600} size="sm" mb={6}>Available bets</Text>
                    {section.data.availableBets.length === 0 ? (
                        <Text size="sm" c="dimmed">No available bets configured.</Text>
                    ) : (
                        <div className="studio-summary-bet-ladder" aria-label="Available bets">
                            {section.data.availableBets.map((bet, index) => (
                                <span key={`${bet}-${index}`} className="studio-summary-bet-chip">{bet}</span>
                            ))}
                        </div>
                    )}
                    <Text size="xs" c="dimmed" mt={6}>Ordinary bet levels a player can choose.</Text>
                    <div className="studio-summary-divider" />
                    <Text fw={600} size="sm" mb={6}>Bet modes</Text>
                    {section.data.betModes.length === 0 ? (
                        <Text size="sm" c="dimmed">No bet modes configured — only the base bet levels are used.</Text>
                    ) : (
                        <div className="studio-summary-mode-grid">
                            {section.data.betModes.map((mode) => (
                                <div key={mode.id} className="studio-summary-mode-card">
                                    <Group justify="space-between" gap="xs" wrap="wrap">
                                        <Text fw={600} size="sm">{mode.label ?? mode.id}</Text>
                                        {mode.runtimeType !== undefined && <Badge size="xs" variant="light">{mode.runtimeType}</Badge>}
                                    </Group>
                                    <Text size="xs" c="dimmed" mb={6} className="studio-summary-mono">{mode.id}</Text>
                                    <dl className="studio-summary-facts studio-summary-facts--compact studio-summary-facts--single">
                                        <div><dt>Cost multiplier</dt><dd>{mode.costMultiplier ?? "—"}</dd></div>
                                        <div><dt>Target RTP</dt><dd>{mode.targetRtp === undefined ? "—" : `${formatNumber(mode.targetRtp * 100)}%`}</dd></div>
                                        {mode.forcedFreeGames !== undefined && <div><dt>Forced free games</dt><dd>{mode.forcedFreeGames}</dd></div>}
                                    </dl>
                                </div>
                            ))}
                        </div>
                    )}
                </>
            )}
        </SummaryCard>
    );
}

function SummaryLimitsSection({section}: {section: GameModelProjection["limits"]}) {
    return (
        <SummaryCard legend="Limits" icon={<IconAdjustments size={17} stroke={1.7} aria-hidden="true" />}>
            {section.status === "unavailable" ? unavailable(section.reason) : section.data.minBet === undefined && section.data.maxBet === undefined ? (
                <Text size="sm" c="dimmed">No bet limits configured.</Text>
            ) : (
                <>
                    <div className="studio-summary-limit-range">
                        <div className="studio-summary-limit-card">
                            <Text size="xs" c="dimmed">Minimum bet</Text>
                            <Text fw={700} size="lg">{section.data.minBet ?? "—"}</Text>
                        </div>
                        <span className="studio-summary-limit-arrow" aria-hidden="true">→</span>
                        <div className="studio-summary-limit-card">
                            <Text size="xs" c="dimmed">Maximum bet</Text>
                            <Text fw={700} size="lg">{section.data.maxBet ?? "—"}</Text>
                        </div>
                    </div>
                    <Text size="xs" c="dimmed" mt="xs">Derived from the available bets above.</Text>
                </>
            )}
        </SummaryCard>
    );
}

function MechanicCard({title, children}: {title: string; children: ReactNode}) {
    return (
        <div className="studio-summary-mechanic-card">
            <Text fw={600} size="sm" mb="xs">{title}</Text>
            {children}
        </div>
    );
}

function SummaryMechanicsSection({section}: {section: GameModelProjection["mechanics"]}) {
    if (section.status === "invalid") {
        return (
            <SummaryCard legend="Mechanics" icon={<IconSettings size={17} stroke={1.7} aria-hidden="true" />}>
                <ErrorState
                    message="These mechanics can't be previewed yet. Correct the rule fields, then preview again."
                    detail={section.reason}
                />
            </SummaryCard>
        );
    }
    if (section.status === "unavailable") {
        return (
            <SummaryCard legend="Mechanics" icon={<IconSettings size={17} stroke={1.7} aria-hidden="true" />}>
                {unavailable(section.reason)}
            </SummaryCard>
        );
    }
    const mechanics: GameModelMechanics = section.data;
    const {freeGames, lockAndSpin, jackpot, modifiers, cascade, respins, collection, weightedBonus} = mechanics;
    const hasAny = [freeGames, lockAndSpin, jackpot, modifiers, cascade, respins, collection, weightedBonus].some((entry) => entry !== undefined);
    if (!hasAny) {
        return (
            <SummaryCard legend="Mechanics" icon={<IconSettings size={17} stroke={1.7} aria-hidden="true" />}>
                <EmptyState message="No extra features — the game runs on the base reels and paytable." />
            </SummaryCard>
        );
    }
    return (
        <SummaryCard legend="Mechanics" icon={<IconSettings size={17} stroke={1.7} aria-hidden="true" />}>
            <div className="studio-summary-mechanics-grid">
                {freeGames && (
                    <MechanicCard title="Free games">
                        <dl className="studio-summary-facts studio-summary-facts--compact">
                            <div><dt>Scatter symbol</dt><dd>{freeGames.scatterSymbol || "—"}</dd></div>
                            <div>
                                <dt>Cap</dt>
                                <dd>{freeGames.maxFreeGames === undefined ? "Uncapped" : `${freeGames.maxFreeGames} per feature`}</dd>
                            </div>
                        </dl>
                        {Object.keys(freeGames.awardsByCount).length > 0 && (
                            <div className="studio-summary-chip-list">
                                {Object.entries(freeGames.awardsByCount)
                                    .sort(([left], [right]) => Number(left) - Number(right))
                                    .map(([count, awarded]) => (
                                        <span key={count} className="studio-summary-data-chip">
                                            {count} scatters → {awarded} free {awarded === 1 ? "game" : "games"}
                                        </span>
                                    ))}
                            </div>
                        )}
                    </MechanicCard>
                )}
                {cascade && (
                    <MechanicCard title="Cascade">
                        <dl className="studio-summary-facts studio-summary-facts--compact">
                            <div><dt>Maximum winning removals</dt><dd>{cascade.maxCascades}</dd></div>
                        </dl>
                        <Text size="xs" c="dimmed" mt={6}>A terminal losing evaluation completes the cascade; a further win rolls back the spin.</Text>
                    </MechanicCard>
                )}
                {respins && (
                    <MechanicCard title="Respins">
                        <dl className="studio-summary-facts studio-summary-facts--compact">
                            <div><dt>Trigger</dt><dd>{respins.trigger.symbolId} × {respins.trigger.minimumCount}</dd></div>
                            <div><dt>Grant</dt><dd>{respins.grant}</dd></div>
                            <div><dt>Retrigger</dt><dd>{respins.retrigger}</dd></div>
                            <div><dt>Maximum respins</dt><dd>{respins.maxRespins}</dd></div>
                        </dl>
                        <Text size="xs" c="dimmed" mt={6}>Continuation stake is zero; each accepted spin pays its own win.</Text>
                    </MechanicCard>
                )}
                {weightedBonus && (
                    <MechanicCard title="Weighted bonus">
                        <dl className="studio-summary-facts studio-summary-facts--compact">
                            <div><dt>Id</dt><dd>{weightedBonus.id}</dd></div>
                            <div><dt>Context</dt><dd>{weightedBonus.context}</dd></div>
                            <div><dt>Trigger</dt><dd>{weightedBonus.trigger.symbolId} × {weightedBonus.trigger.minimumCount}</dd></div>
                            <div><dt>Feature</dt><dd>{weightedBonus.feature.id} · max {weightedBonus.feature.maxDuration}</dd></div>
                        </dl>
                        {weightedBonus.outcomes.length > 0 && (
                            <div className="studio-summary-chip-list">
                                {weightedBonus.outcomes.map((outcome) => (
                                    <span key={outcome.id} className="studio-summary-data-chip">
                                        {outcome.id}: weight {outcome.weight} · {outcome.payout} {outcome.payoutUnits} · {outcome.duration} · target {outcome.targetId}
                                    </span>
                                ))}
                            </div>
                        )}
                    </MechanicCard>
                )}
                {collection && (
                    <MechanicCard title="Collection">
                        <dl className="studio-summary-facts studio-summary-facts--compact">
                            <div><dt>Symbol</dt><dd>{collection.symbolId}</dd></div>
                            <div><dt>Contribution</dt><dd>{collection.contribution}</dd></div>
                            <div><dt>Threshold</dt><dd>{collection.threshold}</dd></div>
                            <div><dt>Cap</dt><dd>{collection.cap}</dd></div>
                            <div><dt>Reset</dt><dd>{collection.reset}</dd></div>
                            <div><dt>Payout</dt><dd>{collection.payout}</dd></div>
                        </dl>
                    </MechanicCard>
                )}
                {modifiers && (
                    <MechanicCard title="Screen modifiers">
                        <Text size="xs" c="dimmed" mb={6}>Ordered after generation, confined to evaluation; winning wild factors multiply before aggregation.</Text>
                        {modifiers.wilds.length > 0 && (
                            <div className="studio-summary-chip-list">
                                {modifiers.wilds.map((wild) => (
                                    <span key={wild.symbol} className="studio-summary-data-chip">
                                        Wild {wild.symbol}: {wild.substitutes === undefined ? "any regular symbol" : wild.substitutes.join(", ") || "none"} · factor {wild.factor ?? 1}
                                    </span>
                                ))}
                            </div>
                        )}
                        {modifiers.rules.map((rule, index) => {
                            let detail: string;
                            if (rule.type === "transform") detail = `${rule.from} → ${rule.to}`;
                            else {
                                detail = rule.symbol;
                                if (rule.type === "sticky") detail += `, lifetime ${rule.lifetime}`;
                                if (rule.type === "reel") detail += `, reels ${rule.reels.join(", ")}`;
                            }
                            return (
                                <Text key={rule.id} size="xs" c="dimmed" mt={4}>
                                    Rule {index + 1}: {rule.id}, {rule.type}, {rule.space} {JSON.stringify(rule.positions)}; {detail}.
                                </Text>
                            );
                        })}
                    </MechanicCard>
                )}
                {lockAndSpin && (
                    <MechanicCard title="Lock & Spin">
                        <dl className="studio-summary-facts studio-summary-facts--compact">
                            <div><dt>Minimum locks</dt><dd>{lockAndSpin.minimumCount}</dd></div>
                            <div><dt>Initial respins</dt><dd>{lockAndSpin.initialRespins}</dd></div>
                            <div><dt>Retrigger</dt><dd>{lockAndSpin.retriggerPolicy}</dd></div>
                        </dl>
                    </MechanicCard>
                )}
                {jackpot && (
                    <MechanicCard title="Jackpot">
                        <dl className="studio-summary-facts studio-summary-facts--compact">
                            <div><dt>Pool</dt><dd>{jackpot.pool.id} · {jackpot.pool.type}</dd></div>
                            <div><dt>Contribution</dt><dd>{jackpot.contribution.percentage}%</dd></div>
                            <div><dt>Trigger</dt><dd>{jackpot.trigger.symbolId} × {jackpot.trigger.minimumCount}</dd></div>
                            <div><dt>Award</dt><dd>{jackpot.award}</dd></div>
                        </dl>
                    </MechanicCard>
                )}
            </div>
        </SummaryCard>
    );
}

export function SummaryModelView({
    projection,
    artwork,
    reelsSampleControls,
}: {
    projection: GameModelProjection;
    artwork?: SymbolArtwork;
    reelsSampleControls?: {onNewSample: () => void; loading: boolean};
}) {
    const symbols = projection.symbols.status === "available" ? projection.symbols.data : [];
    return (
        <div className="studio-summary-sections">
            <SummaryBasicsSection section={projection.basics} />
            <SummaryLayoutSection section={projection.layout} />
            <SummarySymbolsSection section={projection.symbols} artwork={artwork} />
            <SummaryReelsSection
                section={projection.reels}
                symbols={symbols}
                artwork={artwork}
                sampleControls={reelsSampleControls}
            />
            <SummaryPaytableSection section={projection.paytable} symbols={symbols} artwork={artwork} />
            <SummaryBetsSection section={projection.betsAndModes} />
            <SummaryMechanicsSection section={projection.mechanics} />
            <SummaryLimitsSection section={projection.limits} />
        </div>
    );
}
