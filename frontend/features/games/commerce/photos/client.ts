// The page's way to Oncyber's photo counter (endpoint.ts). Everything that
// comes back is checked, and nothing here can move money.
import { PHOTO_CENTS } from "../mainnet/terms";
import {
    isPhotoOrder,
    isPhotoStand,
    type PhotoOrder,
    type PhotoStand,
    type Round,
    type Sending,
} from "./photo";

const counter = "/api/commerce/photos";
/** As much as the counter takes. A print is about half of it. */
const LARGEST = 4_000_000;
const reasons = ["closed", "limit", "print", "order"];

async function ask(body?: object, init: RequestInit = {}) {
    const response = await fetch(counter, {
        mode: "same-origin",
        credentials: "same-origin",
        redirect: "error",
        cache: "no-store",
        ...(body && {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-OC-Photo": "1" },
            body: JSON.stringify(body),
        }),
        ...init,
    }).catch(() => {
        throw Error("network");
    });
    if (response.ok) return response;
    if (response.status === 403) throw Error("signin");
    const reason = await response
        .json()
        .then((answer) => answer?.reason)
        .catch(() => undefined);
    throw Error(reasons.includes(reason) ? reason : "network");
}

async function order(response: Response): Promise<PhotoOrder> {
    const answer = await response.json().catch(() => undefined);
    if (!isPhotoOrder(answer)) throw Error("network");
    return answer;
}

/** Whether photos can be minted right now, and what is still to be done. */
export async function photoStand(signal: AbortSignal): Promise<PhotoStand> {
    const answer = await (await ask(undefined, { signal })).json();
    // A page from before a new price must not promise the old one.
    if (!isPhotoStand(answer) || answer.cents !== PHOTO_CENTS)
        throw Error("network");
    return answer;
}

/** Finishes what others left behind. It needs nobody to be signed in. */
export async function tendPhotos(signal: AbortSignal) {
    await ask({ action: "tend" }, { signal });
}

/** Hands in the picture, a data address, for an order to pay. */
export async function orderPhoto(
    print: string,
    { score, cans }: Round,
    signal: AbortSignal
) {
    const png = print.slice(print.indexOf(",") + 1);
    if (!print.startsWith("data:image/png;base64,") || png.length > LARGEST)
        throw Error("print");
    return order(await ask({ action: "create", png, score, cans }, { signal }));
}

/**
 * How it is going. `sending` is the payment on its way, so that the server
 * looks after it from the moment it leaves, even if this page closes.
 */
export async function followPhoto(
    id: string,
    sending: Sending | undefined,
    signal: AbortSignal
) {
    const answer = await order(
        await ask(
            { action: "follow", order: id, ...(sending && { sending }) },
            { signal, keepalive: true }
        )
    );
    if (answer.order.toLowerCase() !== id.toLowerCase()) throw Error("network");
    return answer;
}
