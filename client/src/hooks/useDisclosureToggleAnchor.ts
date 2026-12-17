import {useCallback, useLayoutEffect, useRef, type RefObject} from "react";

/**
 * Keeps a disclosure's own Show/Hide control where the author pressed it when its panel grows or
 * shrinks. Chrome's scroll anchoring otherwise picks a later element (such as the save panel below a
 * long "Math & model" section) and scrolls the page away from the control, so a freshly opened
 * "Show tools" panel can feel like a one-way jump. Restoring the toggle's previous viewport position
 * after React commits the new layout leaves the button under the author's pointer and its Hide label
 * exactly where they expect it.
 */
export function useDisclosureToggleAnchor(controlRef: RefObject<HTMLElement | null>): () => void {
    const previousTopRef = useRef<number | undefined>(undefined);
    const adjustNextCommitRef = useRef(false);

    useLayoutEffect(() => {
        if (!adjustNextCommitRef.current) return undefined;
        adjustNextCommitRef.current = false;
        const previousTop = previousTopRef.current;
        if (previousTop === undefined) return undefined;
        const adjust = (): void => {
            const control = controlRef.current;
            if (control === null) return;
            const delta = control.getBoundingClientRect().top - previousTop;
            if (Math.abs(delta) >= 1) {
                window.scrollBy({top: delta, left: 0, behavior: "instant"});
            }
        };
        adjust();
        // Chrome applies its own scroll-anchor adjustment after React's layout effect. Re-check on the
        // next frames and undo that late movement too, so the control stays under the pointer.
        let secondFrame: number | undefined;
        const firstFrame = window.requestAnimationFrame(() => {
            adjust();
            secondFrame = window.requestAnimationFrame(adjust);
        });
        return () => {
            window.cancelAnimationFrame(firstFrame);
            if (secondFrame !== undefined) window.cancelAnimationFrame(secondFrame);
        };
    });

    return useCallback(() => {
        const top = controlRef.current?.getBoundingClientRect().top;
        if (top === undefined) return;
        previousTopRef.current = top;
        adjustNextCommitRef.current = true;
    }, [controlRef]);
}
