import { randomBytes } from "crypto";
import { z } from "zod";
import { utils } from "ethers";
import {
    abi,
    signedBy,
    tokenId,
    type Offer,
    type Card,
    type Delivery,
} from "./postcard";
import type { deliveryFor } from "./identity";

const digest = z.string().regex(/^0x[\da-f]{64}$/);
const address = z.string().regex(/^0x[\da-f]{40}$/);
const session = { token: z.string().min(16).max(8192) };
export const requestSchema = z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("available") }),
    z.strictObject({ action: z.literal("verify"), ...session }),
    z.strictObject({
        action: z.literal("publish"),
        ...session,
        consent: z.literal(true),
        wallet: address,
        recipient: address,
        score: z.number().int().min(0).max(999999),
        cans: z.number().int().min(0).max(9999),
        png: z.string().min(64).max(4_000_000),
    }),
    z.strictObject({
        action: z.literal("collect"),
        ...session,
        nonce: digest,
        signature: z.string().regex(/^0x[\da-fA-F]{130}$/),
    }),
    z.strictObject({ action: z.literal("status"), ...session, nonce: digest }),
]);
export type Request = z.infer<typeof requestSchema>;
export type Entry = {
    subject: string;
    account: string;
    contract: string;
    card: Card;
    state: "ready" | "submitting" | "sent";
    hash?: string;
};
export type Store = {
    reserve(): Promise<void>;
    create(entry: Entry): Promise<void>;
    read(nonce: string): Promise<Entry>;
    claim(entry: Entry): Promise<boolean>;
    sent(entry: Entry, hash: string): Promise<void>;
};
type Context = {
    contract: string;
    account: string;
    verify(
        token: string
    ): Promise<{ subject: string; delivery: ReturnType<typeof deliveryFor> }>;
    store: Store;
    publish(png: string, offer: Offer): Promise<Pick<Card, "uri" | "photo">>;
    submit(card: Card, signature: string): Promise<string>;
    receipt(
        card: Card,
        hash: string
    ): Promise<"pending" | "confirmed" | "failed">;
};
export function validateEntry(
    e: Entry,
    account: string,
    contract: string,
    subject: string,
    delivery: Delivery
) {
    if (
        e.account !== account ||
        e.contract !== contract ||
        e.subject !== subject ||
        e.card.wallet !== delivery.wallet ||
        e.card.recipient !== delivery.recipient
    )
        throw Error("Identity changed");
}
export async function serve(
    ctx: Context,
    body: Exclude<Request, { action?: "available" }>
) {
    const { subject, delivery } = await ctx.verify(body.token);
    if (body.action === "verify") return delivery;
    if (delivery.needs !== "ready") throw Error("Wallet not ready");
    const { contract, store, account } = ctx;
    if (body.action === "publish") {
        const { wallet, recipient, score, cans, png } = body;
        if (wallet !== delivery.wallet || recipient !== delivery.recipient)
            throw Error("Confirmation changed");
        await store.reserve();
        const media = await ctx.publish(png, { score, cans });
        const card: Card = {
            wallet,
            recipient,
            score,
            cans,
            ...media,
            nonce: utils.hexlify(randomBytes(32)),
            deadline: Math.floor(Date.now() / 1000) + 480,
        };
        await store.create({
            contract,
            subject,
            account,
            card,
            state: "ready",
        });
        return { card };
    }
    const entry = await store.read(body.nonce);
    validateEntry(entry, account, contract, subject, delivery);
    const { card, state, hash } = entry;
    if (card.nonce !== body.nonce) throw Error("Wrong nonce");
    if (state === "sent" && hash) {
        const outcome = await ctx.receipt(card, hash);
        return { state: outcome, hash, id: tokenId(card) };
    }
    if (body.action === "status" || state !== "ready") return { state };
    if (
        card.deadline <= Date.now() / 1000 ||
        !signedBy(contract, card, body.signature)
    )
        throw Error("Invalid authorization");
    if (!(await store.claim(entry))) return { state: "submitting" };
    const submitted = await ctx.submit(card, body.signature);
    if (!/^0x[\da-fA-F]{64}$/.test(submitted)) throw Error("Missing hash");
    await store.sent(entry, submitted);
    return { state: "pending", hash: submitted, id: tokenId(card) };
}

// Require the exact receipt, including order and the intermediate wallet.
// The caller also checks ownerOf and tokenURI against the confirmed state.
export function checkTransfers(
    card: Card,
    contract: string,
    logs: { address: string; topics: string[]; data: string }[]
) {
    const events = logs
        .filter(
            (l) =>
                l.address.toLowerCase() === contract.toLowerCase() &&
                l.topics[0] === abi.getEventTopic("Transfer")
        )
        .map((l) => abi.parseLog(l).args);
    const path = ["0x" + "0".repeat(40), card.wallet];
    if (card.recipient !== card.wallet) path.push(card.recipient);
    return (
        events.length === path.length - 1 &&
        events.every(
            (e, i) =>
                e.from.toLowerCase() === path[i] &&
                e.to.toLowerCase() === path[i + 1] &&
                e.tokenId.eq(tokenId(card))
        )
    );
}
