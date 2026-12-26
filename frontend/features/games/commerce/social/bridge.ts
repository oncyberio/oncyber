import { isTrustedContentHostWindow } from "../../../content-host/security";
import { fromFrame } from "../../../frame/frameOrigin";
import { gamePauseHeld } from "../../contract/gamePause";
import { GAME_MESSAGE_PREFIX as PREFIX } from "../../contract/gameContract";
import { isPurchaseMessage } from "../checkout";
import type { Products } from "./catalog";
import type { MatchRoom } from "../../room/gameMatch";

// The room's private responses never travel across the frame bridge.
export type RoomResponse = {
    op: "pair" | "target" | "end" | "error";
    request: string;
    proof?: string;
    round?: string;
    index?: number;
    score?: number;
    x?: number;
    y?: number;
    radius?: number;
    remainingMs?: number;
};
export class SocialRoom {
    private room: MatchRoom | null = null;
    private callbacks = new Map<string, (reply: RoomResponse | null) => void>();
    attach(room: MatchRoom | null) {
        if (this.room === room) return;
        for (const finish of this.callbacks.values()) finish(null);
        this.room = room;
        room?.onMessage("game-social", (reply: RoomResponse) => {
            if (this.room === room && reply)
                this.callbacks.get(reply.request)?.(reply);
        });
    }
    ask(message: Record<string, unknown>) {
        return new Promise<RoomResponse>((resolve, reject) => {
            const request = crypto.randomUUID(),
                room = this.room;
            if (!room) return reject(Error("peer"));
            const timer = setTimeout(() => finish(null), 5000);
            const finish = (response: RoomResponse | null) => {
                clearTimeout(timer);
                this.callbacks.delete(request);
                if (!response || response.op === "error") reject(Error("peer"));
                else resolve(response);
            };
            this.callbacks.set(request, finish);
            try {
                room.send("game-social", { ...message, request });
            } catch {
                finish(null);
            }
        });
    }
    async pair(target: string) {
        const reply = await this.ask({ op: "pair", target });
        if (reply.op !== "pair" || !reply.proof) throw Error("peer");
        return reply.proof;
    }
}

export type Suggestion = {
    action:
        | "buy"
        | "gift"
        | "collect"
        | "contribute"
        | "consume"
        | "inventory"
        | "openProfile";
    product?: string;
    playerId?: string;
};
export type Result = {
    ok: boolean;
    reason?: "cancelled" | "failed" | "unavailable" | "busy";
    items?: Record<string, number>;
};
export type Offer = Suggestion & {
    request: string;
    finish(result: Result): void;
    keepOpen?(): void;
    /** Their own limit covers it: no sheet, and the payment is on its way. */
    paying?(): void;
};
const social = PREFIX + "social-request";
const prepare = PREFIX + "commerce-prepare";
const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function parseOffer(
    raw: Record<string, unknown>,
    products: Products
): Suggestion | null {
    if (!raw || typeof raw.request !== "string" || !uuid.test(raw.request))
        return null;
    const product =
        typeof raw.product === "string" && Object.hasOwn(products, raw.product)
            ? raw.product
            : null;
    if (isPurchaseMessage(raw))
        return product &&
            products[product].cents === raw.cents &&
            !products[product].goalCents &&
            !products[product].collectible
            ? { action: "buy", product }
            : null;
    if (raw.type !== social) return null;
    const count = Object.keys(raw).length;
    const playerId =
        typeof raw.playerId === "string" &&
        /^[a-zA-Z0-9_-]{1,96}$/.test(raw.playerId) &&
        !/^0x[0-9a-f]{40}$/i.test(raw.playerId)
            ? raw.playerId
            : null;
    if (raw.action === "inventory" && count === 3)
        return { action: "inventory" };
    if (raw.action === "openProfile" && count === 4 && playerId)
        return { action: "openProfile", playerId };
    if (!product) return null;
    const item = products[product];
    if (raw.action === "gift" && item.giftable && playerId && count === 5)
        return { action: "gift", product, playerId };
    if (count !== 4) return null;
    if (raw.action === "collect" && item.collectible)
        return { action: "collect", product };
    if (raw.action === "contribute" && item.goalCents)
        return { action: "contribute", product };
    if (
        raw.action === "consume" &&
        !item.goalCents &&
        !item.persistent &&
        !item.collectible
    )
        return { action: "consume", product };
    return null;
}
export const foreground = () =>
    !document.hidden && isTrustedContentHostWindow() && !gamePauseHeld();
export function connectFrame(
    frame: HTMLIFrameElement,
    products: Products,
    open: (offer: Offer) => void,
    cancel: (id: string) => void,
    reset: () => void,
    nearby?: () => void
) {
    const seen = new Set<string>();
    const prices = Object.fromEntries(
        Object.entries(products).map(([id, item]) => [id, item.cents])
    );
    const advertise = (enabled: boolean) =>
        frame.contentWindow?.postMessage(
            {
                type: PREFIX + "commerce-ready",
                prices: enabled && isTrustedContentHostWindow() ? prices : null,
            },
            "*"
        );
    const loaded = () => {
        reset();
        advertise(true);
    };
    let last = -Infinity,
        inventory = -Infinity;
    const receive = (event: MessageEvent) => {
        if (!fromFrame(event, frame)) return;
        const { data } = event;
        // Only a hint that someone stands at a counter. It opens nothing,
        // spends nothing and gets no answer.
        if (data?.type === prepare) {
            if (Object.hasOwn(products, data.product) && foreground())
                nearby?.();
            return;
        }
        if (event.ports.length !== 1) return;
        if (data?.type !== social && data?.type !== PREFIX + "purchase") return;
        const [port] = event.ports,
            request = data.request,
            native = data.type !== social;
        if (typeof request !== "string" || request.length !== 36)
            return port.close();
        const type = PREFIX + (native ? "purchase-result" : "social-result");
        let settled = false;
        const finish = ({ ok, items, reason }: Result) => {
            if (settled) return;
            settled = true;
            port.postMessage({
                type,
                request,
                ...(native ? { bought: ok } : { ok }),
                ...(ok ? (items ? { items } : { order: request }) : { reason }),
            });
            port.close();
        };
        const offer = parseOffer(data, products),
            now = performance.now();
        if (
            !offer ||
            !foreground() ||
            seen.has(request) ||
            seen.size >= 2048 ||
            (offer.action !== "inventory" &&
                (document.activeElement !== frame ||
                    !navigator.userActivation?.isActive))
        )
            return finish({ ok: false, reason: "unavailable" });
        seen.add(request);
        if (offer.action === "inventory") {
            if (now - inventory < 1200)
                return finish({ ok: false, reason: "busy" });
            inventory = now;
        } else {
            if (now - last < 400) return finish({ ok: false, reason: "busy" });
            last = now;
        }
        port.onmessage = ({ data }) => {
            if (data?.request === request && data.cancel === true)
                cancel(request);
        };
        const pending = (state?: { paying: true }) => {
            if (!settled)
                port.postMessage({ type, request, pending: true, ...state });
        };
        const keepOpen = () => pending();
        const paying = () => pending({ paying: true });
        keepOpen();
        open({
            ...offer,
            request,
            finish,
            ...(native && { keepOpen, paying }),
        });
    };
    frame.addEventListener("load", loaded);
    window.addEventListener("message", receive);
    advertise(true);
    return () => {
        window.removeEventListener("message", receive);
        frame.removeEventListener("load", loaded);
        advertise(false);
        reset();
    };
}
