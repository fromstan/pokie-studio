import {Alert, Badge, Button, Group, Modal, NumberInput, Progress, SegmentedControl, Select, Text} from "@mantine/core";
import {
    IconArrowLeft,
    IconArrowRight,
    IconChevronDown,
    IconChevronLeft,
    IconChevronRight,
    IconChevronUp,
    IconCircleMinus,
    IconDice,
    IconEye,
    IconEyeOff,
    IconFilter,
    IconFilterOff,
    IconSearch,
} from "@tabler/icons-react";
import {useEffect, useMemo, useRef, useState} from "react";
import {
    buildReelWindow,
    combinationIndexForStops,
    countReelCombinations,
    countReelSymbol,
    evaluateReelCombination,
    isReelCombinationFilterActive,
    randomCombinationIndex,
    readReelExplorerConfig,
    scanReelCombinations,
    stopsForCombinationIndex,
    type ReelCombinationEvaluation,
    type ReelCombinationFilter,
    type ReelCombinationScanResult,
    type ReelCombinationWin,
} from "../../domain/reelCombinationExplorer";
import {asStringList} from "../../domain/asStringList";
import {defaultSampleStrips} from "../../domain/defaultReelSample";
import {errorMessage} from "../../domain/errorMessage";
import {formatAnalysisNumber} from "../../domain/formatAnalysisNumber";
import {previewReelStripGeneration} from "../../api/apiClient";
import {useStudioApi} from "../../context/StudioApiProvider";
import {EmptyState} from "../common/EmptyState";
import {LoadingState} from "../common/LoadingState";
import {PageSection} from "../common/PageSection";
import {SymbolPresentation, symbolArtworkFromBlueprint} from "../common/SymbolPresentation";
import {SummaryCard} from "./SummaryShared";

const SEARCH_BUDGET = 200_000;
const STORED_MATCHES = 2_000;
const LINE_COLORS = ["#d9480f", "#1971c2", "#2f9e44", "#9c36b5", "#f08c00", "#0c8599", "#e03131", "#5f3dc4", "#2b8a3e", "#a61e4d"];

function literalStrips(blueprint: Record<string, unknown>): string[][] {
    return Array.isArray(blueprint.reelStrips)
        ? blueprint.reelStrips.map((strip) => Array.isArray(strip) ? strip.filter((symbol): symbol is string => typeof symbol === "string") : [])
        : [];
}

function formatCount(value: bigint): string {
    return value.toLocaleString("en-US");
}

function formatMultiplier(value: number): string {
    return `${formatAnalysisNumber(value, 4)}×`;
}

function winTitle(win: ReelCombinationWin): string {
    if (win.kind === "line") return `Line ${win.lineIndex + 1}`;
    if (win.kind === "ways") return `Ways ${win.symbol}`;
    if (win.kind === "cluster") return `Cluster ${win.symbol}`;
    return `Scatter ${win.symbol}`;
}

function winDetail(win: ReelCombinationWin): string {
    if (win.kind === "line") return `${win.symbol} × ${win.count}`;
    if (win.kind === "ways") return `${win.count} reels · ${win.ways.toLocaleString("en-US")} ways`;
    if (win.kind === "cluster") return `${win.count} connected cells`;
    return `${win.count} anywhere`;
}

function cellKey(reel: number, row: number): string {
    return `${reel}:${row}`;
}

const EMPTY_EVALUATION: ReelCombinationEvaluation = {model: "lines", wins: [], totalMultiplier: 0};

function CombinationBoard({
    board,
    strips,
    stops,
    rows,
    wins,
    spin,
    onStepReel,
    wilds,
    scatters,
    artwork,
}: {
    board: string[][];
    strips: readonly string[][];
    stops: readonly number[];
    rows: number;
    wins: readonly ReelCombinationWin[];
    spin: Record<number, {key: number; direction: "up" | "down"}>;
    onStepReel: (reel: number, delta: -1 | 1) => void;
    wilds: readonly string[];
    scatters: readonly string[];
    artwork?: Record<string, string>;
}) {
    const wildSet = useMemo(() => new Set(wilds), [wilds]);
    const scatterSet = useMemo(() => new Set(scatters), [scatters]);
    const wonPositions = useMemo(() => {
        const positions = new Set<string>();
        wins.forEach((win) => win.positions.forEach(([reel, row]) => positions.add(cellKey(reel, row))));
        return positions;
    }, [wins]);
    const lineWins = wins.filter((win): win is Extract<ReelCombinationWin, {kind: "line"}> => win.kind === "line");
    const drag = useRef<{reel: number; pointerId: number; lastY: number; distance: number} | undefined>(undefined);
    const dragStep = 28;
    const finishDrag = (event: React.PointerEvent<HTMLDivElement>): void => {
        if (drag.current?.pointerId !== event.pointerId) return;
        drag.current = undefined;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
        }
    };
    const startDrag = (reel: number, event: React.PointerEvent<HTMLDivElement>): void => {
        if (strips[reel] === undefined || strips[reel]!.length <= 1) return;
        if (event.pointerType === "mouse" && event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {reel, pointerId: event.pointerId, lastY: event.clientY, distance: 0};
    };
    const moveDrag = (event: React.PointerEvent<HTMLDivElement>): void => {
        const current = drag.current;
        if (current === undefined || current.pointerId !== event.pointerId) return;
        current.distance += event.clientY - current.lastY;
        current.lastY = event.clientY;
        const steps = Math.trunc(current.distance / dragStep);
        if (steps === 0) return;
        current.distance -= steps * dragStep;
        // Dragging upward advances the reel; downward goes back, like an iOS picker.
        event.preventDefault();
        onStepReel(current.reel, steps > 0 ? -1 : 1);
    };
    const columns = Math.max(1, board.length);
    const gridStyle = {
        gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
        minWidth: Math.max(280, columns * 44),
    };
    const boardLabel = board.map((column, reel) => `Reel ${reel + 1}: ${column.join(", ")}`).join("; ");

    return (
        <div className="studio-combination-board-block">
            <div className="studio-combination-board-wrap">
                <div className="studio-combination-reel-heads" style={gridStyle}>
                    {strips.map((strip, reel) => (
                        <Button
                            key={reel}
                            size="xs"
                            variant="default"
                            aria-label={`Previous stop on reel ${reel + 1}`}
                            title={`Previous stop on reel ${reel + 1} (now ${stops[reel] ?? 0} of ${Math.max(0, strip.length - 1)})`}
                            className="studio-combination-step-button"
                            disabled={strip.length <= 1}
                            onClick={() => onStepReel(reel, -1)}
                            data-pokie-combination-step="up"
                            data-pokie-combination-step-reel={reel}
                        >
                            <IconChevronUp size={14} stroke={2} />
                        </Button>
                    ))}
                </div>
                <div
                    className="studio-combination-board"
                    style={gridStyle}
                    role="img"
                    aria-label={`Combination board. ${boardLabel}.`}
                    data-pokie-combination-board="true"
                >
                    {strips.map((strip, reel) => (
                        <div
                            key={reel}
                            className="studio-combination-reel-window"
                            data-pokie-combination-drag-reel={reel}
                            onPointerDown={(event) => startDrag(reel, event)}
                            onPointerMove={moveDrag}
                            onPointerUp={finishDrag}
                            onPointerCancel={finishDrag}
                            onLostPointerCapture={finishDrag}
                        >
                            <div
                                className="studio-reel-roll"
                                key={`${reel}-${spin[reel]?.key ?? 0}`}
                                data-spin={spin[reel]?.direction ?? "none"}
                                data-pokie-combination-spin-reel={reel}
                                data-pokie-combination-spin-key={`${reel}-${spin[reel]?.key ?? 0}`}
                            >
                                {Array.from({length: rows}, (_, row) => {
                                    const symbol = board[reel]?.[row] ?? "";
                                    const key = cellKey(reel, row);
                                    const role = wildSet.has(symbol) ? " is-wild" : scatterSet.has(symbol) ? " is-scatter" : "";
                                    const classes = [
                                        "studio-combination-cell",
                                        role,
                                        wonPositions.has(key) ? " is-win" : "",
                                    ].join("");
                                    return (
                                        <div
                                            key={key}
                                            className={classes}
                                            data-pokie-combination-cell={`${reel}:${row}`}
                                            data-symbol={symbol}
                                            title={`${symbol} · reel ${reel + 1}, row ${row + 1}`}
                                        >
                                            <span className="studio-combination-cell-inner">
                                                <SymbolPresentation symbolId={symbol} artwork={artwork} size={34} label="none" />
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                    {lineWins.length > 0 && (
                        <svg
                            className="studio-combination-lines"
                            viewBox={`0 0 ${Math.max(1, columns)} ${Math.max(1, rows)}`}
                            preserveAspectRatio="none"
                            aria-hidden="true"
                        >
                            {lineWins.map((win) => {
                                const color = LINE_COLORS[win.lineIndex % LINE_COLORS.length] as string;
                                const points = [...win.positions]
                                    .sort((left, right) => left[0] - right[0])
                                    .map(([reel, row]) => `${reel + 0.5},${row + 0.5}`)
                                    .join(" ");
                                return (
                                    <g key={win.id} opacity={0.82}>
                                        <polyline
                                            points={points}
                                            fill="none"
                                            stroke={color}
                                            strokeWidth={2.2}
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            vectorEffect="non-scaling-stroke"
                                        />
                                        {win.positions.map(([reel, row]) => (
                                            <circle
                                                key={`${reel}:${row}`}
                                                cx={reel + 0.5}
                                                cy={row + 0.5}
                                                r={0.07}
                                                fill={color}
                                            />
                                        ))}
                                    </g>
                                );
                            })}
                        </svg>
                    )}
                </div>
                <div className="studio-combination-reel-steps" style={gridStyle}>
                    {strips.map((strip, reel) => (
                        <Button
                            key={reel}
                            size="xs"
                            variant="default"
                            aria-label={`Next stop on reel ${reel + 1}`}
                            title={`Next stop on reel ${reel + 1}`}
                            className="studio-combination-step-button"
                            disabled={strip.length <= 1}
                            onClick={() => onStepReel(reel, 1)}
                            data-pokie-combination-step="down"
                            data-pokie-combination-step-reel={reel}
                        >
                            <IconChevronDown size={14} stroke={2} />
                        </Button>
                    ))}
                </div>
            </div>
            <div className="studio-combination-counts" aria-label="Symbols on this combination">
                {Array.from(new Set(board.flat())).filter((symbol) => symbol.length > 0).map((symbol) => {
                    const role = wildSet.has(symbol) ? " is-wild" : scatterSet.has(symbol) ? " is-scatter" : "";
                    const count = countReelSymbol(board, symbol);
                    return (
                        <span key={symbol} className={`studio-combination-count${role}`} title={`${symbol}: ${count} cells`}>
                            <SymbolPresentation symbolId={symbol} artwork={artwork} size={18} label="none" />
                            <strong>{count}</strong>
                        </span>
                    );
                })}
            </div>
        </div>
    );
}

function CombinationWins({
    evaluation,
    hiddenWinIds,
    onToggle,
    onToggleKind,
    onShowAll,
    onHideAll,
    onFindWin,
    onFindAnotherWin,
}: {
    evaluation: ReelCombinationEvaluation;
    hiddenWinIds: ReadonlySet<string>;
    onToggle: (id: string) => void;
    onToggleKind: (kind: ReelCombinationWin["kind"]) => void;
    onShowAll: () => void;
    onHideAll: () => void;
    onFindWin: () => void;
    onFindAnotherWin: () => void;
}) {
    if (evaluation.wins.length === 0) {
        return (
            <div className="studio-combination-no-wins">
                <span className="studio-combination-no-wins-icon" aria-hidden="true">
                    <IconCircleMinus size={18} stroke={1.7} />
                </span>
                <div className="studio-combination-no-wins-copy">
                    <Text fw={600} size="sm">No win on this combination</Text>
                    <Text size="xs" c="dimmed">Try another stop or scan for a winning one.</Text>
                </div>
                <Button size="compact-xs" variant="light" leftSection={<IconSearch size={13} stroke={1.8} />} onClick={onFindWin}>
                    Find a win
                </Button>
            </div>
        );
    }
    const kinds: Array<{kind: ReelCombinationWin["kind"]; label: string}> = [
        {kind: "line", label: "Lines"},
        {kind: "ways", label: "Ways"},
        {kind: "cluster", label: "Clusters"},
        {kind: "scatter", label: "Scatters"},
    ];
    return (
        <div className="studio-combination-wins" data-pokie-combination-wins="true">
            <Group justify="space-between" align="baseline" mb={4} wrap="wrap">
                <Group gap="xs" align="baseline">
                    <Text fw={600} size="sm">Wins on this combination</Text>
                    <Badge variant="light" tt="none">{formatMultiplier(evaluation.totalMultiplier)}</Badge>
                </Group>
                <Group gap={4}>
                    <Button size="compact-xs" variant="light" leftSection={<IconSearch size={13} stroke={1.8} />} onClick={onFindAnotherWin}>
                        Find another win
                    </Button>
                    <Button size="compact-xs" variant="subtle" onClick={onShowAll}>Show all</Button>
                    <Button size="compact-xs" variant="subtle" onClick={onHideAll}>Hide all</Button>
                </Group>
            </Group>
            <div className="studio-combination-win-kinds">
                {kinds.flatMap(({kind, label}) => {
                    const kindWins = evaluation.wins.filter((win) => win.kind === kind);
                    if (kindWins.length === 0) return [];
                    const allHidden = kindWins.every((win) => hiddenWinIds.has(win.id));
                    return (
                        <Button
                            key={kind}
                            size="compact-xs"
                            variant={allHidden ? "subtle" : "light"}
                            leftSection={allHidden ? <IconEyeOff size={13} stroke={1.7} /> : <IconEye size={13} stroke={1.7} />}
                            aria-pressed={!allHidden}
                            onClick={() => onToggleKind(kind)}
                            data-pokie-combination-kind={kind}
                        >
                            {label} {kindWins.length}
                        </Button>
                    );
                })}
            </div>
            {evaluation.wins.map((win) => {
                const hidden = hiddenWinIds.has(win.id);
                const color = win.kind === "line" ? LINE_COLORS[win.lineIndex % LINE_COLORS.length] : undefined;
                return (
                    <button
                        key={win.id}
                        type="button"
                        className={`studio-combination-win${hidden ? " is-hidden" : ""}`}
                        aria-pressed={!hidden}
                        aria-label={`${hidden ? "Show" : "Hide"} ${winTitle(win)}`}
                        onClick={() => onToggle(win.id)}
                        data-pokie-combination-win={win.id}
                        data-pokie-combination-win-hidden={hidden ? "true" : undefined}
                    >
                        <span
                            className={`studio-combination-win-swatch studio-combination-win-swatch--${win.kind}`}
                            style={color === undefined ? undefined : {background: color}}
                            aria-hidden="true"
                        />
                        <span className="studio-combination-win-copy">
                            <Text size="sm" fw={600}>{winTitle(win)}</Text>
                            <Text size="xs" c="dimmed">{winDetail(win)}</Text>
                        </span>
                        <Text size="sm" fw={700} className="studio-combination-win-amount">{formatMultiplier(win.multiplier)}</Text>
                        <span className="studio-combination-win-eye" aria-hidden="true">
                            {hidden ? <IconEyeOff size={15} stroke={1.7} /> : <IconEye size={15} stroke={1.7} />}
                        </span>
                    </button>
                );
            })}
            <div className="studio-combination-total">
                <span>Total return</span>
                <strong>{formatMultiplier(evaluation.totalMultiplier)}</strong>
            </div>
        </div>
    );
}

export function ReelCombinationExplorer({
    blueprint,
    mode,
    embedded = false,
    advanced = false,
}: {
    blueprint: Record<string, unknown>;
    mode: "default" | "reelStrips" | "reelStripGeneration";
    /** Render as a full-width Overview summary card instead of a Reels PageSection. */
    embedded?: boolean;
    /** The dedicated full-screen view: include the search/filter workspace. */
    advanced?: boolean;
}) {
    const fetchImpl = useStudioApi();
    const config = useMemo(() => readReelExplorerConfig(blueprint), [blueprint]);
    const rows = typeof blueprint.rows === "number" && Number.isInteger(blueprint.rows) && blueprint.rows > 0 ? blueprint.rows : 3;
    const reels = typeof blueprint.reels === "number" && Number.isInteger(blueprint.reels) && blueprint.reels > 0 ? blueprint.reels : 5;
    const blueprintSymbols = asStringList(blueprint.symbols);
    const defaultStrips = (): string[][] => defaultSampleStrips(blueprintSymbols, asStringList(blueprint.wilds), asStringList(blueprint.scatters), reels);
    const artwork = symbolArtworkFromBlueprint(blueprint);
    const [strips, setStrips] = useState<string[][]>(() => mode === "default" ? defaultStrips() : mode === "reelStrips" ? literalStrips(blueprint) : []);
    const [resolution, setResolution] = useState<"loading" | "ready" | "error">(mode === "reelStripGeneration" ? "loading" : "ready");
    const [resolutionMessage, setResolutionMessage] = useState<string>();
    const [currentIndex, setCurrentIndex] = useState(0n);
    const [hiddenWinIds, setHiddenWinIds] = useState<ReadonlySet<string>>(new Set());
    const [reelSpin, setReelSpin] = useState<Record<number, {key: number; direction: "up" | "down"}>>({});
    const [spinning, setSpinning] = useState(false);
    const spinTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const spinCounter = useRef(0);
    const previousStops = useRef<number[] | undefined>(undefined);
    const [filter, setFilter] = useState<ReelCombinationFilter>({outcome: "any", minWin: 0, minSymbolCount: 1});
    const [scan, setScan] = useState<ReelCombinationScanResult>();
    const [scanning, setScanning] = useState(false);
    const [matchCursor, setMatchCursor] = useState(0);
    const [scanScope, setScanScope] = useState<"around" | "whole">("whole");
    const [advancedOpened, setAdvancedOpened] = useState(false);
    const resolveRequest = useRef(0);
    const searchRequest = useRef(0);
    const reelSourceIdentity = useMemo(
        () => JSON.stringify({
            reels: blueprint.reels,
            symbols: blueprint.symbols,
            wilds: blueprint.wilds,
            scatters: blueprint.scatters,
            reelStrips: blueprint.reelStrips,
            reelStripGeneration: blueprint.reelStripGeneration,
        }),
        [blueprint],
    );

    useEffect(() => {
        const requestId = ++resolveRequest.current;
        if (mode === "reelStrips") {
            setStrips(literalStrips(blueprint));
            setResolution("ready");
            setResolutionMessage(undefined);
            return;
        }
        if (mode === "default") {
            const sample = defaultStrips();
            setStrips(sample);
            setResolution("ready");
            setResolutionMessage(sample.length === 0 ? "Add symbols to see sample default reels." : undefined);
            return;
        }
        let active = true;
        setResolution("loading");
        setResolutionMessage(undefined);
        // A generated strip is resolved by the same server helper the modeler preview uses. Debounce so
        // dragging a weight does not fire one request per keystroke.
        const timer = setTimeout(() => {
            previewReelStripGeneration(fetchImpl, blueprint)
                .then((result) => {
                    if (!active || requestId !== resolveRequest.current) return;
                    const reels = [...result.reels].sort((left, right) => left.reelIndex - right.reelIndex);
                    const failed = reels.find((reel) => reel.type === "generated" && !reel.success);
                    if (failed !== undefined && failed.type === "generated" && !failed.success) {
                        setStrips([]);
                        setResolution("error");
                        setResolutionMessage(
                            failed.diagnostics
                                .flatMap((diagnostic) => diagnostic.violations.map((violation) => violation.message))
                                .join(" ") || "This reel configuration cannot be resolved.",
                        );
                        return;
                    }
                    setStrips(reels.map((reel) => reel.type === "literal" || reel.success ? reel.strip : []));
                    setResolution("ready");
                    setResolutionMessage(reels.length === 0 ? "No reels are authored yet." : undefined);
                })
                .catch((error: unknown) => {
                    if (!active || requestId !== resolveRequest.current) return;
                    setStrips([]);
                    setResolution("error");
                    setResolutionMessage(errorMessage(error));
                });
        }, 220);
        return () => {
            active = false;
            clearTimeout(timer);
        };
        // Only reel-source fields need a new resolution; a Game name or paytable edit must not spam the
        // generator preview endpoint.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fetchImpl, mode, reelSourceIdentity]);

    const total = useMemo(() => countReelCombinations(strips), [strips]);
    useEffect(() => {
        if (total === 0n) {
            setCurrentIndex(0n);
            return;
        }
        setCurrentIndex((current) => current >= total ? total - 1n : current);
    }, [total]);

    const stops = useMemo(() => stopsForCombinationIndex(strips, currentIndex), [strips, currentIndex]);
    const board = useMemo(() => buildReelWindow(strips, rows, stops), [strips, rows, stops]);

    // Every stop change animates the reels that actually moved. Next/previous only advance the last
    // reel in the odometer; random/last/filter jumps can move several reels at once. Stepping a single
    // reel uses the same path, so it gets the same Reels-section roll animation.
    useEffect(() => {
        const previous = previousStops.current;
        previousStops.current = stops;
        if (previous === undefined) {
            setSpinning(false);
            return;
        }
        const next: Record<number, {key: number; direction: "up" | "down"}> = {};
        stops.forEach((stop, reel) => {
            const before = previous[reel];
            const length = strips[reel]?.length ?? 0;
            if (length <= 1 || before === undefined || before === stop) return;
            let direction: "up" | "down";
            if (before === length - 1 && stop === 0) direction = "up";
            else if (before === 0 && stop === length - 1) direction = "down";
            else direction = stop > before ? "up" : "down";
            next[reel] = {key: ++spinCounter.current, direction};
        });
        if (Object.keys(next).length > 0) {
            setReelSpin((current) => ({...current, ...next}));
            // Keep the previous win overlay off the board until the columns have settled; a line drawn
            // over symbols that are still rolling reads like a glitch.
            setSpinning(true);
            if (spinTimer.current !== undefined) clearTimeout(spinTimer.current);
            spinTimer.current = setTimeout(() => setSpinning(false), 340);
        } else {
            setSpinning(false);
        }
    }, [stops, strips]);

    useEffect(() => () => {
        if (spinTimer.current !== undefined) clearTimeout(spinTimer.current);
    }, []);
    const evaluation = useMemo(
        () => strips.length === 0 ? EMPTY_EVALUATION : evaluateReelCombination(board, config),
        [board, config, strips.length],
    );

    useEffect(() => {
        setHiddenWinIds(new Set());
    }, [evaluation]);

    useEffect(() => {
        setScan(undefined);
        setMatchCursor(0);
        setScanning(false);
        searchRequest.current += 1;
    }, [config, filter, scanScope, strips]);

    const symbolOptions = useMemo(
        () => Array.from(new Set([...blueprintSymbols, ...strips.flat(), ...Object.keys(config.paytable)])).filter((symbol) => symbol.length > 0),
        [blueprintSymbols, config.paytable, strips],
    );
    const activeFilter = isReelCombinationFilterActive(filter);
    const activeFilterCount = [
        filter.outcome !== "any",
        filter.minWin > 0,
        (filter.maxWin ?? 0) > 0,
        filter.symbol !== undefined,
        filter.winSymbol !== undefined,
        (filter.winSymbolCountMin ?? 0) > 0,
        (filter.winSymbolCountMax ?? 0) > 0,
        (filter.winLineCountMin ?? 0) > 0,
        (filter.winLineCountMax ?? 0) > 0,
        filter.payline !== undefined,
    ].filter(Boolean).length;
    const safeTotal = total > BigInt(Number.MAX_SAFE_INTEGER) ? BigInt(Number.MAX_SAFE_INTEGER) : total;

    function patchFilter(patch: Partial<ReelCombinationFilter>): void {
        setFilter((current) => ({...current, ...patch}));
    }

    function goTo(index: bigint): void {
        if (total === 0n) return;
        const nextIndex = ((index % total) + total) % total;
        if (nextIndex === currentIndex) return;
        // Hide the old win overlay in the same render that shows the new screen, before the effect
        // that starts the roll can run. Otherwise a winning line flashes for one frame.
        setSpinning(true);
        setCurrentIndex(nextIndex);
    }

    function stepReel(reel: number, delta: -1 | 1): void {
        const strip = strips[reel];
        if (strip === undefined || strip.length <= 1) return;
        const nextStops = [...stops];
        nextStops[reel] = ((stops[reel] ?? 0) + delta + strip.length) % strip.length;
        goTo(combinationIndexForStops(strips, nextStops));
    }

    function goToMatch(cursor: number): void {
        if (scan === undefined || scan.matches.length === 0) return;
        const nextCursor = ((cursor % scan.matches.length) + scan.matches.length) % scan.matches.length;
        const match = scan.matches[nextCursor];
        if (match === undefined) return;
        goTo(match.index);
        setMatchCursor(nextCursor);
    }

    function runSearch(
        override?: Partial<ReelCombinationFilter>,
        options?: {startIndex?: bigint; stopAfterFirstMatch?: boolean; scope?: "around" | "whole"},
    ): void {
        const effectiveFilter = override === undefined ? filter : {...filter, ...override};
        if (!isReelCombinationFilterActive(effectiveFilter) || strips.length === 0) return;
        const requestId = ++searchRequest.current;
        setScanning(true);
        setTimeout(() => {
            if (requestId !== searchRequest.current) return;
            const oneMatch = options?.stopAfterFirstMatch === true;
            const result = scanReelCombinations({
                strips,
                rows,
                config,
                filter: effectiveFilter,
                startIndex: options?.startIndex ?? currentIndex,
                budget: config.model === "clusters" ? 50_000 : oneMatch ? 50_000 : SEARCH_BUDGET,
                maxMatches: oneMatch ? 1 : STORED_MATCHES,
                scope: options?.scope ?? scanScope,
                stopAfterFirstMatch: oneMatch,
            });
            setScan(result);
            setScanning(false);
            setMatchCursor(0);
            if (result.matches[0] !== undefined) {
                goTo(result.matches[0].index);
            }
        }, 20);
    }

    function findAnotherWin(): void {
        if (total === 0n) return;
        // Jump somewhere else first. Searching from the adjacent stop only nudged the last reel and
        // usually found the same winning line again.
        let randomStart = randomCombinationIndex(total);
        if (total > 1n && randomStart === currentIndex) randomStart = (randomStart + 1n) % total;
        setFilter((current) => ({...current, outcome: "win"}));
        setTimeout(() => runSearch({outcome: "win"}, {
            startIndex: randomStart,
            stopAfterFirstMatch: true,
            scope: "whole",
        }), 0);
    }

    function toggleWin(id: string): void {
        setHiddenWinIds((current) => {
            const next = new Set(current);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    }

    function toggleWinKind(kind: ReelCombinationWin["kind"]): void {
        const ids = evaluation.wins.filter((win) => win.kind === kind).map((win) => win.id);
        if (ids.length === 0) return;
        const allHidden = ids.every((id) => hiddenWinIds.has(id));
        setHiddenWinIds((current) => {
            const next = new Set(current);
            ids.forEach((id) => {
                if (allHidden) next.delete(id);
                else next.add(id);
            });
            return next;
        });
    }

    const scanCoverageLabel = scan === undefined
        ? undefined
        : `Scanned ${scan.scanned.toLocaleString("en-US")} of ${formatCount(scan.total)}${scan.full ? " (full space)" : scan.sampledEvenly ? " (evenly sampled)" : " from here"}`;
    const scanProgress = scan === undefined
        ? 0
        : scan.full
            ? 100
            : Math.min(100, (scan.scanned / Number(scan.total)) * 100);

    const content = (
        <>
            <Group justify="space-between" align="center" wrap="wrap" mb="sm">
                <Group gap="xs" wrap="wrap">
                    <Badge variant="light" tt="none">{formatCount(total)} combinations</Badge>
                    <Badge variant="outline" tt="none">
                        {config.model === "lines"
                            ? `${config.paylines.length} payline${config.paylines.length === 1 ? "" : "s"}`
                            : config.model === "ways"
                                ? "Ways"
                                : `Clusters ${config.minimumClusterSize}+`}
                    </Badge>
                    <Badge variant="outline" tt="none">{rows} row{rows === 1 ? "" : "s"} visible</Badge>
                    {resolution === "loading" && <Badge color="blue" variant="light" tt="none">Updating strips…</Badge>}
                </Group>
                <Text size="xs" c="dimmed">
                    {mode === "default" ? "Sample default reels; the build seeds its own order. " : ""}
                    Drag a reel (or use the arrows) to spin it. Wins follow the authored paytable and{" "}
                    {config.model === "lines" ? "paylines" : config.model === "ways" ? "ways rules" : "cluster rules"}.
                </Text>
            </Group>

            {resolution === "error" ? (
                <Alert color="red" variant="light" title="Could not resolve the reel strips" data-pokie-combination-error="true">
                    <Text size="sm">{resolutionMessage}</Text>
                </Alert>
            ) : resolution === "loading" && strips.length === 0 ? (
                <LoadingState label="Resolving reel strips…" />
            ) : strips.length === 0 || total === 0n ? (
                <EmptyState message={resolutionMessage ?? "Add at least one stop to every reel to browse combinations."} />
            ) : (
                <>
                    <div className="studio-combination-stage">
                        <CombinationBoard
                            board={board}
                            strips={strips}
                            stops={stops}
                            rows={rows}
                            wins={spinning ? [] : evaluation.wins.filter((win) => !hiddenWinIds.has(win.id))}
                            spin={reelSpin}
                            onStepReel={stepReel}
                            wilds={config.wilds}
                            scatters={config.scatters}
                            artwork={artwork}
                        />
                        <aside className="studio-combination-inspector">
                            <div className="studio-combination-index-card">
                                <Group justify="space-between" align="center" gap="xs" wrap="wrap">
                                    <Text size="xs" fw={700} tt="uppercase" c="dimmed">Current combination</Text>
                                    <Group gap={2} wrap="nowrap">
                                        <Button size="compact-sm" variant="subtle" aria-label="First combination" title="First combination" onClick={() => goTo(0n)}>
                                            <IconChevronLeft size={16} stroke={1.8} />
                                            <IconChevronLeft size={16} stroke={1.8} style={{marginLeft: -8}} />
                                        </Button>
                                        <Button size="compact-sm" variant="subtle" aria-label="Previous combination" title="Previous combination" onClick={() => goTo(currentIndex - 1n)}>
                                            <IconChevronLeft size={16} stroke={1.8} />
                                        </Button>
                                        <Button size="compact-sm" variant="subtle" aria-label="Next combination" title="Next combination" onClick={() => goTo(currentIndex + 1n)}>
                                            <IconChevronRight size={16} stroke={1.8} />
                                        </Button>
                                        <Button size="compact-sm" variant="subtle" aria-label="Last combination" title="Last combination" onClick={() => goTo(total - 1n)}>
                                            <IconChevronRight size={16} stroke={1.8} />
                                            <IconChevronRight size={16} stroke={1.8} style={{marginLeft: -8}} />
                                        </Button>
                                    </Group>
                                </Group>
                                <Group gap={6} align="center" mt={6} wrap="wrap">
                                    <NumberInput
                                        aria-label="Combination number"
                                        size="xs"
                                        min={1}
                                        max={Number(safeTotal)}
                                        clampBehavior="blur"
                                        allowDecimal={false}
                                        hideControls
                                        value={Number(currentIndex + 1n)}
                                        onChange={(value) => {
                                            if (typeof value !== "number" || !Number.isFinite(value)) return;
                                            goTo(BigInt(Math.max(1, Math.trunc(value))) - 1n);
                                        }}
                                        w={104}
                                    />
                                    <Text size="xs" c="dimmed">of {formatCount(total)}</Text>
                                    <Button
                                        size="compact-sm"
                                        variant="light"
                                        leftSection={<IconDice size={15} stroke={1.7} />}
                                        aria-label="Pick a random combination"
                                        onClick={() => goTo(randomCombinationIndex(total))}
                                    >
                                        Pick random
                                    </Button>
                                </Group>
                                <div className="studio-combination-stops" aria-label="Reel stop positions">
                                    {strips.map((strip, reel) => (
                                        <NumberInput
                                            key={reel}
                                            label={`R${reel + 1}`}
                                            aria-label={`Reel ${reel + 1} stop`}
                                            size="xs"
                                            min={0}
                                            max={Math.max(0, strip.length - 1)}
                                            clampBehavior="blur"
                                            allowDecimal={false}
                                            value={stops[reel] ?? 0}
                                            onChange={(value) => {
                                                if (typeof value !== "number" || !Number.isFinite(value)) return;
                                                const nextStops = [...stops];
                                                nextStops[reel] = Math.max(0, Math.min(strip.length - 1, Math.trunc(value)));
                                                goTo(combinationIndexForStops(strips, nextStops));
                                            }}
                                        />
                                    ))}
                                </div>
                            </div>
                            <CombinationWins
                                evaluation={evaluation}
                                hiddenWinIds={hiddenWinIds}
                                onToggle={toggleWin}
                                onToggleKind={toggleWinKind}
                                onShowAll={() => setHiddenWinIds(new Set())}
                                onHideAll={() => setHiddenWinIds(new Set(evaluation.wins.map((win) => win.id)))}
                                onFindWin={() => {
                                    setFilter((current) => ({...current, outcome: "win"}));
                                    // The filter-change effect clears stale scan state; run after that effect
                                    // so this one-click action is not cancelled by its own UI update.
                                    setTimeout(() => runSearch({outcome: "win"}, {stopAfterFirstMatch: true}), 0);
                                }}
                                onFindAnotherWin={findAnotherWin}
                            />
                        </aside>
                    </div>

                    {advanced && (
                    <div className="studio-combination-search">
                        <div className="studio-combination-search-head">
                            <Group gap="xs" align="center" wrap="wrap">
                                <span className="studio-combination-search-icon" aria-hidden="true">
                                    <IconFilter size={16} stroke={1.8} />
                                </span>
                                <div>
                                    <Text fw={700} size="sm">Find combinations</Text>
                                    <Text size="xs" c="dimmed">
                                        {activeFilter ? `${activeFilterCount} filter${activeFilterCount === 1 ? "" : "s"} active` : "Add a filter, then scan the space."}
                                    </Text>
                                </div>
                                {activeFilter && <Badge variant="light" size="sm" tt="none">{activeFilterCount}</Badge>}
                            </Group>
                            <Group gap="xs" align="center" wrap="wrap">
                                <SegmentedControl
                                    size="xs"
                                    aria-label="Search scope"
                                    value={scanScope}
                                    onChange={(value) => setScanScope(value === "around" ? "around" : "whole")}
                                    data={[
                                        {value: "whole", label: "Whole space"},
                                        {value: "around", label: "From here"},
                                    ]}
                                />
                                <Button
                                    size="xs"
                                    leftSection={<IconSearch size={15} stroke={1.7} />}
                                    onClick={() => runSearch()}
                                    loading={scanning}
                                    disabled={!activeFilter}
                                    data-pokie-combination-find="true"
                                >
                                    Find matches
                                </Button>
                                <Button
                                    size="compact-sm"
                                    variant="subtle"
                                    leftSection={<IconFilterOff size={14} stroke={1.7} />}
                                    onClick={() => setFilter({outcome: "any", minWin: 0, minSymbolCount: 1})}
                                    disabled={!activeFilter}
                                >
                                    Clear
                                </Button>
                            </Group>
                        </div>

                        <div className="studio-combination-search-grid">
                            <div className="studio-combination-filter">
                                <Text size="xs" fw={600} mb={4}>Outcome</Text>
                                <SegmentedControl
                                    fullWidth
                                    size="xs"
                                    aria-label="Outcome"
                                    value={filter.outcome}
                                    onChange={(value) => {
                                        const outcome = value === "win" || value === "no-win" ? value : "any";
                                        patchFilter({
                                            outcome,
                                            ...(outcome === "win" ? {} : {
                                                winSymbol: undefined,
                                                winSymbolCountMin: undefined,
                                                winSymbolCountMax: undefined,
                                                payline: undefined,
                                                winLineCountMin: undefined,
                                                winLineCountMax: undefined,
                                            }),
                                            ...(value === "no-win" ? {minWin: 0, maxWin: undefined} : {}),
                                        });
                                    }}
                                    data={[
                                        {value: "any", label: "Any"},
                                        {value: "win", label: "Winning"},
                                        {value: "no-win", label: "No win"},
                                    ]}
                                />
                            </div>
                            <div className="studio-combination-filter">
                                <Text size="xs" fw={600} mb={4}>Contains symbol</Text>
                                <Group gap={4} align="center" wrap="nowrap">
                                    <Select
                                        aria-label="Contains symbol"
                                        size="xs"
                                        clearable
                                        searchable
                                        placeholder="Any symbol"
                                        data={symbolOptions}
                                        value={filter.symbol ?? null}
                                        onChange={(value) => patchFilter({symbol: value ?? undefined})}
                                        style={{flex: 1, minWidth: 0}}
                                    />
                                    <Text size="xs" c="dimmed">≥</Text>
                                    <NumberInput
                                        aria-label="Minimum symbol count"
                                        title="Minimum count of the selected symbol"
                                        size="xs"
                                        min={1}
                                        max={strips.length * rows}
                                        allowDecimal={false}
                                        value={filter.minSymbolCount}
                                        onChange={(value) => patchFilter({minSymbolCount: typeof value === "number" && Number.isFinite(value) ? Math.max(1, Math.trunc(value)) : 1})}
                                        disabled={filter.symbol === undefined}
                                        w={66}
                                    />
                                </Group>
                            </div>
                            {filter.outcome !== "no-win" && (
                                <>
                                    <div className="studio-combination-filter">
                                        <Text size="xs" fw={600} mb={4}>Min win (× bet)</Text>
                                        <NumberInput
                                            aria-label="Minimum win multiplier"
                                            size="xs"
                                            min={0}
                                            step={0.5}
                                            allowDecimal
                                            value={filter.minWin}
                                            onChange={(value) => patchFilter({minWin: typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0})}
                                        />
                                    </div>
                                    <div className="studio-combination-filter">
                                        <Text size="xs" fw={600} mb={4}>Max win (× bet)</Text>
                                        <NumberInput
                                            aria-label="Maximum win multiplier"
                                            size="xs"
                                            min={0}
                                            step={0.5}
                                            allowDecimal
                                            placeholder="No max"
                                            value={filter.maxWin ?? ""}
                                            onChange={(value) => patchFilter({maxWin: typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined})}
                                        />
                                    </div>
                                </>
                            )}
                            {filter.outcome === "win" && (
                            <div className="studio-combination-filter">
                                <Text size="xs" fw={600} mb={4}>Winning symbol</Text>
                                <Select
                                    aria-label="Winning symbol"
                                    size="xs"
                                    clearable
                                    searchable
                                    placeholder="Any winner"
                                    data={symbolOptions}
                                    value={filter.winSymbol ?? null}
                                    onChange={(value) => patchFilter({winSymbol: value ?? undefined, ...(value === null ? {winSymbolCountMin: undefined, winSymbolCountMax: undefined} : {})})}
                                />
                                {filter.winSymbol !== undefined && (
                                    <Group gap={4} mt={4} wrap="nowrap">
                                        <NumberInput
                                            aria-label="Minimum winning symbol count"
                                            placeholder="Min count"
                                            size="xs"
                                            min={1}
                                            max={strips.length * rows}
                                            allowDecimal={false}
                                            value={filter.winSymbolCountMin ?? ""}
                                            onChange={(value) => patchFilter({winSymbolCountMin: typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.min(strips.length * rows, Math.trunc(value)) : undefined})}
                                            style={{flex: 1}}
                                        />
                                        <NumberInput
                                            aria-label="Maximum winning symbol count"
                                            placeholder="Max count"
                                            size="xs"
                                            min={1}
                                            max={strips.length * rows}
                                            allowDecimal={false}
                                            value={filter.winSymbolCountMax ?? ""}
                                            onChange={(value) => patchFilter({winSymbolCountMax: typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.min(strips.length * rows, Math.trunc(value)) : undefined})}
                                            style={{flex: 1}}
                                        />
                                    </Group>
                                )}
                            </div>
                            )}
                            {filter.outcome === "win" && config.model === "lines" && config.paylines.length > 0 && (
                                <div className="studio-combination-filter">
                                    <Text size="xs" fw={600} mb={4}>Winning line</Text>
                                    <Select
                                        aria-label="Winning line"
                                        size="xs"
                                        clearable
                                        placeholder="Any line"
                                        data={config.paylines.map((_, index) => ({value: String(index + 1), label: `Line ${index + 1}`}))}
                                        value={filter.payline === undefined ? null : String(filter.payline)}
                                        onChange={(value) => patchFilter({payline: value === null ? undefined : Number(value)})}
                                    />
                                    <Group gap={4} mt={4} wrap="nowrap">
                                        <NumberInput
                                            aria-label="Minimum winning lines"
                                            placeholder="Min lines"
                                            size="xs"
                                            min={1}
                                            max={config.paylines.length}
                                            allowDecimal={false}
                                            value={filter.winLineCountMin ?? ""}
                                            onChange={(value) => patchFilter({winLineCountMin: typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.min(config.paylines.length, Math.trunc(value)) : undefined})}
                                            style={{flex: 1}}
                                        />
                                        <NumberInput
                                            aria-label="Maximum winning lines"
                                            placeholder="Max lines"
                                            size="xs"
                                            min={1}
                                            max={config.paylines.length}
                                            allowDecimal={false}
                                            value={filter.winLineCountMax ?? ""}
                                            onChange={(value) => patchFilter({winLineCountMax: typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.min(config.paylines.length, Math.trunc(value)) : undefined})}
                                            style={{flex: 1}}
                                        />
                                    </Group>
                                </div>
                            )}
                        </div>

                        {scan !== undefined && (
                            <div className="studio-combination-scan" data-pokie-combination-scan={scan.matchCount}>
                                <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                                    <Group gap="xs" align="center" wrap="wrap">
                                        <Badge variant="light" tt="none">
                                            {scan.matchCount.toLocaleString("en-US")} match{scan.matchCount === 1 ? "" : "es"}
                                        </Badge>
                                        <Text size="xs" c="dimmed">{scanCoverageLabel}</Text>
                                    </Group>
                                    {scan.matches.length > 0 && (
                                        <Group gap="xs" align="center" wrap="wrap">
                                            <Button size="compact-xs" variant="default" leftSection={<IconArrowLeft size={14} stroke={1.8} />} onClick={() => goToMatch(matchCursor - 1)}>
                                                Previous
                                            </Button>
                                            <Text size="xs" c="dimmed">
                                                {matchCursor + 1} / {scan.matches.length.toLocaleString("en-US")}{scan.matchCount > scan.matches.length ? "+" : ""}
                                            </Text>
                                            <Button size="compact-xs" variant="default" rightSection={<IconArrowRight size={14} stroke={1.8} />} onClick={() => goToMatch(matchCursor + 1)}>
                                                Next
                                            </Button>
                                        </Group>
                                    )}
                                </Group>
                                <Progress value={scanProgress} size="xs" mt={8} aria-label="Combinations scanned" />
                                {scan.matches.length === 0 && (
                                    <Text size="xs" c="dimmed" mt={6}>
                                        No matches in this scan. Move to another combination or widen the filter.
                                    </Text>
                                )}
                            </div>
                        )}
                    </div>
                    )}

                </>
            )}
        </>
    );

    const advancedButton = advanced ? undefined : (
        <Button
            size="compact-xs"
            variant="light"
            onClick={() => setAdvancedOpened(true)}
            data-pokie-combination-advanced="true"
        >
            Advanced
        </Button>
    );
    const explorer = advanced ? (
        <div
            className="studio-combination-advanced-page"
            data-pokie-combination-explorer="true"
            data-pokie-combination-advanced="true"
            data-pokie-combination-total={total.toString()}
            data-pokie-combination-index={currentIndex.toString()}
        >
            {content}
        </div>
    ) : (
        <div
            className={embedded ? "studio-summary-combination-explorer-slot" : undefined}
            data-pokie-combination-explorer="true"
            data-pokie-combination-total={total.toString()}
            data-pokie-combination-index={currentIndex.toString()}
        >
            {embedded ? (
                <SummaryCard
                    title="Combination explorer"
                    icon={<IconSearch size={17} stroke={1.7} aria-hidden="true" />}
                    badges={advancedButton}
                    span="full"
                    className="studio-summary-combination-explorer"
                >
                    {content}
                </SummaryCard>
            ) : (
                <PageSection
                    legend="Combination explorer"
                    icon={<IconSearch size={17} stroke={1.7} aria-hidden="true" />}
                    action={advancedButton}
                    className="studio-combination-explorer"
                >
                    {content}
                </PageSection>
            )}
        </div>
    );

    return (
        <>
            {explorer}
            {!advanced && (
                <Modal
                    opened={advancedOpened}
                    onClose={() => setAdvancedOpened(false)}
                    fullScreen
                    title="Combination explorer"
                    classNames={{body: "studio-combination-advanced-body"}}
                >
                    <ReelCombinationExplorer blueprint={blueprint} mode={mode} advanced />
                </Modal>
            )}
        </>
    );
}
