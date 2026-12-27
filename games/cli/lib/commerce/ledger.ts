import { createHash } from "crypto";

// Server-only test credits. No private keys, chain calls or cash value.
// The adapter owns authentication, same-room proof and the trusted checkout.
// Run this whole operation in one serializable transaction (including reads).
export interface LedgerIO {
    get(key: string): Promise<unknown>;
    set(key: string, value: Record<string, unknown>): void;
}

export interface LedgerProduct {
    cents: number;
    name?: string;
    kind?: "consumable" | "permanent" | "collectible";
    giftable?: boolean;
    persistent?: boolean;
    collectible?: boolean;
    goalCents?: number;
}

export interface LedgerContext {
    account: string;
    game: string;
    release: string;
    now: number; // milliseconds, set by the server
    creator: string;
    products: Record<string, LedgerProduct>;
    splits?: { account: string; bps: number }[];
    peer?: string; // verified by the server for this particular order
    peerProof?: string; // one-use room proof id
    award?: { id: string; cents: number }; // verified for this player and game
    rewards?: { id: string; cap: number };
    goal?: { id: string; target: number };
    confirmed?: boolean; // trusted one-off consent for these exact terms
    frozen?: boolean; // platform emergency stop
}

export type LedgerAction =
    | "state"
    | "fund"
    | "buy"
    | "gift"
    | "give"
    | "collect"
    | "consume"
    | "send"
    | "tip"
    | "contribute"
    | "sponsor"
    | "claim"
    | "revoke"
    | "revokeAll"
    | "receiving"
    | "freeze"
    | "daily";

export interface LedgerInput {
    action: LedgerAction;
    id?: string; // required on mutations
    product?: string;
    cents?: number;
    limit?: number; // total opt-in cap, including the first purchase
    automatic?: boolean;
    enabled?: boolean;
}
export type LedgerReceipt = {
    id: string;
    game: string;
    action: LedgerAction;
    direction: "in" | "out" | "none";
    cents: number;
    product?: string;
    at: number;
};
export interface LedgerResult {
    balance: number;
    inventory: Record<string, number>;
    remaining: number;
    expiresAt: number;
    receiving: boolean;
    frozen: boolean;
    daily: number;
    spent: number;
    goal: number;
    pool: number;
    history: LedgerReceipt[];
    receipt?: LedgerReceipt;
    replayed?: boolean;
    funded: boolean;
}
export class LedgerError extends Error {
    readonly code: string;
    constructor(code: string) {
        super(code);
        this.code = code;
    }
}

export const TEST_CREDITS = 100;
export const MAX_DAILY = 10000;
export const MAX_GRANT = 100;
export const MAX_SEND = 100;
export const GRANT_MS = 15 * 60_000;
const DAY_MS = 86_400_000;
const HISTORY_LIMIT = 20;
const MAX_BPS = 10_000;
const MAX_POOL = 1_000_000;

function check(value: unknown, code = "invalid"): asserts value {
    if (!value) throw new LedgerError(code);
}
function amount(
    n: unknown,
    min = 0,
    max = Number.MAX_SAFE_INTEGER
): n is number {
    return Number.isSafeInteger(n) && Number(n) >= min && Number(n) <= max;
}
function text(id: unknown): id is string {
    return (
        typeof id === "string" &&
        id.length > 0 &&
        id.length <= 256 &&
        id.trim() === id &&
        !/[\p{Cc}\p{Cf}]/u.test(id)
    );
}
// EVM addresses have a checksummed display form and one identity. Provider
// user IDs, in contrast, must retain their exact case.
function accountKey(id: string) {
    check(text(id));
    return /^0x[a-f0-9]{40}$/i.test(id) ? id.toLowerCase() : id;
}

function normalize(ctx: LedgerContext): LedgerContext {
    check(object(ctx));
    check(
        ctx.splits === undefined ||
            (Array.isArray(ctx.splits) && ctx.splits.length <= 8)
    );
    return {
        ...ctx,
        account: accountKey(ctx.account),
        creator: accountKey(ctx.creator),
        peer: ctx.peer === undefined ? undefined : accountKey(ctx.peer),
        splits: ctx.splits?.map((s) => ({
            account: accountKey(s?.account),
            bps: s.bps,
        })),
    };
}

function productKey(id: unknown): id is string {
    return (
        typeof id === "string" &&
        /^[a-z][a-z0-9-]{0,31}$/.test(id) &&
        id !== "constructor"
    );
}
function object(value: unknown): value is Record<string, unknown> {
    return (
        !!value &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        [Object.prototype, null].includes(Object.getPrototypeOf(value))
    );
}
function hash(...values: unknown[]) {
    return createHash("sha256").update(JSON.stringify(values)).digest("hex");
}
function key(table: string, ...values: unknown[]) {
    return table + "_" + hash(...values);
}
function plus(a: number, b: number) {
    check(amount(a) && amount(b) && amount(a + b), "corrupt");
    return a + b;
}

const fields: Record<LedgerAction, string[]> = {
    state: [],
    fund: [],
    buy: ["product", "cents", "limit", "automatic"],
    gift: ["product", "cents"],
    give: ["product"],
    collect: ["product", "cents"],
    consume: ["product"],
    send: ["cents"],
    tip: ["cents"],
    contribute: ["product", "cents"],
    sponsor: ["cents"],
    claim: [],
    revoke: [],
    revokeAll: [],
    receiving: ["enabled"],
    freeze: ["enabled"],
    daily: ["cents"],
};

function validate(input: LedgerInput, ctx: LedgerContext) {
    check(
        object(input) &&
            typeof input.action === "string" &&
            Object.hasOwn(fields, input.action)
    );
    const op = input.action;
    const allowed = fields[op];
    check(
        Object.keys(input).every(
            (k) => k === "action" || k === "id" || allowed.includes(k)
        )
    );
    check(
        op === "state"
            ? input.id === undefined || text(input.id)
            : text(input.id)
    );
    if (allowed.includes("product")) check(productKey(input.product));
    if (allowed.includes("enabled")) check(typeof input.enabled === "boolean");
    if (input.automatic !== undefined)
        check(typeof input.automatic === "boolean");
    if (input.cents !== undefined) check(amount(input.cents));
    if (input.limit !== undefined)
        check(!input.automatic && amount(input.limit, 1, MAX_GRANT));
    if (op !== "state" && op !== "claim" && !input.automatic)
        check(ctx.confirmed === true, "unconfirmed");
    if (op === "gift" || op === "give" || op === "send" || op === "tip")
        check(text(ctx.peer) && ctx.peer !== ctx.account, "peer");
    if (op === "send" || op === "tip") check(amount(input.cents, 1, MAX_SEND));
    if (op === "daily") check(amount(input.cents, 0, MAX_DAILY));
    if (op === "sponsor")
        check(
            ctx.account === ctx.creator && amount(input.cents, 1, MAX_DAILY),
            "pool"
        );
    if (op === "claim")
        check(
            text(ctx.award?.id) && amount(ctx.award?.cents, 1, MAX_POOL),
            "claimed"
        );
}

function catalog(ctx: LedgerContext) {
    check(text(ctx.game) && text(ctx.release));
    check(
        amount(ctx.now, 0, Number.MAX_SAFE_INTEGER - GRANT_MS) &&
            object(ctx.products)
    );
    const ids = Object.keys(ctx.products).sort();
    check(ids.length <= 32);
    const terms = ids.map((id) => {
        const p = ctx.products[id];
        check(productKey(id) && object(p) && amount(p.cents, 1, 100));
        check(p.name === undefined || text(p.name));
        check(
            p.kind === undefined ||
                ["consumable", "permanent", "collectible"].includes(p.kind)
        );
        for (const flag of [p.persistent, p.collectible, p.giftable])
            check(flag === undefined || typeof flag === "boolean");
        if (p.goalCents !== undefined)
            check(
                amount(p.goalCents, p.cents, MAX_POOL) &&
                    p.goalCents % p.cents === 0 &&
                    !p.kind &&
                    !p.giftable &&
                    !p.persistent &&
                    !p.collectible
            );
        return [
            id,
            p.cents,
            p.name,
            p.kind,
            p.persistent,
            p.collectible,
            p.giftable,
            p.goalCents,
        ];
    });
    const shares = new Map<string, number>();
    let rest = MAX_BPS;
    for (const { account, bps } of ctx.splits ?? []) {
        check(text(account) && !shares.has(account) && amount(bps, 1, rest));
        rest -= bps;
        shares.set(account, bps);
    }
    if (rest) shares.set(ctx.creator, (shares.get(ctx.creator) ?? 0) + rest);
    const payees = [...shares].sort(([a], [b]) =>
        a < b ? -1 : a === b ? 0 : 1
    );
    const payout = hash(ctx.game, ctx.creator, payees);
    const goal = ctx.goal;
    if (goal) {
        check(productKey(goal.id) && Object.hasOwn(ctx.products, goal.id));
        const p = ctx.products[goal.id];
        check(
            amount(goal.target, p.cents, MAX_POOL) &&
                goal.target % p.cents === 0 &&
                (!p.goalCents || goal.target === p.goalCents) &&
                !p.kind &&
                !p.giftable &&
                !p.collectible &&
                !p.persistent
        );
    }
    if (ctx.rewards)
        check(text(ctx.rewards.id) && amount(ctx.rewards.cap, 1, MAX_POOL));
    const scope = hash(payout, ctx.release, terms, goal?.id, goal?.target);
    return { scope, payout, payees };
}

type Account = {
    balance: number;
    funded: boolean;
    receiving: boolean;
    frozen: boolean;
    epoch: number;
    daily: number;
    spent: number;
    day: number;
    history: LedgerReceipt[];
};
type Grant = {
    scope: string;
    epoch: number;
    expiresAt: number;
    remaining: number;
};
type Holding = { kind: NonNullable<LedgerProduct["kind"]>; quantity: number };
type Bag = Record<string, Holding>;
type Order = { fingerprint: string; receipt: LedgerReceipt };

async function read<T extends object>(
    io: LedgerIO,
    key: string,
    initial: T
): Promise<T> {
    const value = await io.get(key);
    if (value == null) return initial;
    check(object(value), "corrupt");
    return { ...value } as T;
}
async function readAccount(
    io: LedgerIO,
    id: string,
    day: number
): Promise<Account> {
    const a = await read<Account>(io, key("account", id), {
        balance: 0,
        funded: false,
        receiving: false,
        frozen: false,
        epoch: 0,
        daily: TEST_CREDITS,
        spent: 0,
        day,
        history: [],
    });
    check(
        amount(a.balance) &&
            amount(a.day) &&
            amount(a.spent, 0, MAX_DAILY) &&
            amount(a.daily, 0, MAX_DAILY) &&
            amount(a.epoch) &&
            [a.funded, a.receiving, a.frozen].every(
                (v) => typeof v === "boolean"
            ) &&
            Array.isArray(a.history) &&
            a.history.length <= HISTORY_LIMIT,
        "corrupt"
    );
    if (day > a.day) {
        a.spent = 0;
        a.day = day;
    }
    return a;
}
async function readBag(io: LedgerIO, game: string, account: string) {
    const bag = await read<Bag>(io, key("bag", game, account), {});
    for (const [id, holding] of Object.entries(bag))
        check(
            productKey(id) &&
                object(holding) &&
                ["permanent", "consumable", "collectible"].includes(
                    holding.kind
                ) &&
                amount(
                    holding.quantity,
                    1,
                    holding.kind === "consumable" ? Number.MAX_SAFE_INTEGER : 1
                ),
            "corrupt"
        );
    return bag;
}

function change(bag: Bag, id: string, item: LedgerProduct, delta: 1 | -1) {
    const kind = item.collectible
        ? "collectible"
        : item.persistent
        ? "permanent"
        : item.kind ?? "consumable";
    const current = bag[id];
    check(!current || current.kind === kind, "unavailable");
    if (delta === 1) {
        check(!current || kind === "consumable", "owned");
        check(current || Object.keys(bag).length < 512, "unavailable");
        bag[id] = { kind, quantity: plus(current?.quantity ?? 0, 1) };
    } else {
        check(current, "unavailable");
        if (current.quantity === 1) delete bag[id];
        else bag[id] = { kind, quantity: current.quantity - 1 };
    }
}

// Round in whole test credits while carrying fractional entitlements between
// orders. A 2% collaborator still receives their share of one-cent purchases.
function apportion(cents: number, payees: [string, number][], carry: number[]) {
    check(
        Array.isArray(carry) &&
            carry.length === payees.length &&
            carry.every((c) =>
                amount(c, -MAX_BPS * payees.length, MAX_BPS * payees.length)
            ) &&
            carry.reduce((a, b) => a + b, 0) === 0,
        "corrupt"
    );
    const credits = payees.map(() => 0);
    const next = [...carry];
    for (let i = 0; i < cents; i++) {
        let winner = 0;
        for (let j = 0; j < payees.length; j++) {
            next[j] += payees[j][1];
            if (next[j] > next[winner]) winner = j;
        }
        next[winner] -= MAX_BPS;
        credits[winner]++;
    }
    return { credits, carry: next };
}

function remember(account: Account, receipt: LedgerReceipt) {
    account.history = [receipt, ...account.history.slice(0, HISTORY_LIMIT - 1)];
}

export async function transact(
    io: LedgerIO,
    ctx: LedgerContext,
    input: LedgerInput
): Promise<LedgerResult> {
    ctx = normalize(ctx);
    validate(input, ctx);
    const { scope, payout, payees } = catalog(ctx);
    const { game, account, peer, now, rewards } = ctx;
    const { action: op, product } = input;
    const item = product ? ctx.products[product] : undefined;
    if (product) {
        check(Object.hasOwn(ctx.products, product), "unavailable");
        check(input.cents === undefined || input.cents === item.cents, "price");
    }
    const goalId =
        ctx.goal?.id ??
        (item?.goalCents
            ? product
            : Object.keys(ctx.products).find(
                  (id) => ctx.products[id].goalCents
              ));
    const target =
        ctx.goal?.target ??
        (goalId ? ctx.products[goalId]?.goalCents : undefined);
    const day = Math.floor(now / DAY_MS);
    const grantKey = key("grant", account, game);
    const poolKey = key("pool", game, ctx.creator, rewards?.id);
    const goalKey = key("goal", game, goalId, payout, target);
    const receiptId = hash("order", account, input.id);
    const orderKey = "order_" + receiptId;
    const fingerprint = hash(
        scope,
        op,
        product,
        input.cents,
        input.limit,
        input.automatic,
        input.enabled,
        peer,
        op === "claim" ? ctx.award?.id : null,
        op === "claim" ? ctx.award?.cents : null,
        rewards?.id,
        rewards?.cap
    );
    const expired = { scope, epoch: 0, remaining: 0, expiresAt: 0 };
    const [user, bag, prior, goal, pool, existing] = await Promise.all([
        readAccount(io, account, day),
        readBag(io, game, account),
        read<Grant>(io, grantKey, expired),
        goalId ? read(io, goalKey, { target, payout, total: 0 }) : null,
        rewards
            ? read(io, poolKey, { cap: rewards.cap, issued: 0, funded: 0 })
            : null,
        op === "state" ? undefined : io.get(orderKey),
    ]);
    if (goal)
        check(
            goal.target === target &&
                goal.payout === payout &&
                amount(goal.total, 0, target),
            "goal"
        );
    if (pool)
        check(
            pool.cap === rewards.cap &&
                amount(pool.funded, 0, pool.cap) &&
                amount(pool.issued, 0, pool.funded),
            "pool"
        );
    check(
        amount(prior.remaining, 0, MAX_GRANT) &&
            amount(prior.expiresAt) &&
            amount(prior.epoch),
        "corrupt"
    );
    let grant =
        prior.scope === scope &&
        prior.epoch === user.epoch &&
        prior.expiresAt > now &&
        !ctx.frozen &&
        !user.frozen &&
        prior.remaining > 0
            ? prior
            : expired;
    function result(receipt?: LedgerReceipt, replayed = false): LedgerResult {
        const inventory = Object.fromEntries(
            Object.entries(bag)
                .filter(([id]) => Object.hasOwn(ctx.products, id))
                .map(([id, v]) => [id, v.quantity])
        );
        return {
            balance: user.balance,
            inventory,
            receiving: user.receiving,
            frozen: !!ctx.frozen || user.frozen,
            daily: user.daily,
            spent: user.spent,
            remaining: grant.remaining,
            expiresAt: grant.remaining ? grant.expiresAt : 0,
            funded: user.funded,
            goal: goal?.total ?? 0,
            pool: pool ? pool.funded - pool.issued : 0,
            history: user.history,
            ...(receipt && { receipt, replayed }),
        };
    }
    if (op === "state") return result();
    // Return the original receipt and today's state, never a second delivery.
    if (existing != null) {
        check(
            object(existing) && existing.fingerprint === fingerprint,
            "duplicate"
        );
        const { receipt } = existing as Order;
        check(
            receipt?.id === receiptId &&
                receipt?.action === op &&
                receipt?.game === game,
            "corrupt"
        );
        return result(receipt, true);
    }

    const settings = [
        "revoke",
        "revokeAll",
        "freeze",
        "receiving",
        "daily",
    ].includes(op);
    check(settings || (!user.frozen && !ctx.frozen), "frozen");
    check(settings || user.day === day, "stale");
    // Defer writes until every read and validation succeeded. Keep a single
    // mutable copy if a buyer, recipient and payout account overlap.
    const writes = new Map<string, Record<string, unknown>>();
    const accounts = new Map([[account, user]]);
    async function open(id: string) {
        if (!accounts.has(id)) accounts.set(id, await readAccount(io, id, day));
        return accounts.get(id)!;
    }
    const order = {
        id: receiptId,
        action: op,
        at: now,
        game,
        ...(product && { product }),
    };
    let receipt: LedgerReceipt = { ...order, cents: 0, direction: "none" };
    function debit(cents: number) {
        check(amount(cents, 1, MAX_DAILY));
        check(cents <= user.balance, "funds");
        check(user.spent + cents <= user.daily, "daily");
        user.balance -= cents;
        user.spent += cents;
        receipt = { ...order, direction: "out", cents };
    }
    function credit(cents: number) {
        user.balance = plus(user.balance, cents);
        receipt = { ...order, direction: "in", cents };
    }
    function incoming(id: string, receiver: Account, cents: number) {
        receiver.balance = plus(receiver.balance, cents);
        remember(receiver, {
            ...order,
            id: hash(receiptId, "in", id, cents),
            direction: "in",
            cents,
        });
    }
    async function distribute(cents: number) {
        const carryKey = key("splits", payout);
        const carry =
            payees.length === 1
                ? [0]
                : (await read(io, carryKey, { carry: payees.map(() => 0) }))
                      .carry;
        const shares = apportion(cents, payees, carry);
        if (payees.length > 1) writes.set(carryKey, { carry: shares.carry });
        for (const [i, [id]] of payees.entries()) {
            const share = shares.credits[i];
            if (share) incoming(id, await open(id), share);
        }
    }
    function revokeAll() {
        user.epoch = plus(user.epoch, 1);
        grant = expired;
    }

    if (op === "freeze") {
        user.frozen = input.enabled!;
        if (user.frozen) revokeAll();
    } else if (op === "revokeAll") {
        revokeAll();
    } else if (op === "revoke") {
        grant = expired;
        writes.set(grantKey, grant);
    } else if (op === "receiving") {
        user.receiving = input.enabled!;
    } else if (op === "daily") {
        // Lowering a limit below today's spend immediately stops new debits.
        if (input.cents! < user.daily) revokeAll();
        user.daily = input.cents!;
    } else if (op === "fund") {
        check(!user.funded, "funded");
        user.funded = true;
        credit(TEST_CREDITS);
    } else if (op === "sponsor") {
        check(pool && input.cents! <= pool.cap - pool.funded, "pool");
        debit(input.cents!);
        pool.funded += input.cents!;
        writes.set(poolKey, pool);
    } else if (op === "claim") {
        const awardKey = key(
            "award",
            game,
            ctx.creator,
            rewards?.id,
            ctx.award.id
        );
        check((await io.get(awardKey)) == null, "claimed");
        check(pool && ctx.award.cents <= pool.funded - pool.issued, "pool");
        pool.issued += ctx.award.cents;
        credit(ctx.award.cents);
        writes.set(poolKey, pool);
        writes.set(awardKey, { receipt: receiptId });
    } else if (op === "contribute") {
        check(
            goal && product === goalId && item.cents <= target - goal.total,
            "goal"
        );
        debit(item.cents);
        goal.total += item.cents;
        writes.set(goalKey, goal);
        await distribute(item.cents);
    } else if (
        op === "send" ||
        op === "tip" ||
        op === "gift" ||
        op === "give"
    ) {
        if (ctx.peerProof !== undefined) {
            check(text(ctx.peerProof), "peer");
            const proofKey = key("pair", game, ctx.peerProof);
            check((await io.get(proofKey)) == null, "peer");
            writes.set(proofKey, { receipt: receiptId });
        }
        const receiver = await open(peer);
        check(receiver.receiving && !receiver.frozen, "peer");
        if (op === "send" || op === "tip") {
            debit(input.cents!);
            incoming(peer, receiver, input.cents!);
        } else {
            check(
                item.giftable && !item.goalCents && product !== goalId,
                "unavailable"
            );
            const recipientBag = await readBag(io, game, peer);
            change(recipientBag, product, item, 1);
            if (op === "gift") {
                debit(item.cents);
                await distribute(item.cents);
            } else {
                check(
                    !item.collectible && item.kind !== "collectible",
                    "unavailable"
                );
                change(bag, product, item, -1);
                writes.set(key("bag", game, account), bag);
                receipt.direction = "out";
            }
            writes.set(key("bag", game, peer), recipientBag);
            incoming(peer, receiver, 0);
        }
    } else {
        check(item && !item.goalCents && product !== goalId, "unavailable");
        if (op === "consume") {
            check(
                !item.persistent &&
                    !item.collectible &&
                    (!item.kind || item.kind === "consumable"),
                "unavailable"
            );
            change(bag, product, item, -1);
        } else {
            check(op === "buy" || op === "collect");
            const collectible = item.collectible || item.kind === "collectible";
            if (op === "collect") check(collectible, "unavailable");
            if (input.automatic) {
                check(!collectible && grant.remaining >= item.cents, "limit");
                grant = { ...grant, remaining: grant.remaining - item.cents };
                writes.set(grantKey, grant);
            } else if (input.limit !== undefined) {
                check(
                    !collectible &&
                        !grant.remaining &&
                        input.limit > item.cents &&
                        input.limit <= user.balance &&
                        input.limit <= user.daily - user.spent,
                    "limit"
                );
                grant = {
                    scope,
                    epoch: user.epoch,
                    expiresAt: now + GRANT_MS,
                    remaining: input.limit - item.cents,
                };
                writes.set(grantKey, grant);
            }
            change(bag, product, item, 1);
            debit(item.cents);
            await distribute(item.cents);
        }
        writes.set(key("bag", game, account), bag);
    }
    remember(user, receipt);
    for (const [id, a] of accounts) writes.set(key("account", id), a);
    writes.set(orderKey, { fingerprint, receipt });
    for (const [id, value] of writes) io.set(id, value);
    return result(receipt);
}
