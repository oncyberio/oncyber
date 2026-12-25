import { useRef, type RefObject, type PointerEvent } from "react";

/** Only the grabber owns a drag. Scrolling messages, typing and tapping the
 * backdrop remain native dialog interactions. Closed sheets keep no offset. */
export function useSheetDrag(
    dialog: RefObject<HTMLDialogElement>,
    close: () => void
) {
    const drag = useRef<{ id: number; y: number; start: number }>();
    // Finish the downward motion from the current drag position. Keep native
    // dialog focus containment until the sheet is actually off the screen.
    function dismiss() {
        const sheet = dialog.current;
        if (
            !sheet?.animate ||
            !sheet.querySelector<HTMLElement>(".grip")?.offsetHeight ||
            window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ) {
            close();
            return;
        }
        if (sheet.dataset.dismissing) return;
        sheet.dataset.dismissing = "true";
        const motion = sheet.animate(
            [
                { translate: getComputedStyle(sheet).translate },
                { translate: "0 100%" },
            ],
            { duration: 180, easing: "ease-in", fill: "forwards" }
        );
        motion.onfinish = () => {
            if (dialog.current === sheet && sheet.open) close();
        };
    }
    function finish(e: PointerEvent, release = false) {
        const origin = drag.current;
        const sheet = dialog.current;
        if (!sheet || origin?.id !== e.pointerId) return;
        drag.current = undefined;
        const dy = e.clientY - origin.y;
        const flick = dy > 38 && dy > (e.timeStamp - origin.start) * 0.65;
        if (release && (flick || dy > Math.min(112, sheet.offsetHeight * 0.23)))
            return dismiss();
        delete sheet.dataset.dragging;
        sheet.style.removeProperty("translate");
    }
    const grip = {
        onPointerDown(e: PointerEvent) {
            if (
                !e.isPrimary ||
                e.button !== 0 ||
                !dialog.current ||
                dialog.current.dataset.dismissing
            )
                return;
            drag.current = {
                id: e.pointerId,
                y: e.clientY,
                start: e.timeStamp,
            };
            e.currentTarget.setPointerCapture(e.pointerId);
            dialog.current.dataset.dragging = "";
        },
        onPointerMove(e: PointerEvent) {
            const origin = drag.current;
            if (!dialog.current || origin?.id !== e.pointerId) return;
            dialog.current.style.translate =
                "0 " + Math.max(0, e.clientY - origin.y) + "px";
        },
        onPointerUp: (e: PointerEvent) => finish(e, true),
        onPointerCancel: (e: PointerEvent) => finish(e),
        onLostPointerCapture: (e: PointerEvent) => finish(e),
    };
    return { grip, dismiss };
}
