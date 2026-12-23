import {Badge, Button, Group, Modal, NumberInput, Text, TextInput} from "@mantine/core";
import {IconArrowsMaximize, IconChevronDown, IconChevronUp, IconCrosshair, IconSearch} from "@tabler/icons-react";
import {type ReactNode, useEffect, useMemo, useRef, useState} from "react";
import type {HoldRepeatHandlers} from "../../hooks/useHoldRepeat";
import {SymbolPresentation, type SymbolArtwork} from "../common/SymbolPresentation";

type StripPositionsPanelProps = {
    strip: readonly string[];
    /** Effective start stop (0-based). */
    stop: number;
    /** Number of rows the window shows. */
    rows: number;
    wilds: readonly string[];
    scatters: readonly string[];
    artwork?: SymbolArtwork;
    onSelectStop: (stop: number) => void;
    previousHold: HoldRepeatHandlers<HTMLButtonElement>;
    nextHold: HoldRepeatHandlers<HTMLButtonElement>;
    /** Live reel window rendered inside the full-screen view. */
    windowSlot?: ReactNode;
};

type WindowEntry = {index: number; rowOffset: number};

function windowEntries(length: number, stop: number, rows: number): WindowEntry[] {
    return Array.from({length: Math.max(1, rows)}, (_, rowOffset) => ({
        index: ((stop + rowOffset) % length + length) % length,
        rowOffset,
    }));
}

function symbolRole(symbol: string, wilds: readonly string[], scatters: readonly string[]): "wild" | "scatter" | undefined {
    if (wilds.includes(symbol)) return "wild";
    if (scatters.includes(symbol)) return "scatter";
    return undefined;
}

/**
 * Everything about the physical strip: every stop with its symbol, which stops the visible window
 * covers and a hover peek of any stop's window. The full-screen view adds filtering and the live
 * spinning window, so a 90+ stop strip stays browsable without a tiny horizontal scroller.
 */
export function StripPositionsPanel({
    strip,
    stop,
    rows,
    wilds,
    scatters,
    artwork,
    onSelectStop,
    previousHold,
    nextHold,
    windowSlot,
}: StripPositionsPanelProps) {
    const [expanded, setExpanded] = useState(false);
    const [query, setQuery] = useState("");
    const [peekStop, setPeekStop] = useState<number>();

    const length = strip.length;
    const entries = useMemo(() => windowEntries(length, stop, rows), [length, stop, rows]);
    const inWindow = useMemo(() => new Map(entries.map((entry) => [entry.index, entry.rowOffset])), [entries]);
    const visibleStop = peekStop ?? stop;
    const peekEntries = useMemo(() => windowEntries(length, visibleStop, rows), [length, visibleStop, rows]);
    const wraps = visibleStop + Math.max(1, rows) > length;
    const peeking = peekStop !== undefined && peekStop !== stop;

    const trimmedQuery = query.trim().toLowerCase();
    const visibleIndexes = useMemo(
        () => strip.map((_, index) => index).filter((index) => trimmedQuery.length === 0 || (strip[index] ?? "").toLowerCase().includes(trimmedQuery)),
        [strip, trimmedQuery],
    );

    const inlineListRef = useRef<HTMLDivElement>(null);
    const modalListRef = useRef<HTMLDivElement>(null);
    const scrollToStop = (container: HTMLDivElement | null, index: number): void => {
        if (container === null) return;
        const row = container.querySelector<HTMLElement>(`[data-pokie-strip-row="${index}"]`);
        if (row === null) return;
        const top = row.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop;
        container.scrollTo({top: Math.max(0, top - container.clientHeight / 2 + row.clientHeight / 2), behavior: "smooth"});
    };

    useEffect(() => {
        scrollToStop(inlineListRef.current, stop);
    }, [stop]);
    useEffect(() => {
        if (expanded) scrollToStop(modalListRef.current, stop);
    }, [expanded, stop]);

    const clearPeek = (index: number): void => {
        setPeekStop((current) => current === index ? undefined : current);
    };

    const renderRow = (index: number) => {
        const symbol = strip[index] ?? "";
        const role = symbolRole(symbol, wilds, scatters);
        const windowRow = inWindow.get(index);
        const current = index === stop;
        const hasArtwork = artwork?.[symbol] !== undefined;
        return (
            <button
                key={index}
                type="button"
                className={`studio-strip-row${role === undefined ? "" : ` is-${role}`}${windowRow === undefined ? "" : " is-window"}${current ? " is-start" : ""}`}
                aria-pressed={current}
                aria-label={`Set stop to ${index}: ${symbol}`}
                data-pokie-strip-row={index}
                data-current={current ? "true" : "false"}
                data-window-row={windowRow === undefined ? undefined : windowRow}
                onClick={() => onSelectStop(index)}
                onMouseEnter={() => setPeekStop(index)}
                onFocus={() => setPeekStop(index)}
                onMouseLeave={() => clearPeek(index)}
                onBlur={() => clearPeek(index)}
            >
                <span className="studio-strip-row-index">{index}</span>
                <span className="studio-strip-row-tile">
                    <SymbolPresentation symbolId={symbol} artwork={artwork} size={28} label="none" />
                </span>
                <span className="studio-strip-row-label">{hasArtwork ? symbol : ""}</span>
                <span className="studio-strip-row-meta">
                    {role !== undefined && (
                        <Badge size="xs" variant="light" color={role === "wild" ? "grape" : "orange"} tt="none">
                            {role}
                        </Badge>
                    )}
                    {windowRow !== undefined && <span className="studio-strip-row-window">row {windowRow + 1}</span>}
                </span>
            </button>
        );
    };

    const peekCard = (
        <aside className="studio-strip-peek" data-pokie-strip-peek={visibleStop}>
            <Text className="studio-strip-peek-title">{peeking ? "Peek" : "Window"}</Text>
            <div className="studio-strip-peek-window">
                {peekEntries.map((entry) => {
                    const symbol = strip[entry.index] ?? "";
                    const role = symbolRole(symbol, wilds, scatters);
                    return (
                        <span
                            key={entry.index}
                            className={`studio-strip-peek-cell${role === undefined ? "" : ` is-${role}`}`}
                            title={`${symbol} · stop ${entry.index}`}
                        >
                            <SymbolPresentation symbolId={symbol} artwork={artwork} size={32} label="none" />
                        </span>
                    );
                })}
            </div>
            <div className="studio-strip-peek-foot">
                <Text size="xs" fw={700} tt="uppercase" className="studio-strip-peek-stop">Stop {visibleStop}</Text>
                <Text size="xs" c="dimmed">
                    {Math.max(1, rows)} row{Math.max(1, rows) === 1 ? "" : "s"}{wraps ? " · wraps" : ""}
                </Text>
            </div>
        </aside>
    );

    return (
        <div className="studio-strip-panel" data-pokie-strip-positions="true">
            <header className="studio-strip-head">
                <div className="studio-strip-head-text">
                    <Text className="studio-strip-eyebrow">Strip positions</Text>
                    <Text size="xs" c="dimmed">
                        Window at stop {stop} covers {entries.map((entry) => entry.index).join(", ")} · hover a stop to peek
                    </Text>
                </div>
                <Group gap="xs" wrap="nowrap">
                    <Badge variant="light" color="gray" tt="none" radius="sm">{length} stops</Badge>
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
            <div className="studio-strip-body">
                <div className="studio-strip-list" ref={inlineListRef} role="group" aria-label="Strip stop positions">
                    {strip.map((_, index) => renderRow(index))}
                </div>
                {peekCard}
            </div>

            <Modal
                opened={expanded}
                onClose={() => setExpanded(false)}
                title={(
                    <div className="studio-strip-head-text">
                        <Text className="studio-strip-eyebrow">Strip positions</Text>
                        <Text size="xs" c="dimmed">
                            {length} stops · window at stop {stop} covers {entries.map((entry) => entry.index).join(", ")}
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
                        <Group gap={4} ml="auto" wrap="nowrap">
                            <Button size="xs" variant="subtle" color="gray" onClick={() => onSelectStop(0)}>First</Button>
                            <Button size="xs" variant="subtle" color="gray" onClick={() => onSelectStop(length - 1)}>Last</Button>
                            <Button
                                size="xs"
                                variant="subtle"
                                color="gray"
                                leftSection={<IconCrosshair size={14} />}
                                onClick={() => scrollToStop(modalListRef.current, stop)}
                            >
                                Center
                            </Button>
                            <Button size="xs" variant="default" radius="md" onClick={() => setExpanded(false)}>Close</Button>
                        </Group>
                    </header>

                    <div className="studio-strip-modal-body">
                        <section className="studio-strip-pane studio-strip-pane--window">
                            <Text className="studio-strip-pane-title">Live window</Text>
                            <div className="studio-strip-window-frame">{windowSlot}</div>
                            <div className="studio-strip-window-controls">
                                <Button size="sm" variant="default" radius="md" aria-label="Previous stop" {...previousHold}>
                                    <IconChevronUp size={16} />
                                </Button>
                                <NumberInput
                                    size="sm"
                                    radius="md"
                                    aria-label="Stop position"
                                    min={0}
                                    max={length - 1}
                                    step={1}
                                    value={stop}
                                    onChange={(value) => {
                                        if (typeof value === "number" && Number.isFinite(value)) onSelectStop(value);
                                    }}
                                    w={92}
                                />
                                <Button size="sm" variant="default" radius="md" aria-label="Next stop" {...nextHold}>
                                    <IconChevronDown size={16} />
                                </Button>
                            </div>
                            <Text size="xs" c="dimmed" ta="center">Stop {stop} of {length}</Text>
                        </section>

                        <section className="studio-strip-pane studio-strip-pane--list">
                            <div className="studio-strip-pane-head">
                                <Text className="studio-strip-pane-title">All stops</Text>
                                <Text size="xs" c="dimmed">{visibleIndexes.length} of {length} shown</Text>
                            </div>
                            <div className="studio-strip-list studio-strip-list--full" ref={modalListRef} role="group" aria-label="Strip stop positions">
                                {visibleIndexes.map((index) => renderRow(index))}
                            </div>
                        </section>

                        <section className="studio-strip-pane studio-strip-pane--peek">
                            <Text className="studio-strip-pane-title">{peeking ? "Peek" : "Window preview"}</Text>
                            {peekCard}
                        </section>
                    </div>
                </div>
            </Modal>
        </div>
    );
}
