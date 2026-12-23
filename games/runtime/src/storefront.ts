/** Shared by the CLI, publisher, page and game. Prices are whole US cents. */
export interface Storefront {
    /** Legacy test-token pilot only. Social commerce resolves the publisher on the host. */
    recipient?: string;
    products: Record<string, StoreProduct>;
}
export interface StoreProduct {
    name: string;
    cents: number;
    /** Relative to the release's index.html. Absent on older releases. */
    image?: string;
    giftable?: boolean;
    persistent?: boolean;
    collectible?: boolean;
    goalCents?: number;
}
/** A new game.json must supply the art even when an older visit did not. */
export interface DeclaredStorefront extends Storefront {
    products: Record<string, StoreProduct & { image: string }>;
}

export const MAX_CENTS = 100;
const record = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === "object" && !Array.isArray(value);

/** Only passive, local image files that the release host can serve. */
export function isProductImage(value: unknown): value is string {
    if (
        typeof value !== "string" ||
        value.length > 200 ||
        !/\.(png|jpe?g|webp)$/i.test(value) ||
        value.toLowerCase() === "thumbnail.jpg" ||
        value.includes("..")
    )
        return false;
    const parts = value.split("/");
    return (
        parts.length <= 12 &&
        parts.every(
            (part) =>
                /^[a-zA-Z0-9_][a-zA-Z0-9._@+~-]*$/.test(part) &&
                !part.endsWith(".")
        )
    );
}

export type StorefrontFiles = readonly { path: string; bytes: number }[];

/** New manifests require an image for every item, including shared goals. */
export function parseStorefront(
    raw: unknown,
    {
        files,
        allowLegacyImages = false,
    }: {
        files?: StorefrontFiles;
        allowLegacyImages?: boolean;
    } = {}
) {
    const invalid = (path: string, reason: string) => ({
        shop: null,
        problem: { path, message: path + " " + reason },
    });
    if (!record(raw)) return invalid("commerce", "must be an object");
    if (!record(raw.products))
        return invalid(
            "commerce.products",
            "must be an object keyed by product id"
        );
    const { recipient } = raw;
    if (
        recipient !== undefined &&
        (typeof recipient !== "string" ||
            !/^0x[0-9a-fA-F]{40}$/.test(recipient) ||
            /^0x0{40}$/.test(recipient))
    )
        return invalid(
            "commerce.recipient",
            "must be a nonzero 0x address with 40 hex digits"
        );
    const entries = Object.entries(raw.products);
    if (!entries.length || entries.length > 32)
        return invalid("commerce.products", "must contain 1–32 products");
    const products: Storefront["products"] = {};
    let goalSeen = false;
    for (const [id, item] of entries) {
        if (id === "constructor")
            return invalid("commerce.products", "constructor is reserved");
        if (!/^[a-z][a-z0-9-]{0,31}$/.test(id))
            return invalid(
                "commerce.products",
                "ids must start with a lowercase letter and contain 1–32 lowercase letters, digits or dashes"
            );
        const path = "commerce.products." + id;
        if (!record(item))
            return invalid(path, "must be an object with name and cents");
        if (
            typeof item.name !== "string" ||
            !item.name.trim() ||
            item.name.length > 40 ||
            /[\p{Cc}\p{Cf}]/u.test(item.name)
        )
            return invalid(
                path + ".name",
                "must be nonblank, at most 40 characters, without control or formatting characters"
            );
        if (
            typeof item.cents !== "number" ||
            !Number.isInteger(item.cents) ||
            item.cents < 1 ||
            item.cents > MAX_CENTS
        )
            return invalid(
                path + ".cents",
                "must be a whole number from 1 to " + MAX_CENTS
            );
        const entry: StoreProduct = {
            name: item.name.trim(),
            cents: item.cents,
        };
        if (!allowLegacyImages || item.image !== undefined) {
            if (!isProductImage(item.image))
                return invalid(
                    path + ".image",
                    "must be a release-relative PNG, JPEG or WebP path, such as images/drink.webp"
                );
            if (
                files &&
                !files.some((f) => f.path === item.image && f.bytes > 0)
            )
                return invalid(
                    path + ".image",
                    `references a missing or empty file in the build: ${item.image}`
                );
            entry.image = item.image;
        }
        for (const flag of ["giftable", "persistent", "collectible"] as const) {
            if (item[flag] === undefined) continue;
            if (typeof item[flag] !== "boolean")
                return invalid(path + "." + flag, "must be a boolean");
            entry[flag] = item[flag];
        }
        if (item.goalCents !== undefined) {
            const goal = item.goalCents;
            if (
                typeof goal !== "number" ||
                !Number.isInteger(goal) ||
                goal < entry.cents ||
                goal > 1_000_000 ||
                goal % entry.cents !== 0
            )
                return invalid(
                    path + ".goalCents",
                    "must be a positive multiple of cents up to 1000000"
                );
            if (entry.giftable || entry.persistent || entry.collectible)
                return invalid(path, "a shared goal cannot also be an item");
            if (goalSeen)
                return invalid(
                    path,
                    "only one shared goal is supported per game"
                );
            goalSeen = true;
            entry.goalCents = goal;
        }
        products[id] = entry;
    }
    const shop: Storefront = { products };
    if (typeof recipient === "string") shop.recipient = recipient;
    return { shop, problem: null };
}

export function readStorefront(raw: unknown): Storefront | null {
    return parseStorefront(raw, { allowLegacyImages: true }).shop;
}

export function priceLabel(cents: number): string {
    return cents < 100 ? cents + "¢" : "$" + (cents / 100).toFixed(2);
}
