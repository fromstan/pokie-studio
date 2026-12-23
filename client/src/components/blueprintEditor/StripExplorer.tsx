import {Badge, Button, Checkbox, Group, Modal, NumberInput, Text, TextInput} from "@mantine/core";
import {IconArrowsMaximize, IconChevronDown, IconChevronUp, IconCrosshair, IconSearch, IconViewfinder} from "@tabler/icons-react";
import {type CSSProperties, type RefObject, useEffect, useMemo, useRef, useState} from "react";
import {useHoldRepeat} from "../../hooks/useHoldRepeat";
import {EmptyState} from "../common/EmptyState";
import {SymbolPresentation, type SymbolArtwork} from "../common/SymbolPresentation";
import {ReelSpinner} from "./ReelSpinner";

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


/** Mouse drag scrolling with release momentum, like spinning a reel with the pointer. */
function useMomentumScroll() {
    const gesture = useRef<{
        element: HTMLDivElement;
        pointerId: number;
        startY: number;
        startTop: number;
        lastTop: number;
        lastTime: number;
        velocity: number;
        moved: boolean;
    } | undefined>(undefined);
    const momentum = useRef<number | undefined>(undefined);
    const suppressClick = useRef(false);

    const stopMomentum = (): void => {
        if (momentum.current !== undefined) cancelAnimationFrame(momentum.current);
        momentum.current = undefined;
    };
    const clampTop = (element: HTMLDivElement, top: number): number => {
        const max = Math.max(0, element.scrollHeight - element.clientHeight);
        return Math.max(0, Math.min(max, top));
    };
    const onPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
        if (event.pointerType === "touch" || event.button !== 0) return;
        const element = event.currentTarget;
        stopMomentum();
        // Capture only once the pointer really drags: capturing on pointerdown would retarget the
        // trailing click away from the row button and break selecting a stop.
        gesture.current = {
            element,
            pointerId: event.pointerId,
            startY: event.clientY,
            startTop: element.scrollTop,
            lastTop: element.scrollTop,
            lastTime: performance.now(),
            velocity: 0,
            moved: false,
        };
    };
    const onPointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
        const current = gesture.current;
        if (current === undefined || current.pointerId !== event.pointerId) return;
        const deltaY = event.clientY - current.startY;
        if (!current.moved && Math.abs(deltaY) > 4) {
            current.moved = true;
            current.element.setPointerCapture(event.pointerId);
        }
        if (!current.moved) return;
        const now = performance.now();
        const next = clampTop(current.element, current.startTop - deltaY);
        current.element.scrollTop = next;
        const elapsed = Math.max(1, now - current.lastTime);
        current.velocity = (next - current.lastTop) / elapsed;
        current.lastTop = next;
        current.lastTime = now;
        suppressClick.current = true;
        event.preventDefault();
    };
    const onPointerEnd = (event: React.PointerEvent<HTMLDivElement>): void => {
        const current = gesture.current;
        if (current === undefined || current.pointerId !== event.pointerId) return;
        if (current.element.hasPointerCapture(event.pointerId)) current.element.releasePointerCapture(event.pointerId);
        gesture.current = undefined;
        if (!current.moved || Math.abs(current.velocity) < 0.03) {
            suppressClick.current = false;
            return;
        }
        const {element} = current;
        let velocity = current.velocity;
        let last = performance.now();
        const tick = (now: number): void => {
            const elapsed = Math.min(48, now - last);
            last = now;
            const before = element.scrollTop;
            const after = clampTop(element, before + velocity * elapsed);
            element.scrollTop = after;
            velocity *= Math.pow(0.94, elapsed / 16);
            if (after !== before && Math.abs(velocity) > 0.02) {
                momentum.current = requestAnimationFrame(tick);
                return;
            }
            momentum.current = undefined;
        };
        momentum.current = requestAnimationFrame(tick);
    };
    const consumeSuppressedClick = (): boolean => {
        if (!suppressClick.current) return false;
        suppressClick.current = false;
        return true;
    };

    return {
        handlers: {
            onPointerDown,
            onPointerMove,
            onPointerUp: onPointerEnd,
            onPointerCancel: onPointerEnd,
        },
        consumeSuppressedClick,
    };
}

/**
 * Independent strip explorer: its own spinning window with arrows above and below the reel, and
 * every reel's strip side by side with per-reel window highlights. A window mask keeps the visible
 * rows bright and dims everything else, so the 5x3 screen reads at a glance.
 */
export function StripExplorer({
    strips,
    defaultRows,
    wilds = [],
    scatters = [],
    artwork,
}: {
    strips: readonly (readonly string[])[];
    defaultRows: number;
    wilds?: readonly string[];
    scatters?: readonly string[];
    artwork?: SymbolArtwork;
}) {
    const [rows, setRows] = useState<number>(defaultRows);
    useEffect(() => {
        setRows(Math.max(1, Math.floor(defaultRows)));
    }, [defaultRows]);
    const visibleRows = Math.max(1, Math.floor(rows));

    // The explorer owns its reel selection: it never drives (and is never driven by) the sibling
    // Stop window preview.
    const [reelState, setReelState] = useState(0);
    const reel = strips.length === 0 ? 0 : Math.max(0, Math.min(strips.length - 1, reelState));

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

    const [expanded, setExpanded] = useState(false);
    const [query, setQuery] = useState("");
    const {handlers: dragScrollHandlers, consumeSuppressedClick} = useMomentumScroll();
    const [showWindow, setShowWindow] = useState(true);
    const [showPositions, setShowPositions] = useState(true);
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

    // Every rendered row carries its stop number: original rows via data-pokie-strip-row, the
    // cyclic repeats below via data-pokie-strip-cycle-row.
    const rowStopOf = (row: Element): number | undefined => {
        const raw = row.getAttribute("data-pokie-strip-row") ?? row.getAttribute("data-pokie-strip-cycle-row");
        if (raw === null) return undefined;
        const value = Number(raw);
        return Number.isFinite(value) ? value : undefined;
    };
    const rowsInColumn = (container: HTMLDivElement): HTMLElement[] => Array.from(container.querySelectorAll<HTMLElement>(".studio-strip-row"));
    const topEdgeOf = (container: HTMLDivElement): number => container.getBoundingClientRect().top;

    const scrollColumnToStop = (refs: RefObject<Record<number, HTMLDivElement | null>>, targetReel: number, stop: number): void => {
        const container = refs.current[targetReel];
        if (container === null || container === undefined) return;
        const topEdge = topEdgeOf(container);
        // Pick the occurrence of that stop closest to what is already on screen, so clicks on a cyclic
        // repeat never jump back to the first copy.
        const candidates = rowsInColumn(container).filter((row) => rowStopOf(row) === stop);
        if (candidates.length === 0) return;
        let best = candidates[0] as HTMLElement;
        let bestDistance = Infinity;
        for (const candidate of candidates) {
            const distance = Math.abs(candidate.getBoundingClientRect().top - topEdge);
            if (distance < bestDistance) {
                bestDistance = distance;
                best = candidate;
            }
        }
        const delta = best.getBoundingClientRect().top - topEdge;
        container.scrollTo({top: Math.max(0, container.scrollTop + delta), behavior: "smooth"});
    };

    // Center = snap the whole grid to the frame: each column's nearest row aligns exactly with the
    // window band's top edge and becomes that reel's window start, whatever partial offset the
    // manual or momentum scroll left behind.
    const alignAllToFrame = (refs: RefObject<Record<number, HTMLDivElement | null>>): void => {
        const nextStops: Record<number, number> = {...stopsByReel};
        let touched = false;
        strips.forEach((strip, index) => {
            const container = refs.current[index];
            if (container === null || container === undefined || strip.length === 0) return;
            const topEdge = topEdgeOf(container);
            let bestRow: HTMLElement | undefined;
            let bestStop: number | undefined;
            let bestDistance = Infinity;
            for (const row of rowsInColumn(container)) {
                const stop = rowStopOf(row);
                if (stop === undefined) continue;
                const rect = row.getBoundingClientRect();
                const distance = Math.abs(rect.top - topEdge);
                if (distance < bestDistance) {
                    bestDistance = distance;
                    bestRow = row;
                    bestStop = stop;
                }
            }
            if (bestRow === undefined || bestStop === undefined) return;
            const delta = bestRow.getBoundingClientRect().top - topEdge;
            container.scrollTo({top: Math.max(0, container.scrollTop + delta), behavior: "smooth"});
            nextStops[index] = bestStop;
            touched = true;
        });
        if (touched) setStopsByReel(nextStops);
    };

    // Re-center only when the selection itself changes (or the strip grows/shrinks), never on a
    // parent re-render: otherwise a manual wheel scroll would keep snapping back to the selected stop.
    const lastInlineScrollKey = useRef("");
    useEffect(() => {
        const key = `${reel}:${effectiveStop}:${length}`;
        if (lastInlineScrollKey.current === key) return;
        lastInlineScrollKey.current = key;
        scrollColumnToStop(columnRefs, reel, effectiveStop);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reel, effectiveStop, length]);
    const lastModalScrollKey = useRef("");
    useEffect(() => {
        if (!expanded) return;
        const key = `${reel}:${effectiveStop}:${length}`;
        if (lastModalScrollKey.current === key) return;
        lastModalScrollKey.current = key;
        scrollColumnToStop(modalColumnRefs, reel, effectiveStop);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [expanded, reel, effectiveStop, length]);

    if (strips.length === 0 || length === 0) {
        return <EmptyState message="Add at least one stop to explore this reel strip." />;
    }

    const wraps = effectiveStop + visibleRows > length;
    const displayRows = Math.min(visibleRows, Math.max(1, length));

    const pickRandomStop = (): void => {
        if (length <= 1) return;
        let target = effectiveStop;
        while (target === effectiveStop) target = Math.floor(Math.random() * length);
        moveTo(target);
    };

    const displayToggles = (
        <Group gap="xs" align="center" wrap="nowrap">
            <Checkbox
                size="xs"
                radius="sm"
                label="Positions"
                checked={showPositions}
                onChange={(event) => setShowPositions(event.currentTarget.checked)}
                data-pokie-strip-positions-toggle="true"
            />
            <Button
                size="xs"
                radius="md"
                variant={showWindow ? "light" : "subtle"}
                color={showWindow ? "copper" : "gray"}
                leftSection={<IconViewfinder size={14} />}
                aria-pressed={showWindow}
                data-pokie-strip-window-toggle="true"
                onClick={() => setShowWindow((current) => !current)}
            >
                Window
            </Button>
        </Group>
    );

    const liveWindow = (
        <>
            <Button
                size="xs"
                variant="default"
                radius="md"
                aria-label="Previous stop"
                className="studio-strip-window-arrow"
                style={{height: 18, minHeight: 18, padding: 0}}
                {...previousHold}
            >
                <IconChevronUp size={16} />
            </Button>
            <div className="studio-strip-window-frame" aria-label={`Visible window at stop ${effectiveStop}`}>
                <ReelSpinner
                    strip={activeStrip}
                    stop={effectiveStop}
                    rows={displayRows}
                    reel={reel}
                    artwork={artwork}
                    wildSet={wildSet}
                    scatterSet={scatterSet}
                    onSetStop={(_reel, nextStop) => moveReelTo(reel, nextStop)}
                    variant="strip-explorer"
                />
            </div>
            <Button
                size="xs"
                variant="default"
                radius="md"
                aria-label="Next stop"
                className="studio-strip-window-arrow"
                style={{height: 18, minHeight: 18, padding: 0}}
                {...nextHold}
            >
                <IconChevronDown size={16} />
            </Button>
            <div className="studio-strip-window-caption">
                <Badge variant="light" radius="sm">Stop {effectiveStop}</Badge>
                <Text size="xs" c="dimmed">
                    Reel {reel + 1} · {displayRows} row{displayRows === 1 ? "" : "s"}
                </Text>
                <Text size="xs" c="dimmed" className="studio-strip-window-wrap">
                    {wraps ? "Wraps to stop 0" : "\u00a0"}
                </Text>
            </div>
        </>
    );

    const renderColumns = (large: boolean, refs: RefObject<Record<number, HTMLDivElement | null>>) => (
        <div
            className={`studio-strip-columns${large ? " studio-strip-columns--large" : ""}`}
            style={{"--strip-rows": visibleRows} as CSSProperties}
            data-positions={showPositions ? "true" : "false"}
        >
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
                        <div className="studio-strip-column-viewport">
                        <div
                            className="studio-strip-column-scroll"
                            role="group"
                            aria-label={`Reel ${targetReel + 1} stops`}
                            ref={(element) => {
                                refs.current[targetReel] = element;
                            }}
                            {...dragScrollHandlers}
                        >
                            {(() => {
                                // The strip is cyclic: extra cycles below cycle 0 let any stop align under
                                // the window band at the top and keep wrap-around windows contiguous.
                                const extraCycles = Math.max(1, Math.ceil(24 / Math.max(1, stripLength)));
                                const rows = [];
                                for (let cycle = 0; cycle <= extraCycles; cycle += 1) {
                                    for (let stop = 0; stop < stripLength; stop += 1) {
                                        const symbol = strip[stop] ?? "";
                                        const role = roleOf(symbol, wilds, scatters);
                                        const windowRow = windowRows.get(stop);
                                        const isOriginal = cycle === 0;
                                        const current = isOriginal && stop === start;
                                        const dimmed = dimmedSymbols !== null && !dimmedSymbols.has(symbol);
                                        rows.push(
                                            <button
                                                key={`${cycle}-${stop}`}
                                                type="button"
                                                className={`studio-strip-row${role === undefined ? "" : ` is-${role}`}${windowRow === undefined ? "" : " is-window"}${current ? " is-start" : ""}`}
                                                aria-pressed={current}
                                                aria-label={`Set stop to ${stop}: ${symbol} (reel ${targetReel + 1})`}
                                                tabIndex={isOriginal ? undefined : -1}
                                                data-pokie-strip-row={isOriginal ? stop : undefined}
                                                data-pokie-strip-cycle-row={isOriginal ? undefined : stop}
                                                data-current={current ? "true" : "false"}
                                                data-window-row={isOriginal && windowRow !== undefined ? windowRow : undefined}
                                                data-dimmed={dimmed ? "true" : undefined}
                                                onClick={() => {
                                                    if (consumeSuppressedClick()) return;
                                                    if (targetReel !== reel) setReelState(targetReel);
                                                    moveReelTo(targetReel, stop);
                                                }}
                                            >
                                                <span className="studio-strip-row-index">{stop}</span>
                                                <span className="studio-strip-row-tile">
                                                    <SymbolPresentation symbolId={symbol} artwork={artwork} size={large ? 44 : 30} label="none" fill />
                                                </span>
                                            </button>,
                                        );
                                    }
                                }
                                return rows;
                            })()}
                        </div>
                        {showWindow && <div className="studio-strip-window-band" aria-hidden="true" data-pokie-strip-window-band="true" />}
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
                    <Text size="xs" c="dimmed">
                        {strips.length} reel{strips.length === 1 ? "" : "s"} · {totalStops} stop{totalStops === 1 ? "" : "s"} · drag the reel or hold the arrows · click any stop to select it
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

            <div className="studio-strip-toolbar">
                <Group gap="xs" align="flex-end" wrap="wrap">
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
                    <Button size="xs" variant="default" radius="md" aria-label="Random stop" onClick={pickRandomStop}>
                        Random stop
                    </Button>
                    <Button size="xs" variant="subtle" color="gray" onClick={() => moveTo(0)}>
                        Back to stop 0
                    </Button>
                </Group>
            </div>

            <div className="studio-strip-columns-head">
                <Text className="studio-strip-pane-title">All reels</Text>
                {displayToggles}
            </div>

            <div className="studio-strip-stage">
                <div className="studio-strip-window">{liveWindow}</div>
                <div className="studio-strip-columns-body">
                    {renderColumns(false, columnRefs)}
                </div>
            </div>

            <Modal
                opened={expanded}
                onClose={() => setExpanded(false)}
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
                                onClick={() => alignAllToFrame(modalColumnRefs)}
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
                            <div className="studio-strip-columns-head">
                                <Text className="studio-strip-pane-title">All reels</Text>
                                {displayToggles}
                            </div>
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
