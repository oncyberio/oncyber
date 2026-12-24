// Server-only. All authority, including identity, catalog and time, comes from
// the host. Neither the SDK nor the room can issue a browser payment grant.
import { tipKey, canonicalAccount } from "./tipKey";
import { createHash, randomUUID } from "crypto";
import { z } from "zod";
import {
    LedgerError,
    transact,
    type LedgerContext,
    type LedgerIO,
    type LedgerInput,
} from "./ledger";
import { verifyRoomProof, type RoomProof } from "./roomProof";
import { goalOf, type Products } from "./catalog";

const product = z.string().regex(/^[a-z][a-z0-9-]{0,31}$/);
const cents = z.number().int().min(1).max(100);
const proof = z.string().min(20).max(2048);
const id = z.string().uuid();
const requestFields = {
    game: z.string().regex(/^[a-z0-9][a-z0-9-]{2,40}$/),
    release: z.string().regex(/^[a-f0-9]{16}$/),
    branch: z.boolean(),
};
const input = z.discriminatedUnion("action", [
    z.strictObject({
        action: z.literal("buy"),
        product,
        cents,
        limit: cents.optional(),
    }),
    z.strictObject({
        action: z.enum(["gift", "collect", "contribute"]),
        product,
        cents,
    }),
    z.strictObject({ action: z.enum(["give", "consume"]), product }),
    z.strictObject({
        action: z.enum(["tip", "send", "sponsor", "tempo"]),
        cents,
    }),
    z.strictObject({
        action: z.literal("daily"),
        cents: z.number().int().min(0).max(10000),
    }),
    z.strictObject({
        action: z.enum(["freeze", "receiving"]),
        enabled: z.boolean(),
    }),
    z.strictObject({ action: z.enum(["fund", "revoke", "revokeAll"]) }),
]);
export const socialRequest = z.discriminatedUnion("stage", [
    z.strictObject({ ...requestFields, stage: z.literal("state") }),
    z.strictObject({ ...requestFields, stage: z.literal("peer"), proof }),
    z.strictObject({
        ...requestFields,
        stage: z.literal("quote"),
        input,
        proof: proof.optional(),
    }),
    z.strictObject({
        ...requestFields,
        stage: z.literal("confirm"),
        ticket: id,
        proof: proof.optional(),
    }),
    z.strictObject({
        ...requestFields,
        stage: z.literal("automatic"),
        id,
        product,
        cents,
    }),
    z.strictObject({
        ...requestFields,
        stage: z.literal("record"),
        ticket: id,
        hash: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
    }),
    z.strictObject({ ...requestFields, stage: z.literal("claim"), proof }),
]);
export type SocialRequest = z.infer<typeof socialRequest>;
export interface HostContext {
    account: string;
    creator: string;
    game: string;
    release: string;
    roomGame: string;
    now: number;
    products: Products;
    tempo?: boolean;
    splits?: LedgerContext["splits"];
    rewards?: LedgerContext["rewards"];
}
export type SocialIO = LedgerIO & {
    name(account: string): Promise<string | undefined>;
};
const hash = (value: unknown) =>
    createHash("sha256").update(JSON.stringify(value)).digest("hex");
function requireIt(condition: unknown, code = "invalid"): asserts condition {
    if (!condition) throw new LedgerError(code);
}
type Pair = Pick<RoomProof, "room" | "session" | "target" | "recipient">;
type Transfer = {
    sender: string;
    recipient: string;
    cents: number;
    id: string;
};
type Quote = {
    transfer?: Transfer;
    id: string;
    terms: string;
    expires: number;
    input: LedgerInput | { action: "tempo"; cents: number };
    pair?: Pair;
    peerLabel?: string;
    firstProof?: string;
};
const needsPeer = (action: string) =>
    ["give", "gift", "send", "tip", "tempo"].includes(action);
const privateId = (account: string, game: string) =>
    hash([account, game]).slice(0, 8);
function display(name: string | undefined, account: string, game: string) {
    const alias =
        typeof name === "string" && /^[a-z0-9._-]{1,32}$/i.test(name)
            ? "@" + name
            : "Player";
    return alias + " · " + privateId(account, game);
}
function pairFrom(r: RoomProof): Pair {
    return {
        room: r.room,
        session: r.session,
        target: r.target,
        recipient: r.recipient,
    };
}
export async function serveSocial(
    io: SocialIO,
    ctx: HostContext,
    request: SocialRequest
) {
    const {
        account,
        game,
        creator,
        release,
        products,
        now,
        roomGame,
        rewards,
        splits,
    } = ctx;
    requireIt(
        request.game === game && request.release === release,
        "unavailable"
    );
    const terms = hash([
        roomGame,
        release,
        Object.keys(products)
            .sort()
            .map((id) => [id, Object.entries(products[id]).sort()]),
        creator,
        splits,
        rewards,
    ]);
    // A new release or edited terms invalidate every outstanding grant and quote.
    const context: LedgerContext = {
        account,
        game,
        creator,
        products,
        now,
        release: terms,
        goal: goalOf(products),
        rewards,
        splits,
    };
    const ticketKey = "intent_" + hash(account);
    const meterKey = "meter_" + hash(account);
    const meter = (await io.get(meterKey)) as
        | { start: number; n: number }
        | undefined;
    const bucket =
        meter && meter.start > now - 60000 ? meter : { start: now, n: 0 };
    requireIt(bucket.n < 60, "limited");
    const metered = <T>(out: T) => {
        io.set(meterKey, { start: bucket.start, n: bucket.n + 1 });
        return out;
    };
    const readTip = async (user: string) => {
        const entry = (await io.get(tipKey(user))) as
            | { at: number; address: string }
            | undefined;
        requireIt(
            entry &&
                Number.isSafeInteger(entry.at) &&
                entry.at <= now &&
                entry.at > now - 86400000 &&
                !/^0x0{40}$/i.test(entry.address) &&
                /^0x[0-9a-f]{40}$/i.test(entry.address),
            "wallet"
        );
        return entry.address;
    };
    if (request.stage === "record") {
        const key = "dispatch_" + hash([account, request.ticket]);
        const sent = (await io.get(key)) as
            | (Transfer & { game: string; hash?: string })
            | undefined;
        requireIt(sent && sent.game === game && !sent.hash, "duplicate");
        const { verifyTestTip } = await import("./tempoPeer");
        requireIt(
            await verifyTestTip(
                request.hash,
                sent.sender,
                sent.recipient,
                sent.cents,
                sent.id
            ),
            "unavailable"
        );
        io.set(key, { ...sent, hash: request.hash });
        return metered({ recorded: true });
    }
    const receipt = async (op: LedgerInput) => {
        const state = await transact(io, context, op);
        return metered({
            state,
            tempo: !!ctx.tempo,
            canSponsor: !!rewards && account === creator,
            challenge: !!rewards,
            playerRef: privateId(account, game),
        });
    };
    if (request.stage === "state") return receipt({ action: "state" });
    if (request.stage === "automatic")
        return receipt({
            action: "buy",
            automatic: true,
            id: request.id,
            product: request.product,
            cents: request.cents,
        });
    if (request.stage === "claim") {
        const win = verifyRoomProof(
            request.proof,
            account,
            roomGame,
            "reward",
            now
        );
        requireIt(win?.kind === "reward" && rewards, "unavailable");
        const awardKey =
            "winner_" + hash([game, account, Math.floor(now / 86400000)]);
        requireIt(!(await io.get(awardKey)), "claimed");
        context.award = { id: win.id, cents: 10 };
        const result = await receipt({ action: "claim", id: win.id });
        io.set(awardKey, { at: now });
        return result;
    }
    const peer = request.proof
        ? verifyRoomProof(request.proof, account, roomGame, "pair", now)
        : null;
    if (peer) peer.recipient = canonicalAccount(peer.recipient);
    if (request.proof) requireIt(peer?.kind === "pair", "peer");
    const peerLabel = peer
        ? display(await io.name(peer.recipient), peer.recipient, game)
        : undefined;
    if (request.stage === "peer") {
        requireIt(peer, "peer");
        return metered({ peerLabel });
    }
    if (request.stage === "quote") {
        const op = request.input;
        requireIt(needsPeer(op.action) === !!peer, "peer");
        if ("product" in op) {
            requireIt(Object.hasOwn(products, op.product), "unavailable");
            if (op.action === "buy")
                requireIt(!products[op.product].collectible);
            if ("cents" in op)
                requireIt(products[op.product].cents === op.cents, "changed");
        }
        const q: Quote = {
            id: randomUUID(),
            terms,
            expires: now + 45000,
            input: op as LedgerInput,
            ...(peer
                ? { pair: pairFrom(peer), peerLabel, firstProof: peer.id }
                : {}),
        };
        if (op.action === "tempo") {
            requireIt(ctx.tempo && peer, "unavailable");
            // Do not disclose a linked address before the recipient opts in.
            const receiver = await transact(
                io,
                { ...context, account: peer.recipient },
                { action: "state" }
            );
            requireIt(!receiver.frozen && receiver.receiving, "peer");
            q.transfer = {
                sender: await readTip(account),
                recipient: await readTip(peer.recipient),
                cents: op.cents,
                id: q.id,
            };
            requireIt(
                q.transfer.sender.toLowerCase() !==
                    q.transfer.recipient.toLowerCase(),
                "peer"
            );
        }
        io.set(ticketKey, q);
        return metered({
            ticket: q.id,
            expires: q.expires,
            peerLabel,
            destination: q.transfer?.recipient,
        });
    }
    const ticket = (await io.get(ticketKey)) as Quote | undefined;
    requireIt(
        ticket &&
            ticket.id === request.ticket &&
            ticket.terms === terms &&
            now < ticket.expires,
        "expired"
    );
    requireIt(!!ticket.pair === !!peer, "peer");
    if (peer) {
        const p = ticket.pair;
        requireIt(
            peer.issuedAt >= ticket.expires - 46000 &&
                peer.id !== ticket.firstProof &&
                p.recipient === peer.recipient &&
                p.session === peer.session &&
                p.target === peer.target &&
                p.room === peer.room &&
                peerLabel === ticket.peerLabel,
            "peer"
        );
        context.peer = peer.recipient;
        context.peerProof = peer.id;
    }
    if (ticket.input.action === "tempo") {
        const transfer = ticket.transfer;
        requireIt(
            ctx.tempo &&
                peer &&
                transfer &&
                transfer.sender === (await readTip(account)) &&
                transfer.recipient === (await readTip(peer.recipient)),
            "wallet"
        );
        const sender = await transact(io, context, { action: "state" });
        const target = await transact(
            io,
            {
                ...context,
                account: peer.recipient,
                peer: undefined,
                peerProof: undefined,
            },
            { action: "state" }
        );
        requireIt(!sender.frozen && !target.frozen && target.receiving, "peer");
        const key = "dispatch_" + hash([account, ticket.id]);
        const daily =
            "tempoDaily_" + hash([account, Math.floor(now / 86400000)]);
        const used = (await io.get(daily)) as { reserved: number } | undefined;
        const reserved = (used?.reserved || 0) + transfer.cents;
        requireIt(reserved <= Math.min(sender.daily, 100), "daily");
        const proofKey = "dispatchProof_" + hash(peer.id);
        requireIt(
            !(await io.get(key)) && !(await io.get(proofKey)),
            "duplicate"
        );
        io.set(daily, { reserved });
        io.set(key, { ...transfer, game, at: now });
        io.set(proofKey, { at: now });
        return metered({ transfer });
    }
    context.confirmed = true;
    return receipt({ ...ticket.input, id: ticket.id });
}
