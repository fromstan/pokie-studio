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
    const [spin, setSpin] = useState<{key: number; direction: "up" | "down"}>({key: 0, direction: "up"});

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
    const moveTo = (rawTarget: number, forcedDirection?: "up" | "down"): void => {
        const target = ((Math.trunc(rawTarget) % strip.length) + strip.length) % strip.length;
        if (target === effectiveStop) return;
        const forward = target > effectiveStop || (effectiveStop === strip.length - 1 && target === 0);
        setSpin((current) => ({key: current.key + 1, direction: forcedDirection ?? (forward ? "up" : "down")}));
        setStop(target);
    };

    const roleFor = (symbolId: string): "wild" | "scatter" | undefined =>
        wilds.includes(symbolId) ? "wild" : scatters.includes(symbolId) ? "scatter" : undefined;
    const pickRandomStop = (): void => {
        if (strip.length <= 1) return;
        let target = effectiveStop;
        while (target === effectiveStop) target = Math.floor(Math.random() * strip.length);
        moveTo(target, "up");
    };

    return (
        <div className="studio-stop-preview">
            <div className="studio-stop-preview-top">
                <div className="studio-stop-window-panel">
                    <div className="studio-stop-window-frame" aria-label={`Visible window at stop ${effectiveStop}`}>
                        <div
                            className="studio-reel-roll"
                            key={spin.key}
                            data-spin={spin.key === 0 ? "none" : spin.direction}
                        >
                        {visibleSymbols.map((symbolId, index) => {
                            const role = roleFor(symbolId);
                            return (
                                <div
                                    key={`${index}-${symbolId}`}
                                    className={`studio-stop-window-cell${role === undefined ? "" : ` is-${role}`}`}
                                    title={role === undefined ? symbolId : `${symbolId} · ${role}`}
                                >
                                    <span className="studio-stop-window-symbol">
                                        <SymbolPresentation symbolId={symbolId} artwork={artwork} size={54} label="none" fill />
                                    </span>
                                </div>
                            );
                        })}
                        </div>
                    </div>
                    <div className="studio-stop-window-caption">
                        <Badge variant="light">Stop {effectiveStop}</Badge>
                        <Text size="xs" c="dimmed" className="studio-stop-window-meta">
                            {visibleCount} visible row{visibleCount === 1 ? "" : "s"}
                        </Text>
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
                            onClick={() => moveTo(effectiveStop - 1)}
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
                            onChange={(value) => {
                                if (typeof value === "number" && Number.isFinite(value)) moveTo(value);
                            }}
                            w={124}
                        />
                        <Button
                            size="xs"
                            variant="default"
                            aria-label="Next stop"
                            onClick={() => moveTo(effectiveStop + 1)}
                        >
                            Next stop ›
                        </Button>
                        <Button
                            size="xs"
                            variant="default"
                            aria-label="Random stop"
                            onClick={pickRandomStop}
                        >
                            Random stop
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
                        <Button size="xs" variant="subtle" onClick={() => moveTo(0)}>
                            Back to stop 0
                        </Button>
                    </Group>
                    <Text size="xs" c="dimmed">
                        Rows wrap around the strip. Click the track to jump to a stop.
                    </Text>
                </div>
            </div>

            <div className="studio-stop-track-section">
                <Group justify="space-between" align="baseline" gap="xs" wrap="wrap" mb="xs">
                    <Text fw={600} size="sm">Strip positions</Text>
                    <Text size="xs" c="dimmed">
                        {strip.length} stop{strip.length === 1 ? "" : "s"} · highlighted = visible at {effectiveStop}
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
                                onClick={() => moveTo(index)}
                            >
                                <span className="studio-stop-track-index">{index}</span>
                                <span className="studio-stop-track-symbol">
                                    <SymbolPresentation symbolId={symbolId} artwork={artwork} size={18} label="none" />
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
