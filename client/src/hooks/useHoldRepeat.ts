import {useEffect, useRef} from "react";

export type HoldRepeatOptions = {
    /** Runs once as soon as the press starts (pointerdown, or a keyboard click). */
    onPress: () => void;
    /** Runs on every repeat tick while the button stays held. Defaults to onPress. */
    onRepeat?: () => void;
    /** How long the button must stay held before repeating starts. */
    delayMs?: number;
    /** Time between repeat ticks. */
    intervalMs?: number;
};

export type HoldRepeatHandlers<T extends HTMLElement> = {
    onPointerDown: (event: React.PointerEvent<T>) => void;
    onPointerUp: (event: React.PointerEvent<T>) => void;
    onPointerCancel: (event: React.PointerEvent<T>) => void;
    onLostPointerCapture: () => void;
    onClick: (event: React.MouseEvent<T>) => void;
};

/**
 * Gives a button press-and-hold behaviour: one step immediately, then repeats while it stays down.
 * A pointer press already ran on pointerdown, so its trailing click is swallowed; keyboard clicks
 * (detail === 0) still run the single press.
 */
export function useHoldRepeat<T extends HTMLElement>(options: HoldRepeatOptions): HoldRepeatHandlers<T> {
    const pressRef = useRef(options.onPress);
    const repeatRef = useRef(options.onRepeat ?? options.onPress);
    pressRef.current = options.onPress;
    repeatRef.current = options.onRepeat ?? options.onPress;
    const delayMs = options.delayMs ?? 320;
    const intervalMs = options.intervalMs ?? 90;

    const active = useRef<{
        timeout?: ReturnType<typeof setTimeout>;
        interval?: ReturnType<typeof setInterval>;
    }>({});
    const suppressClick = useRef(false);

    const stop = (): void => {
        if (active.current.timeout !== undefined) clearTimeout(active.current.timeout);
        if (active.current.interval !== undefined) clearInterval(active.current.interval);
        active.current = {};
    };
    useEffect(() => stop, []);

    const release = (event: React.PointerEvent<T>): void => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
        }
    };

    return {
        onPointerDown: (event) => {
            if (event.pointerType === "mouse" && event.button !== 0) return;
            stop();
            suppressClick.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            pressRef.current();
            active.current = {
                timeout: setTimeout(() => {
                    active.current.interval = setInterval(() => repeatRef.current(), intervalMs);
                }, delayMs),
            };
        },
        onPointerUp: (event) => {
            release(event);
            stop();
        },
        onPointerCancel: (event) => {
            release(event);
            stop();
        },
        onLostPointerCapture: () => stop(),
        onClick: (event) => {
            if (event.detail > 0 && suppressClick.current) {
                suppressClick.current = false;
                return;
            }
            suppressClick.current = false;
            pressRef.current();
        },
    };
}
