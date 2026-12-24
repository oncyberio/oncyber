import type { Storefront } from "../../../../../games/runtime/src/storefront";
import items from "../checkoutItems.json";
import stand from "../lemonade.json";

export type Products = Storefront["products"];
export const PARK_ID = "luna-luna-1987";
export const parkProducts: Products = {
    ...items.products,
    // The stand owns the drink's name, price and portrait across checkouts.
    lemonade: {
        ...items.products.lemonade,
        ...stand.commerce.products.lemonade,
    },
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
