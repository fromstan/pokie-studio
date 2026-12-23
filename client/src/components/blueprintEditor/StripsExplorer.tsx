import {Badge, Button, Group, Modal, Text, TextInput} from "@mantine/core";
import {IconArrowsMaximize, IconCrosshair, IconSearch} from "@tabler/icons-react";
import {type ReactNode, type RefObject, useEffect, useMemo, useRef, useState} from "react";
import {SymbolPresentation, type SymbolArtwork} from "../common/SymbolPresentation";

export type StripPeek = {reel: number; stop: number};

type StripsExplorerProps = {
    strips: readonly (readonly string[])[];
    /** Current window start per reel (0-based), normalized here. */
    stops: Readonly<Record<number, number>>;
    selectedReel: number;
    rows: number;
    wilds: readonly string[];
    scatters: readonly string[];
    artwork?: SymbolArtwork;
    onSelectStop: (reel: number, stop: number) => void;
    onPeek?: (peek: StripPeek | undefined) => void;
    /** Live reel window shown beside the columns in the full-screen view. */
    windowSlot?: ReactNode;
};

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
 * All reels' strips side by side, each a scrollable vertical strip with its own visible-window
 * highlight. Picking a stop selects that reel at that stop; hovering one previews its window.
 * The full-screen view enlarges the columns and dims everything that does not match the filter.
 */
export function StripsExplorer({
    strips,
    stops,
    selectedReel,
    rows,
    wilds,
    scatters,
    artwork,
    onSelectStop,
    onPeek,
    windowSlot,
}: StripsExplorerProps) {
    const [expanded, setExpanded] = useState(false);
    const [query, setQuery] = useState("");
    const columnRefs = useRef<Record<number, HTMLDivElement | null>>({});
    const modalColumnRefs = useRef<Record<number, HTMLDivElement | null>>({});

    const visibleRows = Math.max(1, rows);
    const totalStops = strips.reduce((sum, strip) => sum + strip.length, 0);
    const selectedLength = strips[selectedReel]?.length ?? 0;
    const selectedStop = normalizeStop(stops[selectedReel], selectedLength);
    const trimmedQuery = query.trim().toLowerCase();
    const dimmedSymbols = useMemo(() => {
        if (trimmedQuery.length === 0) return null;
        const matching = new Set<string>();
        strips.forEach((strip) => strip.forEach((symbol) => {
            if (symbol.toLowerCase().includes(trimmedQuery)) matching.add(symbol);
        }));
        return matching;
    }, [strips, trimmedQuery]);

    const scrollColumnToStop = (container: HTMLDivElement | null | undefined, reel: number, stop: number): void => {
        if (container === null || container === undefined) return;
        const row = container.querySelector<HTMLElement>(`[data-pokie-strip-reel="${reel}"] [data-pokie-strip-row="${stop}"]`);
        if (row === null) return;
        const top = row.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop;
        container.scrollTo({top: Math.max(0, top - container.clientHeight / 2 + row.clientHeight / 2), behavior: "smooth"});
    };

    useEffect(() => {
        scrollColumnToStop(columnRefs.current[selectedReel], selectedReel, selectedStop);
    }, [selectedReel, selectedStop, strips]);

    useEffect(() => {
        if (expanded) scrollColumnToStop(modalColumnRefs.current[selectedReel], selectedReel, selectedStop);
    }, [expanded, selectedReel, selectedStop, strips]);

    const renderColumns = (large: boolean, refs: RefObject<Record<number, HTMLDivElement | null>>) => (
        <div className={`studio-strip-columns${large ? " studio-strip-columns--large" : ""}`}>
            {strips.map((strip, reel) => {
                const length = strip.length;
                const start = normalizeStop(stops[reel], length);
                const windowRows = new Map<number, number>();
                for (let offset = 0; offset < visibleRows; offset += 1) {
                    windowRows.set((start + offset) % length, offset);
                }
                const selected = reel === selectedReel;
                return (
                    <div
                        key={reel}
                        className={`studio-strip-column${selected ? " is-selected" : ""}`}
                        data-pokie-strip-reel={reel}
                        data-selected={selected ? "true" : "false"}
                    >
                        <div className="studio-strip-column-head">
                            <span className="studio-strip-column-name">Reel {reel + 1}</span>
                            <span className="studio-strip-column-count">{length}</span>
                        </div>
                        <div
                            className="studio-strip-column-scroll"
                            role="group"
                            aria-label={`Reel ${reel + 1} stops`}
                            ref={(element) => {
                                refs.current[reel] = element;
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
                                        aria-label={`Set stop to ${stop}: ${symbol} (reel ${reel + 1})`}
                                        data-pokie-strip-row={stop}
                                        data-current={current ? "true" : "false"}
                                        data-window-row={windowRow === undefined ? undefined : windowRow}
                                        data-dimmed={dimmed ? "true" : undefined}
                                        onClick={() => {
                                            onPeek?.(undefined);
                                            onSelectStop(reel, stop);
                                        }}
                                        onMouseEnter={() => onPeek?.({reel, stop})}
                                        onFocus={() => onPeek?.({reel, stop})}
                                        onMouseLeave={() => onPeek?.(undefined)}
                                        onBlur={() => onPeek?.(undefined)}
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
                    <Badge variant="light" color="gray" tt="none" radius="sm">Reel {selectedReel + 1}</Badge>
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
            {renderColumns(false, columnRefs)}

            <Modal
                opened={expanded}
                onClose={() => {
                    onPeek?.(undefined);
                    setExpanded(false);
                }}
                title={(
                    <div className="studio-strip-head-text">
                        <Text className="studio-strip-eyebrow">Strip explorer</Text>
                        <Text size="xs" c="dimmed">
                            {strips.length} reel{strips.length === 1 ? "" : "s"} · {totalStops} stop{totalStops === 1 ? "" : "s"} · reel {selectedReel + 1} at stop {selectedStop}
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
                                onClick={() => scrollColumnToStop(modalColumnRefs.current[selectedReel], selectedReel, selectedStop)}
                            >
                                Center
                            </Button>
                            <Button size="xs" variant="default" radius="md" onClick={() => setExpanded(false)}>Close</Button>
                        </Group>
                    </header>
                    <div className="studio-strip-modal-body">
                        <aside className="studio-strip-pane studio-strip-pane--window">
                            <Text className="studio-strip-pane-title">Live window · reel {selectedReel + 1}</Text>
                            {windowSlot}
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
