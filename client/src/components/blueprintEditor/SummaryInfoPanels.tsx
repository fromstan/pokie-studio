import {Badge, Text} from "@mantine/core";
import {
    IconAdjustments,
    IconCards,
    IconCoins,
    IconCurrencyDollar,
    IconInfoCircle,
    IconLayoutGrid,
} from "@tabler/icons-react";
import {useState} from "react";
import type {
    GameModelBasics,
    GameModelBetMode,
    GameModelBetsAndModes,
    GameModelLayout,
    GameModelLimits,
    GameModelPaytableRow,
    GameModelProjection,
    GameModelSymbol,
} from "../../api/types";
import {EmptyState} from "../common/EmptyState";
import {SymbolPresentation, type SymbolArtwork} from "../common/SymbolPresentation";
import {BoardPreview} from "./BoardPreview";
import {SummaryCard, SummaryUnavailable, formatSummaryNumber, type SummaryEditProps} from "./SummaryShared";

function Stat({label, value, accent}: {label: string; value: string; accent?: boolean}) {
    return (
        <div className={`studio-summary-stat${accent === true ? " studio-summary-stat--accent" : ""}`}>
            <span className="studio-summary-stat-label">{label}</span>
            <span className="studio-summary-stat-value">{value}</span>
        </div>
    );
}

export function SummaryBasicsPanel({section, onEdit, editId}: {section: GameModelProjection["basics"]} & SummaryEditProps) {
    if (section.status === "unavailable") {
        return (
            <SummaryCard title="Game basics" icon={<IconInfoCircle size={17} stroke={1.7} aria-hidden="true" />} span="half" onEdit={onEdit} editId={editId}>
                <SummaryUnavailable reason={section.reason} />
            </SummaryCard>
        );
    }
    const basics: GameModelBasics = section.data;
    return (
        <SummaryCard
            title="Game basics"
            icon={<IconInfoCircle size={17} stroke={1.7} aria-hidden="true" />}
            span="half"
            onEdit={onEdit}
            editId={editId}
            badges={<Badge variant="light" tt="none">{basics.version === undefined ? "No version" : `v${basics.version}`}</Badge>}
        >
            <div className="studio-summary-hero">
                <div className="studio-summary-hero-main">
                    <Text className="studio-summary-hero-name">{basics.name ?? "Untitled game"}</Text>
                    <span className="studio-summary-hero-id">{basics.id ?? "—"}</span>
                </div>
                <div className="studio-summary-stat-grid">
                    <Stat
                        label="Max win cap"
                        value={basics.maxWin === undefined ? "No cap" : `${formatSummaryNumber(basics.maxWin)}×`}
                        accent={basics.maxWin !== undefined}
                    />
                    <Stat label="Author" value={basics.author ?? "—"} />
                </div>
                {basics.description !== undefined && basics.description.length > 0 && (
                    <Text size="xs" c="dimmed" lineClamp={2}>{basics.description}</Text>
                )}
            </div>
        </SummaryCard>
    );
}

function winModelLabel(layout: GameModelLayout): string {
    if (layout.winModel.type === "lines") return "Lines";
    if (layout.winModel.type === "ways") return "Ways";
    return layout.winModel.minimumClusterSize === undefined
        ? "Clusters"
        : `Clusters · ${layout.winModel.minimumClusterSize}+`;
}

export function SummaryLayoutPanel({section, onEdit, editId}: {section: GameModelProjection["layout"]} & SummaryEditProps) {
    const [hoveredLine, setHoveredLine] = useState<number>();
    const [pinnedLine, setPinnedLine] = useState<number>();
    const activeLine = hoveredLine ?? pinnedLine;
    const unavailableReason = section.status === "unavailable" ? section.reason : undefined;
    const data = section.status === "unavailable" ? undefined : section.data;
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
        <SummaryCard
            title="Layout"
            icon={<IconLayoutGrid size={17} stroke={1.7} aria-hidden="true" />}
            span="full"
            className="studio-summary-layout"
            onEdit={onEdit}
            editId={editId}
            badges={data === undefined ? undefined : (
                <>
                    <span className="studio-summary-pill">{reels} × {rows}</span>
                    <Badge variant="light" tt="none">{winModelLabel(data)}</Badge>
                </>
            )}
        >
            {unavailableReason !== undefined ? (
                <SummaryUnavailable reason={unavailableReason} />
            ) : data !== undefined && (
                <>
                    <div className="studio-summary-layout-grid">
                        <div className="studio-summary-board-panel" data-pokie-summary-board="true">
                            <BoardPreview
                                reels={reels}
                                rows={rows}
                                paylines={isLines ? paylines : []}
                                activeLine={isLines ? activeLine : undefined}
                                highlightedCells={clusterCells}
                            />
                        </div>
                        <div className="studio-summary-layout-summary">
                            <div className="studio-summary-stat-grid">
                                <Stat label="Reels" value={String(reels)} />
                                <Stat label="Rows" value={String(rows)} />
                                <Stat label="Win model" value={winModelLabel(data)} />
                                {isLines && <Stat label="Paylines" value={String(data.paylineCount ?? paylines.length)} accent />}
                                {windowCount !== undefined && <Stat label="Ways" value={formatSummaryNumber(windowCount)} accent />}
                                {clusterSize !== undefined && <Stat label="Cluster min" value={`${clusterSize}+`} accent />}
                            </div>
                            <div className="studio-summary-callout">
                                <Badge variant="light">
                                    {isLines
                                        ? `${paylines.length} ${paylines.length === 1 ? "line" : "lines"}`
                                        : windowCount !== undefined
                                            ? `${formatSummaryNumber(windowCount)} ways`
                                            : `${clusterSize}+ connected`}
                                </Badge>
                                <Text size="xs" c="dimmed">
                                    {isLines
                                        ? "Select a line to isolate it."
                                        : windowCount !== undefined
                                            ? "Adjacent matches from the leftmost reel."
                                            : "Connected matching cells; highlighted is an example."}
                                </Text>
                            </div>
                        </div>
                    </div>

                    {isLines && (
                        paylines.length > 0 ? (
                            <div className="studio-summary-paylines">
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

export function SummarySymbolsPanel({
    section,
    artwork,
    onEdit,
    editId,
}: {
    section: GameModelProjection["symbols"];
    artwork?: SymbolArtwork;
} & SummaryEditProps) {
    if (section.status === "unavailable") {
        return (
            <SummaryCard title="Symbols" icon={<IconCards size={17} stroke={1.7} aria-hidden="true" />} span="half" onEdit={onEdit} editId={editId}>
                <SummaryUnavailable reason={section.reason} />
            </SummaryCard>
        );
    }
    const symbols = section.data;
    const wildCount = symbols.filter((symbol) => symbol.isWild).length;
    const scatterCount = symbols.filter((symbol) => symbol.isScatter).length;
    return (
        <SummaryCard
            title="Symbols"
            icon={<IconCards size={17} stroke={1.7} aria-hidden="true" />}
            span="half"
            onEdit={onEdit}
            editId={editId}
            badges={symbols.length === 0 ? undefined : (
                <>
                    <Badge variant="light" tt="none">{symbols.length}</Badge>
                    {wildCount > 0 && <Badge variant="light" color="grape" tt="none">{wildCount} wild</Badge>}
                    {scatterCount > 0 && <Badge variant="light" color="orange" tt="none">{scatterCount} scatter</Badge>}
                </>
            )}
        >
            {symbols.length === 0 ? (
                <EmptyState message="No symbols configured." />
            ) : (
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
                            {symbol.isWild && <Badge size="xs" variant="light" color="grape">Wild</Badge>}
                            {symbol.isScatter && <Badge size="xs" variant="light" color="orange">Scatter</Badge>}
                        </div>
                    ))}
                </div>
            )}
        </SummaryCard>
    );
}

export function SummaryPaytablePanel({
    section,
    symbols,
    artwork,
    onEdit,
    editId,
}: {
    section: GameModelProjection["paytable"];
    symbols: GameModelSymbol[];
    artwork?: SymbolArtwork;
} & SummaryEditProps) {
    if (section.status === "unavailable") {
        return (
            <SummaryCard title="Paytable" icon={<IconCoins size={17} stroke={1.7} aria-hidden="true" />} span="half" onEdit={onEdit} editId={editId}>
                <SummaryUnavailable reason={section.reason} />
            </SummaryCard>
        );
    }
    const rows: GameModelPaytableRow[] = section.data;
    if (rows.length === 0) {
        return (
            <SummaryCard title="Paytable" icon={<IconCoins size={17} stroke={1.7} aria-hidden="true" />} span="half" onEdit={onEdit} editId={editId}>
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
        <SummaryCard
            title="Paytable"
            icon={<IconCoins size={17} stroke={1.7} aria-hidden="true" />}
            span="half"
            onEdit={onEdit}
            editId={editId}
            badges={<Badge variant="light" tt="none">× bet</Badge>}
        >
            <div className="studio-summary-paytable">
                {[...grouped.entries()].map(([symbolId, tiers]) => {
                    const symbol = symbolMap.get(symbolId);
                    return (
                        <div key={symbolId} className="studio-summary-paytable-symbol">
                            <div className="studio-summary-paytable-symbol-head">
                                <span className="studio-summary-symbol-art">
                                    <SymbolPresentation symbolId={symbolId} artwork={artwork} size={30} />
                                </span>
                                {symbol?.isScatter && <Badge size="xs" color="orange" variant="light">Anywhere</Badge>}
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
                                                <Text size="xs" c="dimmed">{row.matchCount}×</Text>
                                                <Text fw={700} size="sm">{formatSummaryNumber(row.payout)}×</Text>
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

function BetModeTile({mode}: {mode: GameModelBetMode}) {
    return (
        <div className="studio-summary-mode-card">
            <div className="studio-summary-mode-head">
                <Text fw={700} size="sm">{mode.label ?? mode.id}</Text>
                {mode.runtimeType !== undefined && <Badge size="xs" variant="light" tt="none">{mode.runtimeType}</Badge>}
            </div>
            <div className="studio-summary-mode-facts">
                <span>cost <strong>×{formatSummaryNumber(mode.costMultiplier ?? 1)}</strong></span>
                <span>RTP <strong>{mode.targetRtp === undefined ? "—" : `${formatSummaryNumber(mode.targetRtp * 100)}%`}</strong></span>
                {mode.forcedFreeGames !== undefined && <span>free games <strong>{mode.forcedFreeGames}</strong></span>}
            </div>
        </div>
    );
}

export function SummaryBetsPanel({section, onEdit, editId}: {section: GameModelProjection["betsAndModes"]} & SummaryEditProps) {
    if (section.status === "unavailable") {
        return (
            <SummaryCard title="Bets & modes" icon={<IconCurrencyDollar size={17} stroke={1.7} aria-hidden="true" />} span="half" onEdit={onEdit} editId={editId}>
                <SummaryUnavailable reason={section.reason} />
            </SummaryCard>
        );
    }
    const data: GameModelBetsAndModes = section.data;
    return (
        <SummaryCard
            title="Bets & modes"
            icon={<IconCurrencyDollar size={17} stroke={1.7} aria-hidden="true" />}
            span="half"
            onEdit={onEdit}
            editId={editId}
            badges={<Badge variant="light" tt="none">{data.availableBets.length} bets</Badge>}
        >
            {data.availableBets.length === 0 ? (
                <EmptyState message="No available bets configured." />
            ) : (
                <div className="studio-summary-bet-ladder" aria-label="Available bets">
                    {data.availableBets.map((bet, index) => (
                        <span key={`${bet}-${index}`} className="studio-summary-bet-chip">{bet}</span>
                    ))}
                </div>
            )}
            {data.betModes.length === 0 ? (
                <Text size="xs" c="dimmed" mt="sm">Base bets only.</Text>
            ) : (
                <div className="studio-summary-mode-grid">
                    {data.betModes.map((mode) => <BetModeTile key={mode.id} mode={mode} />)}
                </div>
            )}
        </SummaryCard>
    );
}

export function SummaryLimitsPanel({section, onEdit, editId}: {section: GameModelProjection["limits"]} & SummaryEditProps) {
    if (section.status === "unavailable") {
        return (
            <SummaryCard title="Limits" icon={<IconAdjustments size={17} stroke={1.7} aria-hidden="true" />} span="half" onEdit={onEdit} editId={editId}>
                <SummaryUnavailable reason={section.reason} />
            </SummaryCard>
        );
    }
    const data: GameModelLimits = section.data;
    if (data.minBet === undefined && data.maxBet === undefined) {
        return (
            <SummaryCard title="Limits" icon={<IconAdjustments size={17} stroke={1.7} aria-hidden="true" />} span="half" onEdit={onEdit} editId={editId}>
                <EmptyState message="No bet limits configured." />
            </SummaryCard>
        );
    }
    return (
        <SummaryCard
            title="Limits"
            icon={<IconAdjustments size={17} stroke={1.7} aria-hidden="true" />}
            span="half"
            onEdit={onEdit}
            editId={editId}
            badges={<Badge variant="light" tt="none">Bet range</Badge>}
        >
            <div className="studio-summary-limit-track" aria-hidden="true">
                <span className="studio-summary-limit-track-fill" />
                <span className="studio-summary-limit-track-dot is-start" />
                <span className="studio-summary-limit-track-dot is-end" />
            </div>
            <div className="studio-summary-limit-range">
                <div className="studio-summary-limit-card">
                    <span className="studio-summary-stat-label">Minimum</span>
                    <span className="studio-summary-limit-value">{data.minBet ?? "—"}</span>
                </div>
                <span className="studio-summary-limit-arrow" aria-hidden="true">→</span>
                <div className="studio-summary-limit-card">
                    <span className="studio-summary-stat-label">Maximum</span>
                    <span className="studio-summary-limit-value">{data.maxBet ?? "—"}</span>
                </div>
            </div>
        </SummaryCard>
    );
}
