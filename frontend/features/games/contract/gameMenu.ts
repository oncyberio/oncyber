export interface GameMenuItem {
    id: string;
    label: string;
    /** A second, quieter line under a picture. */
    note?: string;
    /** The item's picture; with one it is a card, not a row. */
    image?: ImageBitmap;
}

const UNPRINTABLE =
    /[<>\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/;
/** Plain text of at most `most` characters, or null. */
const plain = (value: unknown, most: number) => {
    if (typeof value !== "string" || UNPRINTABLE.test(value)) return null;
    const text = value.trim();
    return text && text.length <= most * 2 && Array.from(text).length <= most
        ? text
        : null;
};
/** Only pixels cross, never an address the page would have to load. */
const picture = (value: unknown) =>
    typeof ImageBitmap !== "undefined" &&
    value instanceof ImageBitmap &&
    value.width > 0 &&
    value.height > 0 &&
    value.width <= 2048 &&
    value.height <= 2048
        ? value
        : null;

// Reject the whole update on a malformed row. The acknowledgement should
// never cause a game to retire buttons the page did not actually accept.
export function readGameMenu(items: unknown): GameMenuItem[] | null {
    if (!Array.isArray(items) || items.length > 5) return null;
    const rows: GameMenuItem[] = [];
    for (const item of items) {
        if (!item || typeof item !== "object" || Array.isArray(item))
            return null;
        const { id } = item;
        const label = plain(item.label, 32);
        if (
            typeof id !== "string" ||
            !/^[a-z][a-z0-9-]{0,31}$/.test(id) ||
            rows.some((row) => row.id === id) ||
            !label
        )
            return null;
        // Text and pixels only. The page draws the item and handles clicks,
        // and an item whose picture is no good is still an item.
        const image = picture(item.image);
        const note = image && plain(item.note, 48);
        rows.push({
            id,
            label,
            ...(image && { image }),
            ...(note && { note }),
        });
    }
    return rows;
}
