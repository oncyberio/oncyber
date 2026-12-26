import { GAME_MESSAGE_PREFIX } from "./contract.ts";
import { pageOrigin } from "./pageOrigin.ts";
import { priceLabel, readStorefront, type Storefront } from "./storefront.ts";

type Reason = "busy" | "cancelled" | "unavailable" | "failed";
export type Purchase =
    | { bought: true; order: string }
    | { bought: false; reason: Reason };
export type SocialResult<T extends object = object> =
    | ({ ok: true } & T)
    | { ok: false; reason: Reason };

type Action =
    | { action: "gift"; product: string; playerId: string }
    | { action: "openProfile"; playerId: string }
    | { action: "inventory" }
    | { action: "collect" | "contribute" | "consume"; product: string };

const receipt = (data: Record<string, unknown>, request: string) =>
    data.order === request ? { order: request } : null;
const session = (id: unknown): id is string =>
    typeof id === "string" &&
    /^[a-zA-Z0-9_-]{1,96}$/.test(id) &&
    !/^0x[0-9a-f]{40}$/i.test(id);

/**
 * One private port per order. A game can suggest a product or a nearby
 * player's current GamePeer.id. Only the host resolves identity and payment.
 */
export function connectCommerce(declaration: Storefront, win: Window = window) {
    const shop = readStorefront(declaration);
    const product = (id: string) =>
        shop && typeof id === "string" && Object.hasOwn(shop.products, id)
            ? shop.products[id]
            : null;
    let cancel: (() => void) | undefined;
    let closed = false;
    let available = false;
    const origin = win !== win.parent ? pageOrigin(win.location) : null;
    // A presentation hint only. The host still checks intent, product, price
    // and allowance per purchase and replies on that request's private port.
    const ready = (event: MessageEvent) => {
        if (
            closed ||
            win === win.parent ||
            event.source !== win.parent ||
            event.origin !== origin ||
            event.data?.type !== GAME_MESSAGE_PREFIX + "commerce-ready"
        )
            return;
        const prices = event.data.prices;
        available =
            !!shop &&
            !!prices &&
            Object.entries(shop.products).every(
                ([id, item]) =>
                    Object.hasOwn(prices, id) && prices[id] === item.cents
            );
    };
    win.addEventListener?.("message", ready);

    async function send<T extends object>(
        fields: Action | { product: string; cents: number },
        read: (data: Record<string, unknown>, request: string) => T | null,
        onPaying?: () => void
    ): Promise<SocialResult<T>> {
        if (
            !shop ||
            closed ||
            !origin ||
            ("playerId" in fields && !session(fields.playerId))
        )
            return { ok: false, reason: "unavailable" };
        if (cancel) return { ok: false, reason: "busy" };
        const request = crypto.randomUUID();
        const social = "action" in fields;
        const kind = social ? "social-request" : "purchase";
        const reply = social ? "social-result" : "purchase-result";
        return new Promise((resolve) => {
            const { port1, port2 } = new MessageChannel();
            let acknowledged = false,
                finished = false;
            const finish = (result: SocialResult<T>) => {
                if (finished) return;
                finished = true;
                clearTimeout(timer);
                port1.close();
                cancel = undefined;
                resolve(result);
            };
            function unavailable() {
                // A timeout cannot tell us whether a transfer settled.
                port1.postMessage({ request, cancel: true });
                finish({
                    ok: false,
                    reason: acknowledged ? "failed" : "unavailable",
                });
            }
            // Old hosts or a deployment with checkout off never acknowledge.
            let timer = setTimeout(unavailable, 4000);
            cancel = () => {
                port1.postMessage({ request, cancel: true });
                // Keep the original port open for an in-flight receipt.
            };
            port1.onmessage = ({ data }) => {
                if (
                    data?.type !== GAME_MESSAGE_PREFIX + reply ||
                    data.request !== request
                )
                    return;
                if (data.pending === true) {
                    acknowledged = true;
                    clearTimeout(timer);
                    timer = setTimeout(unavailable, 180_000);
                    if (data.paying === true) {
                        const start = onPaying;
                        onPaying = undefined;
                        start?.();
                    }
                    return;
                }
                const success = social ? data.ok : data.bought;
                if (success === true) {
                    const value = read(data, request);
                    if (value) return finish({ ok: true, ...value });
                } else if (
                    success === false &&
                    ["unavailable", "cancelled", "busy", "failed"].includes(
                        data.reason
                    )
                )
                    return finish({ ok: false, reason: data.reason });
                unavailable();
            };
            try {
                win.parent.postMessage(
                    { type: GAME_MESSAGE_PREFIX + kind, request, ...fields },
                    origin,
                    [port2]
                );
            } catch {
                port2.close();
                unavailable();
            }
        });
    }
    const unavailable = () =>
        Promise.resolve({ ok: false, reason: "unavailable" } as const);
    return {
        get available() {
            return !closed && available;
        },
        price(id: string) {
            const item = product(id);
            return item ? priceLabel(item.cents) : null;
        },
        get pending() {
            return !!cancel;
        },
        /**
         * Call when a visitor comes within reach of something for sale. The
         * page wakes up what a purchase needs, so the first one is as quick
         * as the next. Nothing opens and nothing is spent.
         */
        prepare(id: string) {
            if (closed || !origin || !product(id)) return;
            win.parent.postMessage(
                { type: GAME_MESSAGE_PREFIX + "commerce-prepare", product: id },
                origin
            );
        },
        /**
         * `onPaying` runs at once when the visitor's own limit covers the
         * order, so no sheet opens. Start serving there, hand it over on
         * `bought: true` about a second later, and take it back otherwise.
         * Without a limit the page asks first and `onPaying` never runs.
         */
        async buy(
            id: string,
            { onPaying }: { onPaying?: () => void } = {}
        ): Promise<Purchase> {
            const item = product(id);
            if (!item || item.collectible || item.goalCents)
                return { bought: false, reason: "unavailable" };
            const result = await send(
                { product: id, cents: item.cents },
                receipt,
                onPaying
            );
            return result.ok === true
                ? { bought: true, order: result.order }
                : { bought: false, reason: result.reason };
        },
        /** Buy a new item for this nearby player. No asset transfer. */
        gift(id: string, playerId: string) {
            return product(id)?.giftable
                ? send({ action: "gift", product: id, playerId }, receipt)
                : unavailable();
        },
        /** Any tip or transfer is selected and confirmed in the host UI. */
        openProfile(playerId: string) {
            return send({ action: "openProfile", playerId }, () => ({}));
        },
        consume(id: string) {
            const item = product(id);
            return item &&
                !item.persistent &&
                !item.collectible &&
                !item.goalCents
                ? send({ action: "consume", product: id }, receipt)
                : unavailable();
        },
        collect(id: string) {
            return product(id)?.collectible
                ? send({ action: "collect", product: id }, receipt)
                : unavailable();
        },
        contribute(id: string) {
            return product(id)?.goalCents
                ? send({ action: "contribute", product: id }, receipt)
                : unavailable();
        },
        inventory() {
            return send({ action: "inventory" }, ({ items }) => {
                if (!items || typeof items !== "object" || Array.isArray(items))
                    return null;
                const result: Record<string, number> = {};
                for (const [id, quantity] of Object.entries(items)) {
                    if (
                        !product(id) ||
                        typeof quantity !== "number" ||
                        !Number.isSafeInteger(quantity) ||
                        quantity < 0
                    )
                        return null;
                    result[id] = quantity;
                }
                return { items: result };
            });
        },
        dispose() {
            if (closed) return;
            closed = true;
            win.removeEventListener?.("message", ready);
            cancel?.();
        },
    };
}
