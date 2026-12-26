import { useEffect, useRef, type RefObject } from "react";
import { useIsoLayoutEffect } from "@components/hooks/useIsoLayoutEffect";
import {
    samplePad,
    type PadState,
} from "@features/landing-carousel/console/navigation";
import { controllers } from "./LocalPlayers";

// The same dialog is also opened from inside the 3D lobby, where the
// console's navigation loop is no longer mounted.
export function usePlayerInput(
    ref: RefObject<HTMLDialogElement>,
    back: () => void,
    select: (index: number) => boolean
) {
    const actions = useRef({ back, select });
    actions.current = { back, select };
    useIsoLayoutEffect(() => {
        const el = ref.current;
        if (document.pointerLockElement) document.exitPointerLock?.();
        el.showModal();
        return () => el.close();
    }, [ref]);
    useEffect(() => {
        const el = ref.current;
        const previous = new Map<number, PadState>();
        let frame: number;
        function navigate(key: string) {
            if (key === "Escape") {
                actions.current.back();
                return true;
            }
            const delta =
                key === "ArrowLeft" || key === "ArrowUp"
                    ? -1
                    : key === "ArrowRight" || key === "ArrowDown"
                    ? 1
                    : 0;
            const buttons = Array.from(
                el.querySelectorAll<HTMLButtonElement>("button:enabled")
            );
            if (!buttons.length) return;
            const current = buttons.indexOf(
                document.activeElement as HTMLButtonElement
            );
            if (delta) {
                buttons[
                    (current + delta + buttons.length) % buttons.length
                ]?.focus();
                return true;
            }
            if (key === "Enter" && current >= 0) buttons[current].click();
        }
        function keydown(event: KeyboardEvent) {
            if (event.isComposing) return;
            event.stopPropagation();
            if (event.key !== "Enter" && navigate(event.key))
                event.preventDefault();
        }
        function poll(now: number) {
            frame = requestAnimationFrame(poll);
            if (document.hidden || !el.open) return;
            let consumed = false;
            for (const pad of controllers()) {
                const last = previous.get(pad.index);
                const state = samplePad(pad, now, last);
                previous.set(pad.index, state);
                // Showing a sheet must never confirm the action with the
                // same A press that opened it.
                if (!last || !state.key || consumed) continue;
                consumed = true;
                if (state.key === "Enter" && actions.current.select(pad.index))
                    continue;
                navigate(state.key);
            }
        }
        el.addEventListener("keydown", keydown);
        if (navigator.getGamepads) frame = requestAnimationFrame(poll);
        return () => {
            cancelAnimationFrame(frame);
            el.removeEventListener("keydown", keydown);
        };
    }, [ref]);
}
