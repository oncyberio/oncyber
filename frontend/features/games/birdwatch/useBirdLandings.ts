import { useEffect, type RefObject } from "react";
import { frameTarget } from "../../frame/frameOrigin";
import { GAME_MESSAGE_PREFIX } from "../contract/gameContract";
import { isLunaBirdsFrame } from "../lunaBirdsRelease";
import type { GameFrame } from "../publish/gameRelease";
import type { GameRoom } from "../room/gameRoom";
import origins from "../commerce/mainnet/origins.json";

export function useBirdLandings(
    active: boolean,
    game: GameFrame | undefined,
    room: GameRoom | null,
    frame: RefObject<HTMLIFrameElement>
) {
    useEffect(() => {
        const el = frame.current;
        const target = el?.contentWindow;
        if (
            !active ||
            !isLunaBirdsFrame(game) ||
            !room ||
            !target ||
            window.top !== window ||
            window.location.origin !== origins.preview
        )
            return;
        const src = el.src;
        let last = "",
            sent = -Infinity;
        function send() {
            if (
                document.hidden ||
                el !== frame.current ||
                !el.isConnected ||
                el.contentWindow !== target ||
                el.src !== src
            )
                return;
            const cells = room.landingCells();
            if (!cells) return;
            const key = JSON.stringify(cells);
            const now = performance.now();
            if (key === last && now - sent < 3000) return;
            target.postMessage(
                { type: GAME_MESSAGE_PREFIX + "bird-landings", cells },
                frameTarget()
            );
            last = key;
            sent = now;
        }
        const timer = setInterval(send, 300);
        const stop = () => {
            clearInterval(timer);
            el.removeEventListener("load", stop);
            window.removeEventListener("pagehide", stop);
        };
        el.addEventListener("load", stop);
        window.addEventListener("pagehide", stop);
        send();
        return stop;
    }, [active, game, room, frame]);
}
