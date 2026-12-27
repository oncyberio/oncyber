import { useEffect, useRef, useState, type RefObject } from "react";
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
import { focusables, moveFocus } from "../../../games/runtime/src/padMenu";
import { isMenuKey } from "./menuKey";
import { useOncyberMenuOpen } from "./menuPlace";

/**
 * The menu over a framed world (docs/plans/framed-worlds.md). The page draws
 * it; the world has the keyboard, and reads the controller by itself. So the
 * world hands the menu's key over, and the page says when the menu is up and
 * when the controller is busy with its own interface.
 */

/**
 * The page owns the d-pad. It can enter the chat, for a question above its
 * button or the line being written, and never pick an element by name.
 */
function chatPad(action: unknown) {
    const chat = document.querySelector<HTMLElement>(WORLD_CHAT);
    if (!shown(chat)) return;
    const panel = openOverlay();
    if (panel && panel !== chat) return;
    if (action === "focus") {
        const last = focusables(chat).pop();
        if (last) document.exitPointerLock?.();
        return last?.focus();
    }
    const current = document.activeElement;
    if (!chat.contains(current) || !shown(current)) return;
    const open = chat.hasAttribute("data-open");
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
        if (!moveFocus(chat, action) && !open) current.blur();
    }
}

/** The world's side. True while the page's menu stands over it. */
export function useWorldMenu(framed: boolean): boolean {
    const [open, setOpen] = useState(false);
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
        // Focus can move by keyboard too. Report only whether the chat has
        // it, after React has had a chance to open or close the chat around
        // the focused control.
        let reported = false;
        let live = true;
        const sync = () => {
            if (!live) return;
            const focused = shown(document.activeElement?.closest(WORLD_CHAT));
            if (reported === focused) return;
            reported = focused;
            page.send("chat-focus", { focused });
        };
        const afterFocus = () => queueMicrotask(sync);
        document.addEventListener("focusin", afterFocus);
        document.addEventListener("focusout", afterFocus);
        sync();
        const stop = page.listen((kind, data) => {
            if (kind === "menu-open") return setOpen(data?.open === true);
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
            if (reported) page.send("chat-focus", { focused: false });
            window.removeEventListener("keydown", key);
            stop();
            setOpen(false);
            setPadAround({ walks: true, jumps: true });
        };
    }, [framed]);
    return open;
}

/** The page's side: said to each world that starts, and at each change. */
export function useTellWorldMenu(
    world: RefObject<{ send(kind: string, data: object): void } | null>,
    started: boolean
) {
    const open = useOncyberMenuOpen();
    const told = useRef(false);
    useEffect(() => {
        if (!started) told.current = false;
        if (!started || told.current === open) return;
        told.current = open;
        world.current?.send("menu-open", { open });
    }, [started, open, world]);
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
