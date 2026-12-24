// The page side of the Polymarket world. The world (in its sandboxed frame)
// only ever sees public market rows and can only name a market to trade;
// the wallet, prices it may act on and every signature stay on this page.

import { fromFrame, frameTarget } from "../../frame/frameOrigin";
import { GAME_MESSAGE_PREFIX } from "../contract/gameContract";
import { gamePauseHeld } from "../contract/gamePause";
import { publicMarket, type Market } from "./markets";

export const POLYMARKET_GAME = "polymarket";
const LIST = GAME_MESSAGE_PREFIX + "polymarket-markets";
const REQUEST = GAME_MESSAGE_PREFIX + "polymarket-request";
const TRADE = GAME_MESSAGE_PREFIX + "polymarket-trade";

export type TradeResult = "traded" | "closed";

export function watchPolymarket(
    frame: HTMLIFrameElement,
    markets: () => Market[],
    open: (market: Market, finish: (result: TradeResult) => void) => () => void
): { announce: () => void; dispose: () => void } {
    const source = frame.contentWindow;
    let disposed = false;
    let active: (() => void) | undefined;
    const live = () =>
        !disposed &&
        !!source &&
        frame.isConnected &&
        source === frame.contentWindow;

    function announce() {
        const list = markets();
        if (!live() || !list.length) return;
        source.postMessage(
            { type: LIST, markets: list.map(publicMarket) },
            frameTarget()
        );
    }

    function receive(event: MessageEvent) {
        if (!fromFrame(event, frame) || !event.isTrusted) return;
        const { data, ports } = event;
        if (data?.type === REQUEST) {
            ports.forEach((p) => p.close());
            return announce();
        }
        if (data?.type !== TRADE) return;
        if (ports.length !== 1) return ports.forEach((p) => p.close());
        const [port] = ports;
        const reply = (result: TradeResult) => {
            try {
                port.postMessage(result);
            } finally {
                port.close();
            }
        };
        const market = markets().find((m) => m.id === data.market);
        if (
            !market ||
            active ||
            typeof data.market !== "string" ||
            Reflect.ownKeys(data).length !== 2 ||
            !live() ||
            document.hidden ||
            gamePauseHeld() ||
            // Only a key press or click inside the world opens the panel.
            !navigator.userActivation?.isActive
        )
            return reply("closed");
        let done = false;
        let destroy: (() => void) | undefined;
        const finish = (result: TradeResult) => {
            if (done) return;
            done = true;
            active = undefined;
            clearTimeout(expiry);
            destroy?.();
            reply(result === "traded" ? "traded" : "closed");
        };
        const expiry = setTimeout(() => finish("closed"), 600_000);
        active = () => finish("closed");
        destroy = open(market, finish);
        if (done) destroy();
    }

    window.addEventListener("message", receive);
    return {
        announce,
        dispose() {
            disposed = true;
            window.removeEventListener("message", receive);
            active?.();
        },
    };
}
