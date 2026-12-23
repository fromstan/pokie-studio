import {useEffect, useRef, useState} from "react";
import {SymbolPresentation} from "../common/SymbolPresentation";

export const modReelIndex = (value: number, length: number): number => ((value % length) + length) % length;

export type ReelSpinnerProps = {
    strip: readonly string[];
    stop: number;
    rows: number;
    reel: number;
    winRows?: ReadonlySet<number>;
    artwork?: Record<string, string>;
    wildSet: ReadonlySet<string>;
    scatterSet: ReadonlySet<string>;
    onSetStop: (reel: number, stop: number) => void;
    onMotionChange?: (reel: number, moving: boolean) => void;
    /** Which screen owns the reel: only the attribute names for tests/drag hooks differ. */
    variant?: "combination" | "stop-window" | "strip-explorer";
};

const EMPTY_ROWS: ReadonlySet<number> = new Set<number>();

/**
 * A continuously moving reel strip with pointer drag, release momentum and eased external stop
 * changes. The Combination explorer and the stop window preview share this one reel so both spin
 * the same way.
 */
export function ReelSpinner({
    strip,
    stop,
    rows,
    reel,
    winRows = EMPTY_ROWS,
    artwork,
    wildSet,
    scatterSet,
    onSetStop,
    onMotionChange = () => undefined,
    variant = "combination",
}: ReelSpinnerProps) {
    const host = useRef<HTMLDivElement>(null);
    const [cellHeight, setCellHeight] = useState(56);
    const [position, setPositionState] = useState(stop);
    const positionRef = useRef(position);
    const drag = useRef<{
        pointerId: number;
        lastY: number;
        lastTime: number;
        velocity: number;
    } | undefined>(undefined);
    const animation = useRef<number | undefined>(undefined);
    const [moving, setMoving] = useState(false);

    const setPosition = (value: number): void => {
        positionRef.current = value;
        setPositionState(value);
    };
    const stopAnimation = (): void => {
        if (animation.current !== undefined) cancelAnimationFrame(animation.current);
        animation.current = undefined;
    };
    const targetForStop = (nextStop: number): number => {
        const length = strip.length;
        if (length <= 1) return positionRef.current;
        const anchor = Math.round(positionRef.current);
        const currentMod = modReelIndex(anchor, length);
        let delta = nextStop - currentMod;
        if (delta > length / 2) delta -= length;
        else if (delta < -length / 2) delta += length;
        return anchor + delta;
    };
    const animateTo = (target: number, commit: boolean): void => {
        stopAnimation();
        const start = positionRef.current;
        const distance = target - start;
        if (Math.abs(distance) < 0.0001) {
            setMoving(false);
            onMotionChange(reel, false);
            if (commit) onSetStop(reel, modReelIndex(Math.round(target), strip.length));
            return;
        }
        onMotionChange(reel, true);
        setMoving(true);
        const duration = Math.min(520, Math.max(180, Math.abs(distance) * 70));
        const startedAt = performance.now();
        const tick = (now: number): void => {
            const progress = Math.min(1, (now - startedAt) / duration);
            const eased = 1 - Math.pow(1 - progress, 4);
            setPosition(start + distance * eased);
            if (progress < 1) {
                animation.current = requestAnimationFrame(tick);
                return;
            }
            animation.current = undefined;
            setPosition(target);
            setMoving(false);
            onMotionChange(reel, false);
            if (commit) onSetStop(reel, modReelIndex(Math.round(target), strip.length));
        };
        animation.current = requestAnimationFrame(tick);
    };

    useEffect(() => {
        const element = host.current;
        if (element === null) return undefined;
        const resize = (): void => {
            const height = element.getBoundingClientRect().height / Math.max(1, rows);
            if (height > 0) setCellHeight(height);
        };
        resize();
        const observer = new ResizeObserver(resize);
        observer.observe(element);
        return () => observer.disconnect();
    }, [rows]);

    useEffect(() => {
        if (strip.length <= 1) return;
        const target = targetForStop(stop);
        if (Math.abs(target - positionRef.current) > 0.0001) animateTo(target, false);
        // The spinner intentionally animates only when the external stop changes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [stop, strip.length]);

    useEffect(() => () => stopAnimation(), []);

    const beginDrag = (event: React.PointerEvent<HTMLDivElement>): void => {
        if (strip.length <= 1) return;
        if (event.pointerType === "mouse" && event.button !== 0) return;
        stopAnimation();
        drag.current = {
            pointerId: event.pointerId,
            lastY: event.clientY,
            lastTime: performance.now(),
            velocity: 0,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
        setMoving(true);
        onMotionChange(reel, true);
    };
    const moveDrag = (event: React.PointerEvent<HTMLDivElement>): void => {
        const current = drag.current;
        if (current === undefined || current.pointerId !== event.pointerId) return;
        const now = performance.now();
        const previous = positionRef.current;
        const next = previous - (event.clientY - current.lastY) / cellHeight;
        const elapsed = Math.max(1, now - current.lastTime);
        const velocity = (next - previous) / elapsed;
        current.velocity = current.velocity * 0.75 + velocity * 0.25;
        current.lastY = event.clientY;
        current.lastTime = now;
        setPosition(next);
        event.preventDefault();
    };
    const endDrag = (event: React.PointerEvent<HTMLDivElement>, momentum: boolean): void => {
        const current = drag.current;
        if (current === undefined || current.pointerId !== event.pointerId) return;
        drag.current = undefined;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
        }
        const target = Math.round(positionRef.current + (momentum ? current.velocity * 180 : 0));
        animateTo(target, true);
    };

    const length = strip.length;
    const base = Math.floor(position);
    const progress = position - base;
    const offsets = Array.from({length: rows + 3}, (_, index) => index - 1);

    const stopWindow = variant === "stop-window";
    const explorerWindow = variant === "strip-explorer";
    const windowVariantClass = stopWindow ? " studio-stop-window-reel" : explorerWindow ? " studio-strip-window-reel" : "";
    const windowVariantAttrs = stopWindow
        ? {"data-pokie-stop-window-reel": reel, "data-pokie-stop-window-moving": moving ? "true" : undefined}
        : explorerWindow
            ? {"data-pokie-strip-window-reel": reel, "data-pokie-strip-window-moving": moving ? "true" : undefined}
            : {"data-pokie-combination-drag-reel": reel, "data-pokie-combination-moving": moving ? "true" : undefined};
    return (
        <div
            ref={host}
            className={`studio-combination-reel-window${windowVariantClass}`}
            style={{aspectRatio: `1 / ${rows}`}}
            {...windowVariantAttrs}
            onPointerDown={beginDrag}
            onPointerMove={moveDrag}
            onPointerUp={(event) => endDrag(event, true)}
            onPointerCancel={(event) => endDrag(event, false)}
            onLostPointerCapture={(event) => endDrag(event, false)}
        >
            <div className="studio-combination-reel-track" aria-hidden={length === 0 ? true : undefined}>
                {length === 0 ? null : offsets.map((offset) => {
                    const index = modReelIndex(base + offset, length);
                    const symbol = strip[index] ?? "";
                    const row = offset >= 0 && offset < rows ? offset : undefined;
                    const isWin = !moving && row !== undefined && winRows.has(row);
                    const role = wildSet.has(symbol) ? " is-wild" : scatterSet.has(symbol) ? " is-scatter" : "";
                    return (
                        <div
                            key={offset}
                            className={`studio-combination-cell${role}${isWin ? " is-win" : ""}`}
                            style={{position: "absolute", top: (offset - progress) * cellHeight, height: cellHeight}}
                            {...(row === undefined ? {} : stopWindow
                                ? {"data-pokie-stop-window-cell": `${reel}:${row}`, "data-symbol": symbol}
                                : explorerWindow
                                    ? {"data-pokie-strip-window-cell": `${reel}:${row}`, "data-symbol": symbol}
                                    : {"data-pokie-combination-cell": `${reel}:${row}`, "data-symbol": symbol})}
                            title={symbol === "" ? undefined : stopWindow || explorerWindow ? symbol : `${symbol} · reel ${reel + 1}${row === undefined ? "" : `, row ${row + 1}`}`}
                        >
                            <span className="studio-combination-cell-inner">
                                <SymbolPresentation symbolId={symbol} artwork={artwork} size={34} label="none" fill />
                            </span>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
