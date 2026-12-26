import { useEffect, useRef, type RefObject } from "react";
import {
    samplePad,
    type PadState,
} from "@features/landing-carousel/console/navigation";
import { controllers } from "./LocalPlayers";

/**
 * Every controller in the sidebar around `content`: directions and B do what
 * the arrow keys and Escape do there, and A presses what has focus. The setup
 * also opens in the 3D lobby, where Home's own input loop isn't running.
 *
 * `press` gets A first, with the controller it came from. True keeps it.
 */
export function usePlayerInput(
    content: RefObject<HTMLElement>,
    press: (controller: number) => boolean
) {
    const latest = useRef(press);
    latest.current = press;
    useEffect(() => {
        if (!navigator.getGamepads) return;
        const previous = new Map<number, PadState>();
        let frame: number;
        function poll(now: number) {
            frame = requestAnimationFrame(poll);
            const dialog = content.current?.closest("dialog");
            if (document.hidden || !dialog) return;
            let consumed = false;
            for (const pad of controllers()) {
                const last = previous.get(pad.index);
                const { key, ...state } = samplePad(pad, now, last);
                previous.set(pad.index, state);
                // The press that opened the sidebar never confirms in it.
                if (!last || !key || consumed || dialog.dataset.closing)
                    continue;
                consumed = true;
                const active = dialog.contains(document.activeElement)
                    ? (document.activeElement as HTMLElement)
                    : dialog.querySelector("aside");
                if (key === "Enter") {
                    if (!latest.current(pad.index)) active.click();
                } else if (key === "Escape" || key.startsWith("Arrow"))
                    active.dispatchEvent(
                        new KeyboardEvent("keydown", {
                            key,
                            bubbles: true,
                            cancelable: true,
                        })
                    );
            }
        }
        frame = requestAnimationFrame(poll);
        return () => cancelAnimationFrame(frame);
    }, [content]);
}
