import { useEffect, useRef, type RefObject } from "react";
import { startScreen } from "@styles/tokens/startScreen";
import { padInFront, shown } from "@features/controller/pagePad";
import { activePad } from "../../../games/runtime/src/pad";

/** Let go before this, it was a press; after it, a hold thought better of. */
const PRESS_MS = 420;
/** The border starts to fill only once it is no press anymore. */
const QUIET_MS = 180;
const BACK_BUTTON = 1;

/**
 * Leaving by holding the way back, on the menu's first page: Escape, or the
 * controller's own button for it. Let go early it is the way back. The
 * progress runs round `ring`, as `--held` from 0 to 1.
 *
 * `key` hears Escape going down and up. The controller is read here, since
 * the page's own reading answers a press the moment it goes down.
 */
export function useHoldBack(
    ring: RefObject<HTMLElement>,
    {
        able,
        back,
        leave,
    }: {
        /** Only where there is somewhere to leave to. */
        able: boolean;
        back(): void;
        leave(): void;
    }
) {
    const run = useRef({ back, leave });
    run.current = { back, leave };
    const held = useRef<{ since: number; by: "key" | "pad" } | null>(null);
    // The button in an account or payment dialog is not a way out of
    // the game beneath it, even before the dialog has moved keyboard focus.
    const away = useRef(false);
    const available = () => {
        const menu = ring.current?.closest("[data-oncyber-menu]");
        if (
            away.current ||
            !menu?.contains(document.activeElement) ||
            !padInFront()
        )
            return false;
        return !Array.from(
            document.querySelectorAll(
                'dialog[open],[aria-modal="true"],[role="dialog"][data-game-overlay="purchase"]'
            )
        ).some((dialog) => !dialog.contains(menu) && shown(dialog));
    };
    const start = (by: "key" | "pad", at = performance.now()) =>
        void (held.current ??= { since: at, by });
    const end = (by: "key" | "pad", at = performance.now()) => {
        if (held.current?.by !== by) return;
        const lasted = at - held.current.since;
        held.current = null;
        ring.current?.style.removeProperty("--held");
        if (lasted < PRESS_MS && available()) run.current.back();
    };
    useEffect(() => {
        if (!able) return;
        // A button still down from what came before is not a hold of this.
        let up = false;
        let frame = 0;
        const button = ring.current;
        const cancel = () => {
            held.current = null;
            up = false;
            button?.style.removeProperty("--held");
        };
        // Keyup may be lost when focus leaves, and rAF can stop entirely.
        const blur = () => {
            away.current = true;
            cancel();
        };
        const focus = () => {
            away.current = false;
        };
        const outside = (event: FocusEvent) => {
            if (
                !button
                    ?.closest("[data-oncyber-menu]")
                    ?.contains(event.target as Node)
            )
                cancel();
        };
        window.addEventListener("blur", blur);
        window.addEventListener("focus", focus);
        document.addEventListener("visibilitychange", cancel);
        document.addEventListener("focusin", outside);
        const tick = () => {
            frame = requestAnimationFrame(tick);
            const down = !!activePad()?.buttons[BACK_BUTTON]?.pressed;
            // No DOM queries or style writes while idle. A button held
            // through a dialog closing must come up before it can count.
            if (!down && up && !held.current) return;
            if (!available()) {
                if (held.current || up) cancel();
                return;
            }
            if (!down) {
                up = true;
                end("pad");
            } else if (up) start("pad");
            if (!held.current) return;
            const lasted = performance.now() - held.current.since;
            const share = (lasted - QUIET_MS) / (startScreen.holdMs - QUIET_MS);
            ring.current?.style.setProperty(
                "--held",
                String(Math.min(1, Math.max(0, share)))
            );
            if (lasted < startScreen.holdMs) return;
            cancel();
            run.current.leave();
        };
        frame = requestAnimationFrame(tick);
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener("blur", blur);
            window.removeEventListener("focus", focus);
            document.removeEventListener("visibilitychange", cancel);
            document.removeEventListener("focusin", outside);
            away.current = false;
            cancel();
        };
    }, [able]);
    return {
        /**
         * Escape goes down, by the key's own clock: behind a heavy game the
         * page may hear of it late, and a short press stays a press.
         */
        down: (at: number) => {
            if (!able) return run.current.back();
            if (available()) start("key", at);
        },
        /** And up, wherever the focus is by then. */
        up: (at: number) => end("key", at),
    };
}
