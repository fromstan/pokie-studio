import {useEffect} from "react";

/**
 * Native <details> disclosures get the same in-place contract as the shared React disclosures:
 * opening or closing one keeps its <summary> at the same viewport position. Chrome's scroll
 * anchoring can otherwise follow later content (such as the save panel) and scroll a freshly
 * opened technical panel away from its own Hide control. The summary is sticky while open, so this
 * only has to stop the page from moving under the author's pointer.
 */
export function useNativeDisclosureAnchor(): void {
    useEffect(() => {
        let pending: {summary: HTMLElement; top: number} | undefined;
        const record = (event: MouseEvent): void => {
            if (!(event.target instanceof Element)) return;
            const summary = event.target.closest("summary");
            if (summary === null || !(summary.parentElement instanceof HTMLDetailsElement)) return;
            pending = {summary, top: summary.getBoundingClientRect().top};
        };
        const settle = (event: Event): void => {
            if (!(event.target instanceof HTMLDetailsElement) || pending === undefined) return;
            const {summary, top} = pending;
            pending = undefined;
            if (!summary.isConnected) return;
            const adjust = (): void => {
                const delta = summary.getBoundingClientRect().top - top;
                if (Math.abs(delta) >= 1) {
                    window.scrollBy({top: delta, left: 0, behavior: "instant"});
                }
            };
            adjust();
            window.requestAnimationFrame(() => {
                adjust();
                window.requestAnimationFrame(adjust);
            });
        };
        document.addEventListener("click", record, true);
        document.addEventListener("toggle", settle, true);
        return () => {
            document.removeEventListener("click", record, true);
            document.removeEventListener("toggle", settle, true);
        };
    }, []);
}
