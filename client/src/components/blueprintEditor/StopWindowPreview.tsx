import {Badge, Button, Group, NumberInput, Text} from "@mantine/core";
import {useEffect, useState} from "react";
import {EmptyState} from "../common/EmptyState";
import {SymbolPresentation, type SymbolArtwork} from "../common/SymbolPresentation";

export function StopWindowPreview({
    strip,
    defaultRows,
    wilds = [],
    scatters = [],
    artwork,
}: {
    strip: readonly string[];
    defaultRows: number;
    wilds?: readonly string[];
    scatters?: readonly string[];
    artwork?: SymbolArtwork;
}) {
    const [stop, setStop] = useState<number | string>(0);
    const [rows, setRows] = useState<number>(defaultRows);

    useEffect(() => {
        setRows(Math.max(1, Math.floor(defaultRows)));
    }, [defaultRows]);

    if (strip.length === 0) {
        return <EmptyState message="Add at least one stop to preview this reel window." />;
    }

    const rawStop = typeof stop === "number" && Number.isFinite(stop) ? Math.trunc(stop) : 0;
    const effectiveStop = ((rawStop % strip.length) + strip.length) % strip.length;
    const visibleCount = Math.max(1, Math.floor(rows));
    const visibleIndices = Array.from({length: visibleCount}, (_, index) => (effectiveStop + index) % strip.length);
    const visibleSet = new Set(visibleIndices);
    const visibleSymbols = visibleIndices.map((index) => strip[index] as string);
    const wraps = effectiveStop + visibleCount > strip.length;

    const roleFor = (symbolId: string): "wild" | "scatter" | undefined =>
        wilds.includes(symbolId) ? "wild" : scatters.includes(symbolId) ? "scatter" : undefined;

    return (
        <div className="studio-stop-preview">
            <div className="studio-stop-preview-top">
                <div className="studio-stop-window-panel">
                    <div className="studio-stop-window-frame" aria-label={`Visible window at stop ${effectiveStop}`}>
                        {visibleSymbols.map((symbolId, index) => {
                            const role = roleFor(symbolId);
                            return (
                                <div
                                    key={`${index}-${symbolId}`}
                                    className={`studio-stop-window-cell${role === undefined ? "" : ` is-${role}`}`}
                                >
                                    <span className="studio-stop-window-row">Row {index + 1}</span>
                                    <span className="studio-stop-window-symbol">
                                        <SymbolPresentation symbolId={symbolId} artwork={artwork} size={26} />
                                    </span>
                                    {role !== undefined && (
                                        <Badge size="xs" variant="light" color={role === "wild" ? "grape" : "orange"}>
                                            {role === "wild" ? "Wild" : "Scatter"}
                                        </Badge>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                    <div className="studio-stop-window-caption">
                        <Group justify="center" gap="xs" wrap="nowrap">
                            <Badge variant="light">Stop {effectiveStop}</Badge>
                            <Text size="xs" c="dimmed" className="studio-stop-window-meta">
                                {visibleCount} visible row{visibleCount === 1 ? "" : "s"}
                            </Text>
                        </Group>
                        <Text size="xs" c="dimmed" className="studio-stop-window-wrap">
                            {wraps ? "Wraps to stop 0" : "\u00a0"}
                        </Text>
                    </div>
                </div>

                <div className="studio-stop-controls">
                    <Text fw={600} size="sm">Window controls</Text>
                    <Group gap="xs" align="flex-end" wrap="wrap">
                        <Button
                            size="xs"
                            variant="default"
                            aria-label="Previous stop"
                            onClick={() => setStop((effectiveStop - 1 + strip.length) % strip.length)}
                        >
                            ‹ Previous stop
                        </Button>
                        <NumberInput
                            size="xs"
                            label="Stop position"
                            min={0}
                            max={strip.length - 1}
                            step={1}
                            value={effectiveStop}
                            onChange={(value) => setStop(typeof value === "number" && Number.isFinite(value) ? value : 0)}
                            w={124}
                        />
                        <Button
                            size="xs"
                            variant="default"
                            aria-label="Next stop"
                            onClick={() => setStop((effectiveStop + 1) % strip.length)}
                        >
                            Next stop ›
                        </Button>
                    </Group>
                    <Group gap="xs" align="flex-end" wrap="wrap">
                        <NumberInput
                            size="xs"
                            label="Visible rows"
                            min={1}
                            step={1}
                            value={rows}
                            onChange={(value) => setRows(typeof value === "number" && Number.isFinite(value) && value >= 1 ? Math.floor(value) : defaultRows)}
                            w={124}
                        />
                        <Button size="xs" variant="subtle" onClick={() => setStop(0)}>
                            Back to stop 0
                        </Button>
                    </Group>
                    <Text size="xs" c="dimmed">
                        Move the stop to see what this reel window shows. Rows wrap around the strip; clicks on the
                        track jump straight to that stop.
                    </Text>
                </div>
            </div>

            <div className="studio-stop-track-section">
                <Group justify="space-between" align="baseline" gap="xs" wrap="wrap" mb="xs">
                    <Text fw={600} size="sm">Strip positions</Text>
                    <Text size="xs" c="dimmed">
                        {strip.length} stop{strip.length === 1 ? "" : "s"} · highlighted cells are visible at stop {effectiveStop}
                    </Text>
                </Group>
                <div className="studio-stop-track" role="group" aria-label="Strip stop positions">
                    {strip.map((symbolId, index) => {
                        const role = roleFor(symbolId);
                        const inWindow = visibleSet.has(index);
                        return (
                            <button
                                key={index}
                                type="button"
                                className={`studio-stop-track-cell${inWindow ? " is-visible" : ""}${index === effectiveStop ? " is-start" : ""}${role === undefined ? "" : ` is-${role}`}`}
                                aria-label={`Set stop to ${index}: ${symbolId}`}
                                aria-pressed={index === effectiveStop}
                                onClick={() => setStop(index)}
                            >
                                <span className="studio-stop-track-index">{index}</span>
                                <span className="studio-stop-track-symbol">{symbolId}</span>
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
