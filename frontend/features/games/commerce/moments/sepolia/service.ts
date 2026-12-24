import { randomBytes } from "crypto";
import { z } from "zod";
import { utils } from "ethers";
import { abi, tokenId, type Offer, type Card, type Delivery } from "./postcard";
import type { deliveryFor } from "./identity";
import type { Starter, Player } from "./starter";

const digest = z.string().regex(/^0x[\da-f]{64}$/);
const address = z.string().regex(/^0x[\da-f]{40}$/);
const session = { token: z.string().min(16).max(8192) };
export const requestSchema = z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("available") }),
    z.strictObject({ action: z.literal("verify"), ...session }),
    z.strictObject({
        action: z.literal("game-wallet"),
        registerTips: z.literal(true).optional(),
        ...session,
    }),
    z.strictObject({
        action: z.literal("starter"),
        ...session,
        consent: z.literal(true),
        wallet: address,
        recipient: address,
        amount: z.string().regex(/^[1-9][0-9]{0,15}$/),
    }),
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
        action: z.literal("review"),
        ...session,
        nonce: digest,
    }),
    z.strictObject({
        action: z.literal("status"),
        ...session,
        nonce: digest,
        hash: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
    }),
]);
export type Request = z.infer<typeof requestSchema>;
export type Entry = {
    subject: string;
    account: string;
    contract: string;
    card: Card;
    signature: string;
    rate: string;
};
export type Store = {
    reserve(): Promise<void>;
    create(entry: Entry): Promise<void>;
    read(nonce: string): Promise<Entry>;
};
type Context = {
    funding?(person: Player, amount?: string): Promise<Starter>;
    contract: string;
    account: string;
    verify(
        token: string
    ): Promise<{ subject: string; delivery: ReturnType<typeof deliveryFor> }>;
    store: Store;
    publish(png: string, offer: Offer): Promise<Pick<Card, "uri" | "photo">>;
    quote(payer: string): Promise<{ rate: string; priceWei: string }>;
    authorize(card: Card): Promise<string>;
    estimate(card: Card, signature: string): Promise<string>;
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
    // Identity-only checkout. Never quote, fund or mint a postcard here.
    if (body.action === "game-wallet")
        return {
            account: ctx.account,
            needs: delivery.needs,
            wallet: delivery.needs === "ready" ? delivery.wallet : undefined,
        };
    if (body.action === "verify") {
        if (delivery.needs !== "ready" || !ctx.funding) return delivery;
        const starter = await ctx.funding({
            ...delivery,
            account: ctx.account,
            subject,
        });
        return { ...delivery, starter };
    }
    if (delivery.needs !== "ready") throw Error("Wallet not ready");
    const { contract, store, account } = ctx;
    if (body.action === "starter") {
        if (
            !ctx.funding ||
            body.wallet !== delivery.wallet ||
            body.recipient !== delivery.recipient
        )
            throw Error("Changed recipient");
        return ctx.funding({ ...delivery, account, subject }, body.amount);
    }
    if (body.action === "publish") {
        const { wallet, recipient, score, cans, png } = body;
        if (wallet !== delivery.wallet || recipient !== delivery.recipient)
            throw Error("Confirmation changed");
        const { rate, priceWei } = await ctx.quote(recipient);
        await store.reserve();
        const media = await ctx.publish(png, { score, cans });
        const card: Card = {
            wallet,
            recipient,
            score,
            cans,
            ...media,
            priceWei,
            nonce: utils.hexlify(randomBytes(32)),
            deadline: Math.floor(Date.now() / 1000) + 240,
        };
        const signature = await ctx.authorize(card);
        await store.create({
            contract,
            subject,
            account,
            card,
            signature,
            rate,
        });
        return { card, rate };
    }
    const entry = await store.read(body.nonce);
    validateEntry(entry, account, contract, subject, delivery);
    const { card, signature, rate } = entry;
    if (card.nonce !== body.nonce) throw Error("Wrong nonce");
    if (body.action === "status") {
        const state = await ctx.receipt(card, body.hash);
        return { state, hash: body.hash, id: tokenId(card) };
    }
    if (card.deadline <= Date.now() / 1000 + 20) throw Error("Expired quote");
    const gasWei = await ctx.estimate(card, signature);
    return { card, rate, signature, gasWei };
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
