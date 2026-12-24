import { isTrustedContentHostWindow } from "../../content-host/security";
import { frameTarget, fromFrame } from "../../frame/frameOrigin";
import { GAME_MESSAGE_PREFIX } from "../contract/gameContract";
import { gamePauseHeld } from "../contract/gamePause";
import { isMarketId, type Outcome } from "./market";

const ASK = GAME_MESSAGE_PREFIX + "market-trade";
const ANSWER = GAME_MESSAGE_PREFIX + "market-trade-result";
/** A world can't put the panel straight back up when a visitor closes it. */
const REST_MS = 700;

export interface TradeRequest {
    market: string;
    outcome: Outcome;
}
export interface TradeReply {
    /** Something was bought or sold, for about this many dollars. */
    placed(dollars: number): void;
    closed(): void;
}

/** A request with exactly the fields it may have, or null. */
export function readTradeRequest(data: any) {
    if (data?.type !== ASK || Reflect.ownKeys(data).length !== 4) return null;
    const { request, market, outcome } = data;
    return Number.isSafeInteger(request) &&
        isMarketId(market) &&
        (outcome === 0 || outcome === 1)
        ? { request: request as number, market, outcome: outcome as Outcome }
        : null;
}

/**
 * Listens to the plaza in `frame`. It may ask for the trade panel of a
 * market, and nothing else: no price, amount, address or order crosses from
 * it. It hears that the panel opened, closed, or placed something, and the
 * size in whole dollars, never a balance or an account.
 *
 * Opening the panel spends nothing, so a controller's button may do it: the
 * browser counts no gesture for one. What spends is pressed in the panel.
 */
export function watchTrades(
    frame: HTMLIFrameElement,
    present: (request: TradeRequest, reply: TradeReply) => void
): () => void {
    let open = false,
        rested = 0;
    const receive = (event: MessageEvent) => {
        if (!fromFrame(event, frame)) return;
        const asked = readTradeRequest(event.data);
        if (!asked) return;
        const { request, market, outcome } = asked;
        const answer = (status: string, dollars?: number) =>
            frame.contentWindow?.postMessage(
                {
                    type: ANSWER,
                    request,
                    status,
                    ...(dollars === undefined ? {} : { dollars }),
                },
                frameTarget()
            );
        if (
            open ||
            Date.now() < rested ||
            document.hidden ||
            document.activeElement !== frame ||
            gamePauseHeld() ||
            !isTrustedContentHostWindow()
        )
            return answer("closed");
        open = true;
        present(
            { market, outcome },
            {
                placed: (dollars) => answer("placed", Math.round(dollars)),
                closed: () => {
                    if (!open) return;
                    open = false;
                    rested = Date.now() + REST_MS;
                    answer("closed");
                },
            }
        );
        answer("open");
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
}
