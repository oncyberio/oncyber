import type { Storefront } from "../../../../../games/runtime/src/storefront";
import type { GameFrame } from "../../publish/gameRelease";
import stand from "../lemonade.json";

export type Products = Storefront["products"];
export const PARK_ID = "luna-luna-1987";
export const parkProducts: Products = {
    lemonade: { ...stand.commerce.products.lemonade, giftable: true },
    ticket: {
        name: "Golden ticket",
        cents: 25,
        giftable: true,
        persistent: true,
    },
    souvenir: { name: "Luna Luna souvenir", cents: 5, collectible: true },
    fireworks: { name: "Park fireworks", cents: 5, goalCents: 50 },
};

const empty: Products = {};
// An ordinary release never inherits the park's product list.
export function catalogFor(game: string, products?: Products) {
    return products || (game === PARK_ID ? parkProducts : empty);
}
export function goalOf(products: Products) {
    const id = Object.keys(products).find((k) => products[k].goalCents);
    if (id) return { id, target: products[id].goalCents };
}

// Branch frames deliberately inherit no capabilities from the live game.
// Only offer the reviewed park bundle its own lemonade checkout.
export function isCommercePark(game: string, frame?: GameFrame) {
    const release = "80db03e81496da92";
    return (
        game === PARK_ID &&
        frame?.source === "branch" &&
        frame.preview === undefined &&
        frame.release === release &&
        frame.branchRoom === PARK_ID + "--dev-commerce-" + release &&
        /^\/api\/luna-park\/dpl_[A-Za-z0-9]{10,64}\/[0-9a-f]{16}\/index\.html$/.test(
            frame.src
        ) &&
        frame.src.endsWith("/" + release + "/index.html")
    );
}
