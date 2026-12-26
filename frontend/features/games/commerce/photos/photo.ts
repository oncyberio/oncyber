// A photo from the shooting gallery that becomes an NFT on Ethereum. The
// visitor pays once, from the same balance as a drink, and Oncyber mints the
// photo into their wallet. Shared by the page and the server.
import { address, hash } from "../mainnet/terms";

/** What the round came to. The game reports it, so it is only a caption. */
export type Round = { score: number; cans: number };

export type PhotoOrder = {
    /** The order's own number. The payment carries it, so it can be found. */
    order: string;
    /** `minted` as soon as the photo is in the wallet. */
    state: "open" | "paid" | "minted";
    /** In seconds. After this the page asks for a new order instead. */
    expires: number;
    /** A payment was sent, and nobody can tell yet how it ended. */
    sending?: true;
    /** Where the photo goes, when it isn't the wallet that pays. */
    to?: string;
    collection?: string;
    token?: string;
};

/** The payment that the page signed, named to the server as it is sent. */
export type Sending = { transaction: string; expires: number };

/** What the page has to know before the game may offer it. */
export type PhotoStand = {
    ready: boolean;
    cents: number;
    /** Oncyber's wallet that mints, and what it still needs ETH for. */
    minter: string;
    collection?: string;
    /** An order somebody paid for is waiting, or the collection itself. */
    waiting: boolean;
};

/** How long an order can be paid for once it was made. */
export const ORDER_LIFETIME = 15 * 60;

const token = (value: unknown) =>
    typeof value === "string" && /^[1-9]\d{0,19}$/.test(value);

export function isPhotoOrder(value: unknown): value is PhotoOrder {
    const row = value as PhotoOrder;
    return (
        !!row &&
        typeof row === "object" &&
        hash(row.order) &&
        ["open", "paid", "minted"].includes(row.state) &&
        Number.isSafeInteger(row.expires) &&
        (row.sending === undefined || row.sending === true) &&
        (row.to === undefined || address(row.to)) &&
        (row.state === "minted"
            ? address(row.collection) && token(row.token)
            : row.token === undefined)
    );
}

export function isPhotoStand(value: unknown): value is PhotoStand {
    const stand = value as PhotoStand;
    return (
        !!stand &&
        typeof stand === "object" &&
        typeof stand.ready === "boolean" &&
        typeof stand.waiting === "boolean" &&
        Number.isSafeInteger(stand.cents) &&
        address(stand.minter) &&
        (stand.collection === undefined
            ? !stand.ready
            : address(stand.collection))
    );
}

/** Where anyone can look at it. */
export const photoPage = (collection: string, id: string) =>
    `https://opensea.io/item/ethereum/${collection.toLowerCase()}/${id}`;
