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

    return {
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
                const finish = (result: Purchase) => {
                    clearTimeout(timer);
                    port1.close();
                    cancel = undefined;
                    resolve(result);
                };
                const unavailable = () =>
                    finish({ bought: false, reason: "unavailable" });
                // Old hosts or a deployment with checkout off never acknowledge.
                let timer = setTimeout(unavailable, 4000);
                cancel = () => finish({ bought: false, reason: "cancelled" });
                port1.onmessage = ({ data }) => {
                    if (
                        data?.type !==
                            GAME_MESSAGE_PREFIX + "purchase-result" ||
                        data.request !== request
                    )
                        return;
                    if (data.pending === true) {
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
            cancel?.();
        },
    };
}
