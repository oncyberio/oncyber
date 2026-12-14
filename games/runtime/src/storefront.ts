/** Shared by the CLI, publisher, page and game. Prices are whole US cents. */
export interface Storefront {
    recipient: string;
    products: Record<string, { name: string; cents: number }>;
}

export const MAX_CENTS = 100;
const record = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === "object" && !Array.isArray(value);

export function readStorefront(raw: unknown): Storefront | null {
    if (!record(raw) || !record(raw.products)) return null;
    const { recipient } = raw;
    if (
        typeof recipient !== "string" ||
        !/^0x[0-9a-fA-F]{40}$/.test(recipient) ||
        /^0x0{40}$/.test(recipient)
    )
        return null;
    const entries = Object.entries(raw.products);
    if (!entries.length || entries.length > 32) return null;
    const products: Storefront["products"] = {};
    for (const [id, item] of entries) {
        if (
            !/^[a-z][a-z0-9-]{0,31}$/.test(id) ||
            !record(item) ||
            typeof item.name !== "string" ||
            !item.name.trim() ||
            item.name.length > 40 ||
            /[\p{Cc}\p{Cf}]/u.test(item.name) ||
            typeof item.cents !== "number" ||
            !Number.isInteger(item.cents) ||
            item.cents < 1 ||
            item.cents > MAX_CENTS
        )
            return null;
        products[id] = { name: item.name.trim(), cents: item.cents };
    }
    return { recipient, products };
}

export function priceLabel(cents: number): string {
    return cents < 100 ? cents + "¢" : "$" + (cents / 100).toFixed(2);
}
