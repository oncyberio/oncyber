import { useEffect, type RefObject } from "react";
import { padJumps, padWalks, setPadAround } from "@features/controller/pagePad";
import { usePadConnected } from "@features/controller/usePadConnected";
import { worldDocument } from "@features/worlds/worldDocument";
import { isMenuKey } from "./menuKey";

/**
 * The menu over a framed world (docs/plans/framed-worlds.md). The page draws
 * it; the world has the keyboard, and reads the controller by itself. So the
 * world hands the menu's key over, and the page says when the controller is
 * busy with its own interface.
 */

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
        const stop = page.listen((kind, data) => {
            if (kind !== "pad") return;
            const walks = data?.walks !== false;
            setPadAround({ walks, jumps: walks && data?.jumps !== false });
            if (!walks) document.exitPointerLock?.();
        });
        return () => {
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
