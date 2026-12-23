import {Badge, Button, Group, NumberInput, Text} from "@mantine/core";
import {useEffect, useMemo, useRef, useState} from "react";
import {useHoldRepeat} from "../../hooks/useHoldRepeat";
import {EmptyState} from "../common/EmptyState";
import {SymbolPresentation, type SymbolArtwork} from "../common/SymbolPresentation";
import {ReelSpinner} from "./ReelSpinner";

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
    const [stop, setStop] = useState<number>(0);
    const [rows, setRows] = useState<number>(defaultRows);

    useEffect(() => {
        setRows(Math.max(1, Math.floor(defaultRows)));
    }, [defaultRows]);

    const length = strip.length;
    const visibleCount = Math.max(1, Math.floor(rows));
    const effectiveStop = length === 0 ? 0 : ((Math.trunc(stop) % length) + length) % length;
    // The hold-repeat ticks advance from this ref, so a tick never relies on a stale render's stop.
    const stopRef = useRef(effectiveStop);
    useEffect(() => {
        stopRef.current = effectiveStop;
    }, [effectiveStop]);

    const moveTo = (rawTarget: number): void => {
        if (length === 0) return;
        const target = ((Math.trunc(rawTarget) % length) + length) % length;
        stopRef.current = target;
        setStop(target);
    };
    const previousStopHold = useHoldRepeat<HTMLButtonElement>({
        onPress: () => moveTo(stopRef.current - 1),
        delayMs: 320,
        intervalMs: 110,
    });
    const nextStopHold = useHoldRepeat<HTMLButtonElement>({
        onPress: () => moveTo(stopRef.current + 1),
        delayMs: 320,
        intervalMs: 110,
    });

    const wildSet = useMemo(() => new Set(wilds), [wilds]);
    const scatterSet = useMemo(() => new Set(scatters), [scatters]);

    if (length === 0) {
        return <EmptyState message="Add at least one stop to preview this reel window." />;
    }

    const visibleIndices = Array.from({length: visibleCount}, (_, index) => (effectiveStop + index) % length);
    const visibleSet = new Set(visibleIndices);
    const wraps = effectiveStop + visibleCount > length;

    const roleFor = (symbolId: string): "wild" | "scatter" | undefined =>
        wilds.includes(symbolId) ? "wild" : scatters.includes(symbolId) ? "scatter" : undefined;
    const pickRandomStop = (): void => {
        if (length <= 1) return;
        let target = effectiveStop;
        while (target === effectiveStop) target = Math.floor(Math.random() * length);
        moveTo(target);
    };

    return (
        <div className="studio-stop-preview">
            <div className="studio-stop-preview-top">
                <div className="studio-stop-window-panel">
                    <div className="studio-stop-window-frame" aria-label={`Visible window at stop ${effectiveStop}`}>
                        <ReelSpinner
                            strip={strip}
                            stop={effectiveStop}
                            rows={visibleCount}
                            reel={0}
                            artwork={artwork}
                            wildSet={wildSet}
                            scatterSet={scatterSet}
                            onSetStop={(_reel, nextStop) => moveTo(nextStop)}
                            variant="stop-window"
                        />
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
                            {...previousStopHold}
                        >
                            ‹ Previous stop
                        </Button>
                        <NumberInput
                            size="xs"
                            label="Stop position"
                            min={0}
                            max={length - 1}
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
                            {...nextStopHold}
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
                        Rows wrap around the strip. Drag the reel to spin it, or click the track to jump to a stop.
                    </Text>
                </div>
            </div>

            <div className="studio-stop-track-section">
                <Group justify="space-between" align="baseline" gap="xs" wrap="wrap" mb="xs">
                    <Text fw={600} size="sm">Strip positions</Text>
                    <Text size="xs" c="dimmed">
                        {length} stop{length === 1 ? "" : "s"} · highlighted = visible at {effectiveStop}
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
