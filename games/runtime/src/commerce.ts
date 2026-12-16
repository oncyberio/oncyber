import { GAME_MESSAGE_PREFIX } from "./contract.ts";
import { pageOrigin } from "./pageOrigin.ts";
import { priceLabel, readStorefront, type Storefront } from "./storefront.ts";

export type Purchase =
    | { bought: true; order: string }
    | {
          bought: false;
          reason: "busy" | "cancelled" | "unavailable" | "failed";
      };

/**
 * Pass game.json's commerce block. The page checks each price against the
 * published release. A standalone game cannot issue itself a paid receipt.
 */
export function connectCommerce(declaration: Storefront, win: Window = window) {
    const shop = readStorefront(declaration);
    const product = (id: string) =>
        shop && Object.hasOwn(shop.products, id) ? shop.products[id] : null;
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
        async buy(id: string): Promise<Purchase> {
            const item = product(id);
            if (!item || closed || win === win.parent)
                return { bought: false, reason: "unavailable" };
            if (cancel) return { bought: false, reason: "busy" };
            const request = crypto.randomUUID();
            return new Promise((resolve) => {
                // The reply belongs to this document, even if the frame navigates.
                const { port1, port2 } = new MessageChannel();
                let acknowledged = false,
                    cancelling = false,
                    finished = false;
                const finish = (result: Purchase) => {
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
                        bought: false,
                        reason: acknowledged ? "failed" : "unavailable",
                    });
                }
                // Old hosts or a deployment with checkout off never acknowledge.
                let timer = setTimeout(unavailable, 4000);
                cancel = () => {
                    if (cancelling) return;
                    cancelling = true;
                    port1.postMessage({ request, cancel: true });
                    // The host decides whether cancellation was still possible.
                    // Leave the original port open for an in-flight receipt.
                    if (!acknowledged) {
                        clearTimeout(timer);
                        timer = setTimeout(unavailable, 4000);
                    }
                };
                port1.onmessage = ({ data }) => {
                    if (
                        data?.type !==
                            GAME_MESSAGE_PREFIX + "purchase-result" ||
                        data.request !== request
                    )
                        return;
                    if (data.pending === true) {
                        acknowledged = true;
                        clearTimeout(timer);
                        timer = setTimeout(unavailable, 180_000);
                        return;
                    }
                    if (data.bought === true && data.order === request)
                        finish({ bought: true, order: request });
                    else if (
                        data.bought === false &&
                        ["cancelled", "busy", "failed"].includes(data.reason)
                    )
                        finish({ bought: false, reason: data.reason });
                    else unavailable();
                };
                try {
                    win.parent.postMessage(
                        {
                            type: GAME_MESSAGE_PREFIX + "purchase",
                            request,
                            product: id,
                            cents: item.cents,
                        },
                        pageOrigin(win.location),
                        [port2]
                    );
                } catch {
                    unavailable();
                }
            });
        },
        dispose() {
            closed = true;
            win.removeEventListener?.("message", ready);
            cancel?.();
        },
    };
}
