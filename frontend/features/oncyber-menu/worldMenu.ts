import { useEffect, type RefObject } from "react";
import {
    WORLD_CHAT,
    openOverlay,
    padJumps,
    padWalks,
    pressKey,
    setPadAround,
    shown,
} from "@features/controller/pagePad";
import { usePadConnected } from "@features/controller/usePadConnected";
import { worldDocument } from "@features/worlds/worldDocument";
import { moveFocus } from "../../../games/runtime/src/padMenu";
import { isMenuKey } from "./menuKey";

/**
 * The menu over a framed world (docs/plans/framed-worlds.md). The page draws
 * it; the world has the keyboard, and reads the controller by itself. So the
 * world hands the menu's key over, and the page says when the controller is
 * busy with its own interface.
 */

/** The page owns the d-pad. It can enter chat, never pick an element by name. */
function chatPad(action: unknown) {
    const chat = document.querySelector<HTMLElement>(WORLD_CHAT);
    if (!shown(chat)) return;
    const panel = openOverlay();
    if (panel && panel !== chat) return;
    const open = chat.hasAttribute("data-open");
    if (action === "focus") {
        const first = chat.querySelector<HTMLElement>(
            open ? ".chat-input-bar input" : "[data-chat-toggle]:enabled"
        );
        if (shown(first)) {
            document.exitPointerLock?.();
            first.focus();
        }
        return;
    }
    const current = document.activeElement;
    if (!chat.contains(current) || !shown(current)) return;
    if (action === "back") {
        if (open) pressKey("Escape");
        else current.blur();
    } else if (action === "press") {
        if (current.matches("button:enabled")) current.click();
    } else if (
        action === "up" ||
        action === "down" ||
        action === "left" ||
        action === "right"
    ) {
        if (open) moveFocus(chat, action);
        else if (action === "up" || action === "right") current.blur();
    }
}

/** The world's side. */
export function useWorldMenu(framed: boolean) {
    useEffect(() => {
        const page = framed && worldDocument();
        if (!page) return;
        const key = (event: KeyboardEvent) => {
            if (!isMenuKey(event)) return;
            event.preventDefault();
            // The page can't take back a mouse captured in here.
            document.exitPointerLock?.();
            page.send("menu");
        };
        window.addEventListener("keydown", key);
        // Focus can move by keyboard too. Report only its scope, after React
        // has had a chance to open or close chat around the focused control.
        let reported: "open" | "toggle" | null = null;
        let live = true;
        const sync = () => {
            if (!live) return;
            const chat = document.activeElement?.closest(WORLD_CHAT);
            const state = shown(chat)
                ? chat.hasAttribute("data-open")
                    ? "open"
                    : "toggle"
                : null;
            if (reported === state) return;
            reported = state;
            page.send("chat-focus", { state });
        };
        const afterFocus = () => queueMicrotask(sync);
        document.addEventListener("focusin", afterFocus);
        document.addEventListener("focusout", afterFocus);
        sync();
        const stop = page.listen((kind, data) => {
            if (kind === "chat-pad") {
                chatPad(data?.action);
                afterFocus();
                return;
            }
            if (kind !== "pad") return;
            const walks = data?.walks !== false;
            setPadAround({ walks, jumps: walks && data?.jumps !== false });
            if (!walks) document.exitPointerLock?.();
        });
        return () => {
            live = false;
            document.removeEventListener("focusin", afterFocus);
            document.removeEventListener("focusout", afterFocus);
            if (reported) page.send("chat-focus", { state: null });
            window.removeEventListener("keydown", key);
            stop();
            setPadAround({ walks: true, jumps: true });
        };
    }, [framed]);
}

/** Said again this often while it holds: a world that just started missed it. */
const SAY_EVERY_MS = 500;

/** The page's side: looks only while there is a controller. */
export function useTellWorldPad(
    world: RefObject<{ send(kind: string, data: object): void } | null>
) {
    const connected = usePadConnected();
    useEffect(() => {
        if (!connected) return;
        let frame = 0,
            told = "true,true",
            at = 0;
        const look = (now: number) => {
            frame = requestAnimationFrame(look);
            const walks = padWalks(),
                jumps = walks && padJumps();
            const say = `${walks},${jumps}`;
            if (say === told && (jumps || now - at < SAY_EVERY_MS)) return;
            told = say;
            at = now;
            world.current?.send("pad", { walks, jumps });
        };
        frame = requestAnimationFrame(look);
        return () => cancelAnimationFrame(frame);
    }, [connected, world]);
}
