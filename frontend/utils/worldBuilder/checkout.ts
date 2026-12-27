import { randomBytes, randomUUID } from "crypto";
import { db } from "@utils/firebaseAdmin";
import {
    BASE_ID,
    BASE_USDC,
    CHAIN,
    OUSD,
    splitCredits,
    type CreditOrder,
} from "@features/world-builder/credits";
import { balances, readBalance, micros } from "./creditLedger";
import { checkoutTerms, walletAddress } from "./checkoutConfig";
import { verifyVisit } from "./visit";
import { paymentBlock, verifyCredit } from "./tempo";
import { verifyCreditWallet } from "./creditWallet";

type Stored = {
    owner: string;
    order: CreditOrder;
    state: "open" | "abandoned" | "paid";
};
const orders = (id: string) =>
    db.collection("worldBuilderCreditOrders").doc(id);
const payments = (hash: string) =>
    db.collection("worldBuilderCreditPayments").doc(hash.toLowerCase());

function owned(
    data: FirebaseFirestore.DocumentData,
    owner: string,
    id: string
) {
    if (!data || data.owner !== owner || data.order?.id !== id)
        throw new Error("Order unavailable.");
    return data as Stored;
}

export async function createOrder(
    owner: string,
    payer: string,
    cents: number,
    origin: string,
    ticket: string
) {
    const terms = checkoutTerms();
    if (!terms || terms.origin !== origin)
        throw new Error("Credit checkout is unavailable.");
    const sender = walletAddress(payer);
    if (sender === terms.recipient)
        throw new Error("Choose a wallet other than the merchant.");
    const split = splitCredits(cents);
    const ref = balances(owner);
    await verifyVisit(owner, ticket, true);
    // A plain USDC transfer has no order memo. Bind the paying account
    // through Privy before looking at receipts. A public tx hash is no login.
    await verifyCreditWallet(owner, sender);
    const startBlock = await paymentBlock(terms.rail);
    if (!Number.isSafeInteger(startBlock) || startBlock <= 0)
        throw new Error("Unable to confirm the Base network.");
    const order: CreditOrder = {
        ...terms,
        ...split,
        id: randomUUID(),
        payer: sender,
        cents,
        createdAt: Date.now(),
        startBlock,
        memo: "0x" + randomBytes(32).toString("hex"),
    };
    return db.runTransaction(async (tx) => {
        const balance = readBalance((await tx.get(ref)).data());
        if (balance.pending)
            throw new Error(
                "Review the existing order before starting another."
            );
        if (balance.lastOrderAt && order.createdAt - balance.lastOrderAt < 5000)
            throw new Error("Wait a moment before starting another order.");
        tx.set(ref, {
            ...balance,
            pending: order,
            lastOrderAt: order.createdAt,
        });
        tx.set(orders(order.id), { owner, order, state: "open" });
        return order;
    });
}

// Dismissing an uncertain popup cannot invalidate its on-chain payment.
// Keep recent orders handy and retain the original record for later claims.
export async function abandonOrder(owner: string, id: string) {
    const ref = balances(owner),
        ticket = orders(id);
    await db.runTransaction(async (tx) => {
        const stored = owned((await tx.get(ticket)).data(), owner, id);
        const balance = readBalance((await tx.get(ref)).data());
        if (stored.state !== "open" || balance.pending?.id !== id) return;
        const { pending, ...rest } = balance;
        tx.set(ref, {
            ...rest,
            recoverable: [pending, ...(rest.recoverable || [])].slice(0, 5),
        });
        tx.set(ticket, { ...stored, state: "abandoned" });
    });
}

export type Confirmation = {
    status: "pending" | "paid" | "failed";
    balanceMicros: number;
};

export async function confirmOrder(
    owner: string,
    id: string,
    hash?: string
): Promise<Confirmation> {
    const ticket = orders(id),
        ref = balances(owner);
    const original = owned((await ticket.get()).data(), owner, id);
    if (original.state === "paid")
        return {
            status: "paid",
            balanceMicros: readBalance((await ref.get()).data()).balanceMicros,
        };
    // No wallet return value, submitted hash or balance delta is proof.
    // Verify the immutable order, even if new orders have been switched off.
    const supplied = hash?.toLowerCase();
    const proof = await verifyCredit(
        original.order,
        supplied ?? original.order.hash
    );
    return db.runTransaction(async (tx) => {
        const stored = owned((await tx.get(ticket)).data(), owner, id);
        const balance = readBalance((await tx.get(ref)).data());
        const { balanceMicros } = balance;
        if (stored.state === "paid")
            return { status: "paid" as const, balanceMicros };
        const { order } = stored;
        if (proof.status !== "paid") {
            // Remember a submitted transaction for receipt checks across devices.
            if (
                supplied &&
                proof.status === "pending" &&
                stored.state === "open" &&
                balance.pending?.id === id &&
                order.hash !== supplied
            ) {
                const pending = { ...order, hash: supplied };
                tx.set(ticket, { ...stored, order: pending });
                tx.set(ref, { ...balance, pending });
            }
            return { status: proof.status, balanceMicros };
        }
        const payment = payments(proof.hash);
        if ((await tx.get(payment)).exists)
            throw new Error("This payment has already been applied.");
        // Honor the verified original quote across future pack and fee changes.
        const { creditMicros, feeMicros } = order;
        const funded = micros(balanceMicros + creditMicros);
        const next = {
            ...balance,
            balanceMicros: funded,
            recoverable: (balance.recoverable || []).filter((o) => o.id !== id),
        };
        if (next.pending?.id === id) delete next.pending;
        const paidAt = Date.now();
        tx.set(ref, next);
        tx.set(ticket, {
            ...stored,
            order: { ...order, hash: proof.hash },
            state: "paid",
            paidAt,
        });
        const base = order.rail === "base-usdc";
        tx.set(payment, {
            owner,
            orderId: id,
            chain: base ? BASE_ID : CHAIN,
            token: base ? BASE_USDC : OUSD,
            hash: proof.hash,
            block: proof.block,
            payer: order.payer,
            recipient: order.recipient,
            paidAt,
            grossMicros: order.cents * 10000,
            creditMicros,
            feeMicros,
        });
        return { status: "paid" as const, balanceMicros: funded };
    });
}
