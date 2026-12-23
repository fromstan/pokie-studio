import {Badge, Button, Group, Modal, NumberInput, Text, TextInput} from "@mantine/core";
import {IconArrowsMaximize, IconChevronDown, IconChevronUp, IconSearch} from "@tabler/icons-react";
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
 * covers and a hover peek of any stop's window. The full-screen view adds filtering and a live
 * spinabble window, so a 90+ stop strip stays browsable without a tiny horizontal scroller.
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
        const target = Math.max(0, top - container.clientHeight / 2 + row.clientHeight / 2);
        container.scrollTo({top: target, behavior: "smooth"});
    };

    useEffect(() => {
        scrollToStop(inlineListRef.current, stop);
    }, [stop]);
    useEffect(() => {
        if (expanded) scrollToStop(modalListRef.current, stop);
    }, [expanded, stop]);

    const renderRow = (index: number) => {
        const symbol = strip[index] ?? "";
        const role = symbolRole(symbol, wilds, scatters);
        const windowRow = inWindow.get(index);
        const current = index === stop;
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
                onMouseLeave={() => setPeekStop((currentPeek) => currentPeek === index ? undefined : currentPeek)}
                onBlur={() => setPeekStop((currentPeek) => currentPeek === index ? undefined : currentPeek)}
            >
                <span className="studio-strip-row-index">{index}</span>
                <span className="studio-strip-row-tile">
                    <SymbolPresentation symbolId={symbol} artwork={artwork} size={30} label="none" />
                </span>
                <span className="studio-strip-row-symbol">{symbol}</span>
                {role !== undefined && <Badge size="xs" variant="light" color={role === "wild" ? "grape" : "orange"}>{role}</Badge>}
                {windowRow !== undefined && <span className="studio-strip-row-window">row {windowRow + 1}</span>}
            </button>
        );
    };

    const peekCard = (
        <div className="studio-strip-peek" data-pokie-strip-peek={visibleStop}>
            <Text size="xs" fw={700} tt="uppercase" c="dimmed">
                {peekStop === undefined ? "Window at start" : "Peek"}
            </Text>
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
                            <SymbolPresentation symbolId={symbol} artwork={artwork} size={34} label="none" />
                        </span>
                    );
                })}
            </div>
            <Text size="xs" fw={700}>Stop {visibleStop}</Text>
            <Text size="xs" c="dimmed">
                {Math.max(1, rows)} row{Math.max(1, rows) === 1 ? "" : "s"}{wraps ? " · wraps to 0" : ""}
            </Text>
        </div>
    );

    const windowPreview = (
        <div className="studio-strip-modal-window">
            <div className="studio-strip-modal-actions">
                <Button size="xs" variant="default" aria-label="Previous stop" {...previousHold}>
                    <IconChevronUp size={14} />
                </Button>
                <NumberInput
                    size="xs"
                    aria-label="Stop position"
                    min={0}
                    max={length - 1}
                    step={1}
                    value={stop}
                    onChange={(value) => {
                        if (typeof value === "number" && Number.isFinite(value)) onSelectStop(value);
                    }}
                    w={96}
                />
                <Button size="xs" variant="default" aria-label="Next stop" {...nextHold}>
                    <IconChevronDown size={14} />
                </Button>
                <Button size="xs" variant="subtle" onClick={() => scrollToStop(modalListRef.current, stop)}>
                    Center
                </Button>
            </div>
            <div className="studio-strip-modal-frame" aria-label={`Stop ${stop} window`}>
                {windowSlot}
            </div>
            <Text size="xs" c="dimmed" ta="center">
                Stop {stop} of {length} · window covers {entries.map((entry) => entry.index).join(", ")}
            </Text>
        </div>
    );

    return (
        <div className="studio-strip-panel" data-pokie-strip-positions="true">
            <div className="studio-strip-panel-head">
                <Group gap="xs" align="baseline" wrap="wrap">
                    <Text fw={600} size="sm">Strip positions</Text>
                    <Badge variant="light" tt="none" size="sm">{length} stops</Badge>
                    <Text size="xs" c="dimmed">
                        Visible at stop {stop}: {entries.map((entry) => entry.index).join(", ")} · hover a stop to peek
                    </Text>
                </Group>
                <Button
                    size="compact-sm"
                    variant="default"
                    leftSection={<IconArrowsMaximize size={14} />}
                    onClick={() => setExpanded(true)}
                    data-pokie-strip-expand="true"
                >
                    Open full screen
                </Button>
            </div>
            <div className="studio-strip-panel-body">
                <div className="studio-strip-list" ref={inlineListRef} role="group" aria-label="Strip stop positions">
                    {strip.map((_, index) => renderRow(index))}
                </div>
                {peekCard}
            </div>

            <Modal
                opened={expanded}
                onClose={() => setExpanded(false)}
                title={`Strip positions · ${length} stops`}
                fullScreen
                data-pokie-strip-modal="true"
            >
                <div className="studio-strip-modal">
                    <div className="studio-strip-modal-toolbar">
                        <TextInput
                            size="xs"
                            aria-label="Filter strip symbols"
                            placeholder="Filter by symbol…"
                            leftSection={<IconSearch size={14} />}
                            value={query}
                            onChange={(event) => setQuery(event.currentTarget.value)}
                            w={220}
                        />
                        <Text size="xs" c="dimmed">
                            {visibleIndexes.length} of {length} stop{length === 1 ? "" : "s"} shown
                        </Text>
                        <Group gap="xs" ml="auto">
                            <Button size="xs" variant="default" onClick={() => onSelectStop(0)}>First</Button>
                            <Button size="xs" variant="default" onClick={() => onSelectStop(length - 1)}>Last</Button>
                            <Button size="xs" variant="subtle" onClick={() => setExpanded(false)}>Close</Button>
                        </Group>
                    </div>
                    <div className="studio-strip-modal-body">
                        {windowPreview}
                        <div className="studio-strip-list studio-strip-list--full" ref={modalListRef} role="group" aria-label="Strip stop positions">
                            {visibleIndexes.map((index) => renderRow(index))}
                        </div>
                        {peekCard}
                    </div>
                </div>
            </Modal>
        </div>
    );
}
