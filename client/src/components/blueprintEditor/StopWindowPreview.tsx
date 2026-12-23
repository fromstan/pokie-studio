import {Badge, Button, Group, NumberInput, Text} from "@mantine/core";
import {IconChevronDown, IconChevronUp} from "@tabler/icons-react";
import {useEffect, useMemo, useRef, useState} from "react";
import {useHoldRepeat} from "../../hooks/useHoldRepeat";
import {EmptyState} from "../common/EmptyState";
import {type SymbolArtwork} from "../common/SymbolPresentation";
import {ReelSpinner} from "./ReelSpinner";
import {StripsExplorer, type StripPeek} from "./StripsExplorer";

function normalizeStop(value: number, length: number): number {
    if (length <= 0) return 0;
    const raw = Math.trunc(value);
    return ((raw % length) + length) % length;
}

export function StopWindowPreview({
    strip,
    defaultRows,
    wilds = [],
    scatters = [],
    artwork,
    strips,
    selectedReel = 0,
    onSelectReel,
}: {
    /** The selected reel's strip. */
    strip: readonly string[];
    defaultRows: number;
    wilds?: readonly string[];
    scatters?: readonly string[];
    artwork?: SymbolArtwork;
    /** Every reel's strip, for the explorer; when omitted the explorer shows the selected strip. */
    strips?: readonly (readonly string[])[];
    selectedReel?: number;
    onSelectReel?: (reel: number) => void;
}) {
    const allStrips = useMemo(() => strips ?? [strip], [strips, strip]);
    const reel = strips === undefined ? 0 : Math.max(0, Math.min(allStrips.length - 1, selectedReel));
    const activeStrip = allStrips[reel] ?? strip;
    const length = activeStrip.length;

    const [rows, setRows] = useState<number>(defaultRows);
    useEffect(() => {
        setRows(Math.max(1, Math.floor(defaultRows)));
    }, [defaultRows]);
    const visibleCount = Math.max(1, Math.floor(rows));

    // Each reel keeps its own window start, so switching between reels never loses the inspected stop.
    const [stopsByReel, setStopsByReel] = useState<Record<number, number>>({});
    const [peek, setPeek] = useState<StripPeek>();
    const effectiveStop = normalizeStop(stopsByReel[reel] ?? 0, length);
    const stopsRef = useRef(stopsByReel);
    stopsRef.current = stopsByReel;
    const moveReelTo = (targetReel: number, rawStop: number): void => {
        const targetLength = allStrips[targetReel]?.length ?? 0;
        if (targetLength <= 0) return;
        const next = normalizeStop(rawStop, targetLength);
        setStopsByReel((current) => ({...current, [targetReel]: next}));
    };
    const moveTo = (rawTarget: number): void => moveReelTo(reel, rawTarget);

    const stepRef = useRef(effectiveStop);
    useEffect(() => {
        stepRef.current = effectiveStop;
    }, [effectiveStop]);
    const previousStopHold = useHoldRepeat<HTMLButtonElement>({
        onPress: () => moveReelTo(reel, stepRef.current - 1),
        delayMs: 320,
        intervalMs: 110,
    });
    const nextStopHold = useHoldRepeat<HTMLButtonElement>({
        onPress: () => moveReelTo(reel, stepRef.current + 1),
        delayMs: 320,
        intervalMs: 110,
    });

    const wildSet = useMemo(() => new Set(wilds), [wilds]);
    const scatterSet = useMemo(() => new Set(scatters), [scatters]);

    if (length === 0) {
        return <EmptyState message="Add at least one stop to preview this reel window." />;
    }

    const wraps = effectiveStop + visibleCount > length;
    const peekActive = peek !== undefined;
    const displayReel = peek?.reel ?? reel;
    const displayStrip = allStrips[displayReel] ?? activeStrip;
    const displayStop = peek === undefined ? effectiveStop : normalizeStop(peek.stop, displayStrip.length);
    const displayRows = Math.min(visibleCount, Math.max(1, displayStrip.length));

    const pickRandomStop = (): void => {
        if (length <= 1) return;
        let target = effectiveStop;
        while (target === effectiveStop) target = Math.floor(Math.random() * length);
        moveTo(target);
    };

    const liveWindow = (
        <>
            <Button
                size="xs"
                variant="default"
                radius="md"
                aria-label="Previous stop"
                className="studio-stop-window-arrow"
                {...previousStopHold}
            >
                <IconChevronUp size={16} />
            </Button>
            <div
                className="studio-stop-window-frame"
                aria-label={`Visible window at stop ${effectiveStop}`}
                data-pokie-stop-window-peek={peek === undefined ? undefined : `${peek.reel}:${peek.stop}`}
            >
                <ReelSpinner
                    strip={displayStrip}
                    stop={displayStop}
                    rows={displayRows}
                    reel={0}
                    artwork={artwork}
                    wildSet={wildSet}
                    scatterSet={scatterSet}
                    onSetStop={(_reel, nextStop) => moveReelTo(displayReel, nextStop)}
                    variant="stop-window"
                />
            </div>
            <Button
                size="xs"
                variant="default"
                radius="md"
                aria-label="Next stop"
                className="studio-stop-window-arrow"
                {...nextStopHold}
            >
                <IconChevronDown size={16} />
            </Button>
            <div className="studio-stop-window-caption">
                <Badge variant="light" radius="sm">
                    {peekActive ? `Peek · Reel ${displayReel + 1} · Stop ${displayStop}` : `Stop ${effectiveStop}`}
                </Badge>
                <Text size="xs" c="dimmed" className="studio-stop-window-meta">
                    {displayRows} visible row{displayRows === 1 ? "" : "s"}
                </Text>
                <Text size="xs" c="dimmed" className="studio-stop-window-wrap">
                    {wraps && !peekActive ? "Wraps to stop 0" : "\u00a0"}
                </Text>
            </div>
        </>
    );

    return (
        <div className="studio-stop-preview">
            <div className="studio-stop-stage">
                <div className="studio-stop-window-panel">{liveWindow}</div>
                <div className="studio-stop-controls">
                    <div className="studio-stop-controls-grid">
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
                        <Group gap="xs" align="flex-end" wrap="nowrap">
                            <Button size="xs" variant="default" radius="md" aria-label="Random stop" onClick={pickRandomStop}>
                                Random stop
                            </Button>
                            <Button size="xs" variant="subtle" color="gray" onClick={() => moveTo(0)}>
                                Back to stop 0
                            </Button>
                        </Group>
                    </div>
                    <Text size="xs" c="dimmed">
                        Drag the reel or hold the arrows above and below it. Pick any stop in the strip explorer to jump there;
                        hovering a stop peeks at its window.
                    </Text>
                </div>
            </div>

            <StripsExplorer
                strips={allStrips}
                stops={stopsByReel}
                selectedReel={reel}
                rows={visibleCount}
                wilds={wilds}
                scatters={scatters}
                artwork={artwork}
                onSelectStop={(targetReel, targetStop) => {
                    if (targetReel !== reel) onSelectReel?.(targetReel);
                    moveReelTo(targetReel, targetStop);
                }}
                onPeek={setPeek}
                windowSlot={(
                    <div className="studio-stop-window-panel studio-stop-window-panel--modal">
                        {liveWindow}
                    </div>
                )}
            />
        </div>
    );
}
