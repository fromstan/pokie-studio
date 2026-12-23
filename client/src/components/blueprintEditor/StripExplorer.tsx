import {Badge, Button, Group, Modal, NumberInput, Text, TextInput} from "@mantine/core";
import {IconArrowsMaximize, IconChevronDown, IconChevronUp, IconCrosshair, IconSearch} from "@tabler/icons-react";
import {type RefObject, useEffect, useMemo, useRef, useState} from "react";
import {useHoldRepeat} from "../../hooks/useHoldRepeat";
import {EmptyState} from "../common/EmptyState";
import {SymbolPresentation, type SymbolArtwork} from "../common/SymbolPresentation";
import {ReelSpinner} from "./ReelSpinner";

type StripPeek = {reel: number; stop: number};

function normalizeStop(value: number | undefined, length: number): number {
    if (length <= 0) return 0;
    const raw = Math.trunc(value ?? 0);
    return ((raw % length) + length) % length;
}

function roleOf(symbol: string, wilds: readonly string[], scatters: readonly string[]): "wild" | "scatter" | undefined {
    if (wilds.includes(symbol)) return "wild";
    if (scatters.includes(symbol)) return "scatter";
    return undefined;
}

/**
 * Independent strip explorer: its own spinning window with arrows above and below the reel, and
 * every reel's strip side by side with per-reel window highlights. Hovering a stop peeks at its
 * window; the full-screen view enlarges everything and dims stops that do not match the filter.
 */
export function StripExplorer({
    strips,
    defaultRows,
    wilds = [],
    scatters = [],
    artwork,
    selectedReel: selectedReelProp,
    onSelectReel,
}: {
    strips: readonly (readonly string[])[];
    defaultRows: number;
    wilds?: readonly string[];
    scatters?: readonly string[];
    artwork?: SymbolArtwork;
    selectedReel?: number;
    onSelectReel?: (reel: number) => void;
}) {
    const [rows, setRows] = useState<number>(defaultRows);
    useEffect(() => {
        setRows(Math.max(1, Math.floor(defaultRows)));
    }, [defaultRows]);
    const visibleRows = Math.max(1, Math.floor(rows));

    const [reelState, setReelState] = useState(selectedReelProp ?? 0);
    useEffect(() => {
        if (selectedReelProp !== undefined) setReelState(selectedReelProp);
    }, [selectedReelProp]);
    const reel = strips.length === 0 ? 0 : Math.max(0, Math.min(strips.length - 1, reelState));
    const selectReel = (next: number): void => {
        setReelState(next);
        onSelectReel?.(next);
    };

    const activeStrip = strips[reel] ?? [];
    const length = activeStrip.length;
    const [stopsByReel, setStopsByReel] = useState<Record<number, number>>({});
    const effectiveStop = normalizeStop(stopsByReel[reel], length);
    const moveReelTo = (targetReel: number, rawStop: number): void => {
        const targetLength = strips[targetReel]?.length ?? 0;
        if (targetLength <= 0) return;
        const next = normalizeStop(rawStop, targetLength);
        setStopsByReel((current) => ({...current, [targetReel]: next}));
    };
    const moveTo = (rawTarget: number): void => moveReelTo(reel, rawTarget);

    const stepRef = useRef(effectiveStop);
    useEffect(() => {
        stepRef.current = effectiveStop;
    }, [effectiveStop]);
    const previousHold = useHoldRepeat<HTMLButtonElement>({
        onPress: () => moveReelTo(reel, stepRef.current - 1),
        delayMs: 320,
        intervalMs: 110,
    });
    const nextHold = useHoldRepeat<HTMLButtonElement>({
        onPress: () => moveReelTo(reel, stepRef.current + 1),
        delayMs: 320,
        intervalMs: 110,
    });

    const [peek, setPeek] = useState<StripPeek>();
    const [expanded, setExpanded] = useState(false);
    const [query, setQuery] = useState("");
    const columnRefs = useRef<Record<number, HTMLDivElement | null>>({});
    const modalColumnRefs = useRef<Record<number, HTMLDivElement | null>>({});

    const wildSet = useMemo(() => new Set(wilds), [wilds]);
    const scatterSet = useMemo(() => new Set(scatters), [scatters]);
    const totalStops = useMemo(() => strips.reduce((sum, strip) => sum + strip.length, 0), [strips]);
    const trimmedQuery = query.trim().toLowerCase();
    const dimmedSymbols = useMemo(() => {
        if (trimmedQuery.length === 0) return null;
        const matching = new Set<string>();
        strips.forEach((strip) => strip.forEach((symbol) => {
            if (symbol.toLowerCase().includes(trimmedQuery)) matching.add(symbol);
        }));
        return matching;
    }, [strips, trimmedQuery]);

    const scrollColumnToStop = (refs: RefObject<Record<number, HTMLDivElement | null>>, targetReel: number, stop: number): void => {
        const container = refs.current[targetReel];
        if (container === null || container === undefined) return;
        const row = container.querySelector<HTMLElement>(`[data-pokie-strip-row="${stop}"]`);
        if (row === null) return;
        const top = row.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop;
        container.scrollTo({top: Math.max(0, top - container.clientHeight / 2 + row.clientHeight / 2), behavior: "smooth"});
    };

    useEffect(() => {
        scrollColumnToStop(columnRefs, reel, effectiveStop);
    }, [reel, effectiveStop, strips]);
    useEffect(() => {
        if (expanded) scrollColumnToStop(modalColumnRefs, reel, effectiveStop);
    }, [expanded, reel, effectiveStop, strips]);

    if (strips.length === 0 || length === 0) {
        return <EmptyState message="Add at least one stop to explore this reel strip." />;
    }

    const wraps = effectiveStop + visibleRows > length;
    const displayReel = peek?.reel ?? reel;
    const displayStrip = strips[displayReel] ?? activeStrip;
    const displayStop = peek === undefined ? effectiveStop : normalizeStop(peek.stop, displayStrip.length);
    const displayRows = Math.min(visibleRows, Math.max(1, displayStrip.length));
    const peeking = peek !== undefined;
    const peekKey = peeking ? `${displayReel}:${displayStop}` : undefined;

    const pickRandomStop = (): void => {
        if (length <= 1) return;
        let target = effectiveStop;
        while (target === effectiveStop) target = Math.floor(Math.random() * length);
        moveTo(target);
    };

    const liveWindow = (
        <>
            <Button size="xs" variant="default" radius="md" aria-label="Previous stop" className="studio-strip-window-arrow" {...previousHold}>
                <IconChevronUp size={16} />
            </Button>
            <div
                className="studio-strip-window-frame"
                aria-label={`Visible window at stop ${effectiveStop}`}
                data-pokie-strip-window-peek={peekKey}
            >
                <ReelSpinner
                    strip={displayStrip}
                    stop={displayStop}
                    rows={displayRows}
                    reel={displayReel}
                    artwork={artwork}
                    wildSet={wildSet}
                    scatterSet={scatterSet}
                    onSetStop={(_reel, nextStop) => moveReelTo(displayReel, nextStop)}
                    variant="strip-explorer"
                />
            </div>
            <Button size="xs" variant="default" radius="md" aria-label="Next stop" className="studio-strip-window-arrow" {...nextHold}>
                <IconChevronDown size={16} />
            </Button>
            <div className="studio-strip-window-caption">
                <Badge variant="light" radius="sm">
                    {peeking ? `Peek · Reel ${displayReel + 1} · Stop ${displayStop}` : `Reel ${reel + 1} · Stop ${effectiveStop}`}
                </Badge>
                <Text size="xs" c="dimmed">
                    {peeking ? "" : `Reel ${displayReel + 1} · `}{displayRows} visible row{displayRows === 1 ? "" : "s"}
                </Text>
                <Text size="xs" c="dimmed" className="studio-strip-window-wrap">
                    {wraps && !peeking ? "Wraps to stop 0" : "\u00a0"}
                </Text>
            </div>
        </>
    );

    const renderColumns = (large: boolean, refs: RefObject<Record<number, HTMLDivElement | null>>) => (
        <div className={`studio-strip-columns${large ? " studio-strip-columns--large" : ""}`}>
            {strips.map((strip, targetReel) => {
                const stripLength = strip.length;
                const start = normalizeStop(stopsByReel[targetReel], stripLength);
                const windowRows = new Map<number, number>();
                for (let offset = 0; offset < visibleRows; offset += 1) {
                    windowRows.set((start + offset) % stripLength, offset);
                }
                const selected = targetReel === reel;
                return (
                    <div
                        key={targetReel}
                        className={`studio-strip-column${selected ? " is-selected" : ""}`}
                        data-pokie-strip-reel={targetReel}
                        data-selected={selected ? "true" : "false"}
                    >
                        <div className="studio-strip-column-head">
                            <span className="studio-strip-column-name">Reel {targetReel + 1}</span>
                            <span className="studio-strip-column-count">{stripLength}</span>
                        </div>
                        <div
                            className="studio-strip-column-scroll"
                            role="group"
                            aria-label={`Reel ${targetReel + 1} stops`}
                            ref={(element) => {
                                refs.current[targetReel] = element;
                            }}
                        >
                            {strip.map((symbol, stop) => {
                                const role = roleOf(symbol, wilds, scatters);
                                const windowRow = windowRows.get(stop);
                                const current = stop === start;
                                const dimmed = dimmedSymbols !== null && !dimmedSymbols.has(symbol);
                                return (
                                    <button
                                        key={stop}
                                        type="button"
                                        className={`studio-strip-row${role === undefined ? "" : ` is-${role}`}${windowRow === undefined ? "" : " is-window"}${current ? " is-start" : ""}`}
                                        aria-pressed={current}
                                        aria-label={`Set stop to ${stop}: ${symbol} (reel ${targetReel + 1})`}
                                        data-pokie-strip-row={stop}
                                        data-current={current ? "true" : "false"}
                                        data-window-row={windowRow === undefined ? undefined : windowRow}
                                        data-dimmed={dimmed ? "true" : undefined}
                                        onClick={() => {
                                            setPeek(undefined);
                                            if (targetReel !== reel) selectReel(targetReel);
                                            moveReelTo(targetReel, stop);
                                        }}
                                        onMouseEnter={() => setPeek({reel: targetReel, stop})}
                                        onFocus={() => setPeek({reel: targetReel, stop})}
                                        onMouseLeave={() => setPeek(undefined)}
                                        onBlur={() => setPeek(undefined)}
                                    >
                                        <span className="studio-strip-row-index">{stop}</span>
                                        <span className="studio-strip-row-tile">
                                            <SymbolPresentation symbolId={symbol} artwork={artwork} size={large ? 44 : 30} label="none" />
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                );
            })}
        </div>
    );

    return (
        <div className="studio-strip-panel" data-pokie-strip-positions="true">
            <header className="studio-strip-head">
                <div className="studio-strip-head-text">
                    <Text className="studio-strip-eyebrow">Strip explorer</Text>
                    <Text size="xs" c="dimmed">
                        {strips.length} reel{strips.length === 1 ? "" : "s"} · {totalStops} stop{totalStops === 1 ? "" : "s"} · click a stop to select it, hover to peek
                    </Text>
                </div>
                <Group gap="xs" wrap="nowrap">
                    <Badge variant="light" color="gray" tt="none" radius="sm">Reel {reel + 1}</Badge>
                    <Button
                        size="xs"
                        variant="default"
                        radius="md"
                        leftSection={<IconArrowsMaximize size={14} />}
                        onClick={() => setExpanded(true)}
                        data-pokie-strip-expand="true"
                    >
                        Open full screen
                    </Button>
                </Group>
            </header>

            <div className="studio-strip-stage">
                <aside className="studio-strip-pane studio-strip-pane--window">
                    <Text className="studio-strip-pane-title">Live window · reel {reel + 1}</Text>
                    <div className="studio-strip-window">{liveWindow}</div>
                    <div className="studio-strip-controls">
                        <div className="studio-strip-controls-grid">
                            <NumberInput
                                size="xs"
                                radius="md"
                                label="Stop position"
                                min={0}
                                max={length - 1}
                                step={1}
                                value={effectiveStop}
                                onChange={(value) => {
                                    if (typeof value === "number" && Number.isFinite(value)) moveTo(value);
                                }}
                            />
                            <NumberInput
                                size="xs"
                                radius="md"
                                label="Visible rows"
                                min={1}
                                step={1}
                                value={rows}
                                onChange={(value) => setRows(typeof value === "number" && Number.isFinite(value) && value >= 1 ? Math.floor(value) : defaultRows)}
                            />
                        </div>
                        <Group gap="xs" wrap="wrap">
                            <Button size="xs" variant="default" radius="md" aria-label="Random stop" onClick={pickRandomStop}>
                                Random stop
                            </Button>
                            <Button size="xs" variant="subtle" color="gray" onClick={() => moveTo(0)}>
                                Back to stop 0
                            </Button>
                        </Group>
                        <Text size="xs" c="dimmed">
                            Drag the reel or hold the arrows around it. Pick any stop on any reel; hover to peek.
                        </Text>
                    </div>
                </aside>
                <section className="studio-strip-pane studio-strip-pane--strips">
                    <Text className="studio-strip-pane-title">All reels</Text>
                    <div className="studio-strip-modal-columns">
                        {renderColumns(false, columnRefs)}
                    </div>
                </section>
            </div>

            <Modal
                opened={expanded}
                onClose={() => {
                    setPeek(undefined);
                    setExpanded(false);
                }}
                title={(
                    <div className="studio-strip-head-text">
                        <Text className="studio-strip-eyebrow">Strip explorer</Text>
                        <Text size="xs" c="dimmed">
                            {strips.length} reel{strips.length === 1 ? "" : "s"} · {totalStops} stop{totalStops === 1 ? "" : "s"} · reel {reel + 1} at stop {effectiveStop}
                        </Text>
                    </div>
                )}
                fullScreen
                data-pokie-strip-modal="true"
            >
                <div className="studio-strip-modal">
                    <header className="studio-strip-modal-bar">
                        <TextInput
                            size="sm"
                            radius="md"
                            aria-label="Filter strip symbols"
                            placeholder="Filter by symbol…"
                            leftSection={<IconSearch size={15} />}
                            value={query}
                            onChange={(event) => setQuery(event.currentTarget.value)}
                            w={240}
                        />
                        {dimmedSymbols !== null && (
                            <Text size="xs" c="dimmed">
                                Dimming every stop that is not {[...dimmedSymbols].join(", ") || "matching"}
                            </Text>
                        )}
                        <Group gap={4} ml="auto" wrap="nowrap">
                            <Button
                                size="xs"
                                variant="subtle"
                                color="gray"
                                leftSection={<IconCrosshair size={14} />}
                                onClick={() => scrollColumnToStop(modalColumnRefs, reel, effectiveStop)}
                            >
                                Center
                            </Button>
                            <Button size="xs" variant="default" radius="md" onClick={() => setExpanded(false)}>Close</Button>
                        </Group>
                    </header>
                    <div className="studio-strip-modal-body">
                        <aside className="studio-strip-pane studio-strip-pane--window">
                            <Text className="studio-strip-pane-title">Live window · reel {reel + 1}</Text>
                            <div className="studio-strip-window">{liveWindow}</div>
                        </aside>
                        <section className="studio-strip-pane studio-strip-pane--strips">
                            <Text className="studio-strip-pane-title">All reels</Text>
                            <div className="studio-strip-modal-columns">
                                {renderColumns(true, modalColumnRefs)}
                            </div>
                        </section>
                    </div>
                </div>
            </Modal>
        </div>
    );
}
