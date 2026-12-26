// Server only. Orders for photos and the minter's notes, in Firestore.
//
// They live in the commerce ledger because its rules already keep every
// browser out. Even so nothing here is taken at its word: an order carries a
// seal, its payment is looked up on Tempo, and the collection itself refuses
// a second photo for the same order.
import { createHash, randomUUID } from "crypto";
import type { Firestore } from "firebase-admin/firestore";
import type { DeskStore } from "./desk";
import type { Paid } from "./payment";
import type { Sending } from "./photo";

export type OrderRow = {
    order: string;
    /** Whose photo it is. */
    account: string;
    /** Their own wallet, when the account has one. */
    to: string | null;
    /** IPFS addresses of the picture and of its description. */
    image: string;
    file: string;
    /** When it was made: in milliseconds, and as Tempo's block. */
    at: number;
    block: number;
    seal: string;
    /** When someone has to look at it again, or null once it is over. */
    next: number | null;
    sending: Sending | null;
    paid: Paid | null;
    token: string | null;
};
export type OrderChange = Partial<
    Pick<OrderRow, "next" | "sending" | "paid" | "token">
>;
export type OrderStore = {
    /** Counts one more photo for today. False when that is enough. */
    reserve(account: string): Promise<boolean>;
    create(row: OrderRow): Promise<void>;
    read(order: string): Promise<OrderRow | undefined>;
    change(order: string, change: OrderChange): Promise<void>;
    /** Orders whose time to be looked at has come, the oldest first. */
    due(limit: number): Promise<OrderRow[]>;
};

/** Photos a day, for one account and for everybody. */
export const DAILY = { each: 20, all: 500 };
const deskMs = 20_000;

const digest = (value: string) =>
    createHash("sha256").update(value).digest("hex");
const order = (id: string) => "luna_photo_" + id.toLowerCase();

export function photoStore(db: Firestore, now: () => number = Date.now) {
    const ledger = db.collection("gameSandboxLedger");
    const orders: OrderStore = {
        async reserve(account) {
            const day = new Date(now()).toISOString().slice(0, 10);
            const all = ledger.doc(`luna_photos_${day}`);
            const each = ledger.doc(`luna_photos_${day}_${digest(account)}`);
            return db.runTransaction(async (tx) => {
                const [a, b] = await tx.getAll(all, each);
                const total = a.get("count") ?? 0;
                const mine = b.get("count") ?? 0;
                if (total >= DAILY.all || mine >= DAILY.each) return false;
                tx.set(all, { count: total + 1 });
                tx.set(each, { count: mine + 1 });
                return true;
            });
        },
        // The ledger holds other things too, so orders are found by a field
        // that nothing else in it has.
        async create({ next, ...row }) {
            await ledger
                .doc(order(row.order))
                .create({ ...row, photoNext: next });
        },
        async read(id) {
            const row = (await ledger.doc(order(id)).get()).data();
            return row && fromLedger(row);
        },
        async change(id, { next, ...change }) {
            await ledger.doc(order(id)).update({
                ...change,
                ...(next !== undefined && { photoNext: next }),
            });
        },
        async due(limit) {
            const found = await ledger
                .where("photoNext", "<=", now())
                .orderBy("photoNext")
                .limit(limit)
                .get();
            return found.docs.map((doc) => fromLedger(doc.data()));
        },
    };
    return {
        orders,
        /** Each minter keeps its own notes, so two sites can't mix them up. */
        desk(minter: string): DeskStore {
            const ref = ledger.doc("luna_minter_" + minter.toLowerCase());
            return {
                async sit() {
                    const holder = randomUUID();
                    const row = await db.runTransaction(async (tx) => {
                        const row = (await tx.get(ref)).data() ?? {};
                        if (row.until > now()) return;
                        tx.set(ref, { ...row, holder, until: now() + deskMs });
                        return row;
                    });
                    if (!row) return;
                    const mine = (change: object) =>
                        db.runTransaction(async (tx) => {
                            const row = (await tx.get(ref)).data();
                            if (row?.holder !== holder) throw Error("desk");
                            tx.set(ref, { ...row, ...change });
                        });
                    return {
                        out: row.out ?? [],
                        write: (out) => mine({ out, until: now() + deskMs }),
                        leave: () => mine({ until: 0 }),
                    };
                },
            };
        },
    };
}

function fromLedger({ photoNext, ...row }: Record<string, any>): OrderRow {
    return { ...row, next: photoNext ?? null } as OrderRow;
}
