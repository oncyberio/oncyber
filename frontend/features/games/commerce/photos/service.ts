// Server only. One photo, from the order to the visitor's wallet:
//
//   open ──(payment seen on Tempo)──> paid ──(photo in the collection)──> minted
//
// Every step looks at the chains, not at what a page says, and each can be
// taken again by whoever comes next. So nothing is lost when a page closes
// or a server stops, and nothing happens twice.
import { createHmac, hkdfSync, randomBytes, timingSafeEqual } from "crypto";
import { utils } from "ethers";
import { PHOTO_CENTS, address } from "../mainnet/terms";
import { COLLECTION, type MintingDesk } from "./desk";
import {
    creation,
    CREATION_GAS,
    highest,
    MINT_GAS,
    printing,
    type Ethereum,
} from "./ethereum";
import type { Payments } from "./payment";
import {
    ORDER_LIFETIME,
    type PhotoOrder,
    type PhotoStand,
    type Round,
    type Sending,
} from "./photo";
import type { OrderChange, OrderRow, OrderStore } from "./store";

type Context = {
    /** Known once it exists. A new secret must never start another one. */
    collection?: string;
    /** Whether one may be created while there is none. */
    mayCreate: boolean;
    secret: string;
    ethereum: Ethereum;
    payments: Payments;
    desk: MintingDesk;
    orders: OrderStore;
    /** Checks the print and keeps it with its description on IPFS. */
    keep(
        png: string,
        round: Round,
        at: number
    ): Promise<{ image: string; file: string }>;
    /** Keeps what the collection says about itself. */
    about(): Promise<string>;
    now?: () => number;
    wait?: (ms: number) => Promise<unknown>;
};

/** Minting a photo may cost Oncyber this much, in wei. Above that it waits. */
const DEAREST = 600_000_000_000_000n;
/** There has to be ETH for this many more photos before one is sold. */
const SPARE = 5n;
const standMs = 20_000;
const paymentMs = 12_000;
const lookMs = 400;
/** Whoever follows an order is left alone with it this long. */
const restMs = 20_000;
/** The newest blocks can still be replaced. After this long they aren't. */
const settledMs = 5 * 60_000;
/** By then an order has either been paid for or can't be any more. */
const closedMs = (ORDER_LIFETIME + 120) * 1000;

/** Its reason is for the page. Nothing else about a failure leaves here. */
export class Refusal extends Error {
    constructor(
        public readonly reason: "closed" | "limit" | "print" | "order"
    ) {
        super(reason);
    }
}

export function photoService({
    secret,
    ethereum,
    payments,
    desk,
    orders,
    keep,
    about,
    collection: known,
    mayCreate,
    now = Date.now,
    wait = (ms) => new Promise((done) => setTimeout(done, ms)),
}: Context) {
    const key = new Uint8Array(
        hkdfSync("sha256", secret, "oncyber/luna-photos", "order seal 1", 32)
    );
    // Whoever could write in the ledger still couldn't make an order.
    const seal = ({ order, account, to, image, file, at, block }: OrderRow) =>
        createHmac("sha256", key)
            .update(
                JSON.stringify([order, account, to, image, file, at, block])
            )
            .digest("hex");
    function genuine(row: OrderRow) {
        const bytes = new TextEncoder();
        const given = bytes.encode(row.seal ?? "");
        const right = bytes.encode(seal(row));
        return given.length === right.length && timingSafeEqual(given, right);
    }

    let found: string | undefined;
    /** The collection, if it exists. The minter makes nothing else first. */
    async function collection() {
        if (known || found) return known ?? found;
        for (const nonce of [0, 1, 2]) {
            const to = utils.getContractAddress({ from: desk.minter, nonce });
            if (await ethereum.exists(to)) return (found = to);
        }
    }

    async function look(): Promise<PhotoStand> {
        const [to, balance, fees, due] = await Promise.all([
            collection(),
            ethereum.balance(desk.minter),
            ethereum.fees(),
            orders.due(1),
        ]);
        const most = highest(fees);
        const funded = balance >= (to ? SPARE * MINT_GAS : CREATION_GAS) * most;
        return {
            // Discovery lets us finish existing orders. Only an explicit
            // collection or permission to create one opens new sales.
            ready:
                (mayCreate || !!known) &&
                !!to &&
                funded &&
                MINT_GAS * (fees.base + fees.tip) <= DEAREST &&
                (await ethereum.mayMint(to, desk.minter)),
            cents: PHOTO_CENTS,
            minter: desk.minter,
            ...(to && { collection: to }),
            waiting: to ? due.length > 0 : mayCreate && funded,
        };
    }
    let seen: { at: number; stand: Promise<PhotoStand> } | undefined;
    /** Everyone who walks into the park asks, so one answer does for many. */
    function stand(): Promise<PhotoStand> {
        if (seen && now() - seen.at < standMs) return seen.stand;
        const mine = (seen = { at: now(), stand: look() });
        mine.stand.catch(() => {
            if (seen === mine) seen = undefined;
        });
        return mine.stand;
    }

    async function view(row: OrderRow): Promise<PhotoOrder> {
        return {
            order: row.order,
            state: row.token ? "minted" : row.paid ? "paid" : "open",
            expires: Math.floor(row.at / 1000) + ORDER_LIFETIME,
            ...(row.sending && !row.paid && { sending: true }),
            ...(row.to && { to: row.to }),
            ...(row.token && {
                token: row.token,
                collection: await collection(),
            }),
        };
    }

    async function change(row: OrderRow, next: OrderChange) {
        await orders.change(row.order, next);
        return { ...row, ...next };
    }

    /** Looks for the payment, for as long as one can still be on its way. */
    async function payment(row: OrderRow, patience: number): Promise<OrderRow> {
        const { order, sending } = row;
        const until = now() + patience;
        const search = () => payments.search(order, row.block);
        while (sending) {
            const paid = await payments.sent(order, sending);
            if (paid) return change(row, { paid });
            // Turned down, or not taken in time. It may still have been in
            // the very block that ran it out, so the search comes last.
            if (
                paid === null ||
                (now() / 1000 > sending.expires &&
                    (await payments.over(sending.expires)))
            )
                break;
            if (now() >= until) return row;
            await wait(lookMs);
        }
        const paid = await search();
        if (paid) return change(row, { paid });
        const closed = row.at + closedMs;
        return change(row, {
            sending: null,
            next: now() >= closed ? null : closed,
        });
    }

    /** One step further, as far as the chains allow right now. */
    async function advance(row: OrderRow, patience = 0): Promise<OrderRow> {
        if (!row.paid) row = await payment(row, patience);
        if (!row.paid) return row;
        const to = await collection();
        if (!to) return row;
        const token = await ethereum.photoOf(to, row.order);
        if (token)
            return change(row, {
                token,
                // Seen for the second time, it is there to stay.
                next: row.token ? null : now() + settledMs,
            });
        if (row.token) row = await change(row, { token: null });
        const { order, paid } = row;
        const until = now() + patience;
        const job = async () => {
            // Asked again now that nobody else can be sending it, and with
            // a payment that Tempo itself still shows.
            if (await ethereum.photoOf(to, order)) return;
            const { transaction } = paid;
            const real = await payments.sent(order, {
                transaction,
                expires: 0,
            });
            if (!real) throw Error("payment");
            return printing(to, order, row.to ?? real.from, row.file);
        };
        while (!(await desk.send(order, job)) && now() < until)
            await wait(lookMs);
        return row;
    }

    return {
        stand,

        /** Keeps the photo first, so that whatever is paid for can be made. */
        async create(
            account: string,
            png: string,
            round: Round,
            own: Promise<string | undefined>
        ) {
            own.catch(() => {});
            if (!(await stand()).ready) throw new Refusal("closed");
            if (!(await orders.reserve(account))) throw new Refusal("limit");
            const at = now();
            const [kept, to, block] = await Promise.all([
                keep(png, round, at).catch((error) => {
                    throw error?.message === "print"
                        ? new Refusal("print")
                        : error;
                }),
                own.catch(() => undefined),
                payments.block(),
            ]);
            const row: OrderRow = {
                order: "0x" + randomBytes(32).toString("hex"),
                account,
                to: address(to) ? utils.getAddress(to) : null,
                image: kept.image,
                file: kept.file,
                at,
                block,
                seal: "",
                // Whatever the page does, someone looks once it is closed.
                next: at + closedMs,
                sending: null,
                paid: null,
                token: null,
            };
            row.seal = seal(row);
            await orders.create(row);
            return view(row);
        },

        /**
         * `sending` names the payment a page is about to send, so that it is
         * looked after even if that page never comes back.
         */
        async follow(account: string, order: string, sending?: Sending) {
            let row = await orders.read(order);
            if (!row || row.account !== account || !genuine(row))
                throw new Refusal("order");
            if (row.token) return view(row);
            if (sending && !row.paid)
                row = await change(row, { sending, next: now() + restMs });
            else if (row.paid || row.sending)
                row = await change(row, { next: now() + restMs });
            return view(await advance(row, paymentMs));
        },

        /** Finishes what others left: the collection first, then photos. */
        async tend(limit = 3) {
            const current = await stand();
            if (!current.waiting) return;
            seen = undefined;
            if (!current.collection) {
                await desk.send(COLLECTION, async () =>
                    (await collection()) ? undefined : creation(await about())
                );
                return;
            }
            for (const row of await orders.due(limit)) {
                // One that can't go on must not hold up the others.
                const next = genuine(row) ? now() + restMs : null;
                await orders.change(row.order, { next });
                if (next) await advance({ ...row, next }).catch(() => {});
            }
        },
    };
}
export type PhotoService = ReturnType<typeof photoService>;
