// One photo, from the opened sheet to the visitor's wallet. The server keeps
// the picture, looks for the payment on Tempo and mints (service.ts). Here the
// wallet signs that one payment and the page learns how it is going. What was
// sent goes on when the sheet closes, and without this page too.
import {
    neverPaid,
    PHOTO_PRICE,
    type Payment,
    type Sent,
} from "../mainnet/terms";
import type { PhotoOrder, Sending } from "./photo";

export type PhotoWallet = {
    balance(): Promise<bigint>;
    pay(
        order: string,
        signal: AbortSignal,
        beforeBroadcast: (payment: Payment) => void,
        allow: () => boolean
    ): Promise<Sent>;
    /** False, or an error `neverPaid` doesn't know: nobody can tell yet. */
    paid(
        payment: Payment,
        order: string,
        signal: AbortSignal,
        receipt?: unknown
    ): Promise<boolean>;
};
type Tools = {
    /** Hands in the picture, for an order that its payment will name. */
    create(signal: AbortSignal): Promise<PhotoOrder>;
    follow(
        order: string,
        sending: Sending,
        signal: AbortSignal
    ): Promise<PhotoOrder>;
    /** The visitor's wallet, opened if it isn't yet. */
    connect(): Promise<PhotoWallet>;
};

export type PhotoProgress = Readonly<{
    step:
        | "preparing" // the picture is being kept and the wallet opened
        | "ready"
        | "paying" // the wallet is at work, and closing still calls it off
        | "checking" // sent, and nobody has seen it arrive yet
        | "paid" // in: Oncyber is putting the photo on Ethereum
        | "minted"
        | "stopped"; // nothing was paid. `error` says why, if it went wrong
    /** Somebody pressed before everything was there. */
    pressed?: boolean;
    balance?: bigint;
    order?: PhotoOrder;
    payment?: Payment;
    error?: unknown;
}>;

const now = () => Date.now();
/** An order that ends sooner than this isn't paid for any more. */
const SPARE = 60_000;
/** What a wallet signs is good for 30 seconds. After that it has stalled. */
const GIVE_UP = 40_000;
/** How long a wallet gets to put down what was called off. */
const LET_GO = 5000;
/** The server goes on by itself after that. */
const FOLLOW_FOR = 10 * 60_000;

function wait(ms: number, signal: AbortSignal) {
    return new Promise<void>((resolve) => {
        const timer = setTimeout(done, ms);
        function done() {
            clearTimeout(timer);
            signal.removeEventListener("abort", done);
            resolve();
        }
        if (signal.aborted) done();
        else signal.addEventListener("abort", done);
    });
}
/** Whether there is too little for a photo and the fee on top of it. */
export const photoShort = ({ balance }: PhotoProgress) =>
    balance !== undefined && balance <= PHOTO_PRICE;

/** Whether money has left for it, so that it must never be offered again. */
export const photoSent = ({ step }: PhotoProgress) =>
    step === "checking" || step === "paid" || step === "minted";

export function photoPurchase(tools: Tools) {
    const page = new AbortController();
    const listeners = new Set<() => void>();
    let state: PhotoProgress = Object.freeze({ step: "stopped" });
    let wallet: PhotoWallet | undefined;
    // Good for one try: a wallet never signs for the same order twice.
    let order: PhotoOrder | undefined;
    let trying: AbortController | undefined;
    let working: Promise<unknown>;
    let keeping: Promise<void> | undefined;
    let opening: Promise<void> = Promise.resolve();
    let visit = 0;

    // Nothing that goes wrong in showing it may get in the payment's way.
    function move(next: Partial<PhotoProgress>) {
        state = Object.freeze({ ...state, ...next });
        for (const listen of listeners) {
            try {
                listen();
            } catch (problem) {
                console.error(problem);
            }
        }
    }
    function stop(error: unknown) {
        move({ step: "stopped", pressed: false, payment: undefined, error });
    }

    const fresh = () => !!order && order.expires * 1000 - now() > SPARE;
    /** The picture is handed in once, and stays good when the sheet closes. */
    function keep() {
        if (fresh()) return;
        return (keeping ??= tools
            .create(page.signal)
            .then((made) => {
                order = made;
            })
            .finally(() => {
                keeping = undefined;
            }));
    }
    /** Each opened sheet asks for the wallet itself, after the one before. */
    function open() {
        const before = Promise.allSettled([opening, working]);
        return (opening = (async () => {
            await Promise.race([before, wait(LET_GO, page.signal)]);
            const opened = await tools.connect();
            // The wallet looks again before it signs, so without an answer
            // here the visitor may still try.
            const balance = await opened.balance().catch(() => undefined);
            wallet = opened;
            move({ balance });
        })());
    }

    /** Gets what a payment needs: an order for this picture, and the wallet. */
    async function prepare() {
        if (page.signal.aborted) return;
        if (state.step !== "stopped" && state.step !== "ready") return;
        const mine = ++visit;
        move({ step: "preparing", error: undefined });
        try {
            await Promise.all([open(), keep()]);
        } catch (error) {
            if (mine === visit) stop(error);
            return;
        }
        if (mine !== visit) return;
        const { pressed } = state;
        move({ step: "ready", pressed: false });
        // A press counts for a few seconds. After that, one more is needed.
        if (
            pressed &&
            !photoShort(state) &&
            navigator.userActivation?.isActive !== false
        )
            await pay();
    }

    // The wallet looks at the signal right before it sends, so what is called
    // off here never leaves. There's no need to sit through the rest.
    function sign(
        { order }: PhotoOrder,
        { signal }: AbortController,
        beforeBroadcast: (payment: Payment) => void
    ) {
        const work = wallet.pay(
            order,
            signal,
            beforeBroadcast,
            () => !signal.aborted && !page.signal.aborted
        );
        working = work.catch(() => {});
        return Promise.race([
            work,
            new Promise<never>((_, reject) =>
                signal.addEventListener(
                    "abort",
                    () => reject(Error("inactive")),
                    { once: true }
                )
            ),
        ]);
    }

    async function pay() {
        if (page.signal.aborted) return;
        if (state.step === "preparing") return move({ pressed: true });
        if (state.step === "stopped" || (state.step === "ready" && !fresh())) {
            // The last try is over, or this has stood open for a long time.
            // Get what a new one needs. The same press still counts.
            const again = prepare();
            move({ pressed: true });
            return again;
        }
        if (state.step !== "ready") return;
        const mine = order;
        order = undefined;
        trying = new AbortController();
        let stalled = false;
        const timer = setTimeout(() => {
            stalled = true;
            callOff();
        }, GIVE_UP);
        let payment: Sent | undefined;
        let told: Promise<PhotoOrder | undefined>;
        move({ step: "paying", error: undefined });
        try {
            payment = await sign(mine, trying, (sent) => {
                payment = sent;
                move({ step: "checking", payment: sent });
                told = follow(mine, sent);
            });
        } catch (error) {
            // Once it has left it may arrive, whatever else went wrong.
            if (!payment) return stop(stalled ? Error("unavailable") : error);
        } finally {
            clearTimeout(timer);
        }
        try {
            if (!(await arrived(mine, payment))) return;
        } catch (error) {
            return stop(error);
        }
        move({ step: "paid", order: mine });
        await minted(mine, payment, told);
    }

    function callOff() {
        if (state.step === "paying") trying.abort();
    }
    const follow = (mine: PhotoOrder, { transaction, expires }: Payment) =>
        tools
            .follow(mine.order, { transaction, expires }, page.signal)
            .catch(() => undefined);

    /**
     * Asks Tempo and Oncyber in turn, until one of them can tell. Throws when
     * nothing was paid, and never will be.
     */
    async function arrived(mine: PhotoOrder, sent: Sent) {
        const { receipt, ...payment } = sent;
        for (let known = receipt, pause = 1000; ; known = undefined) {
            try {
                if (await wallet.paid(payment, mine.order, page.signal, known))
                    return true;
            } catch (error) {
                if (neverPaid(error)) throw error;
            }
            const seen = await follow(mine, payment);
            if (seen && seen.state !== "open") return true;
            if (seen && !seen.sending) throw Error("lapsed");
            await wait(pause, page.signal);
            if (page.signal.aborted) return false;
            pause = Math.min(pause * 2, 10_000);
        }
    }

    /** Every look also has the server take the next step. */
    async function minted(
        mine: PhotoOrder,
        payment: Payment,
        told?: Promise<PhotoOrder | undefined>
    ) {
        const until = now() + FOLLOW_FOR;
        let seen = await told;
        for (let pause = 3000; ; pause = Math.min(pause * 1.5, 15_000)) {
            const there = seen?.state === "minted";
            if (there || seen?.state === "paid")
                move({ order: seen, step: seen.state as "paid" | "minted" });
            if (there || now() > until) return;
            await wait(pause, page.signal);
            if (page.signal.aborted) return;
            seen = await follow(mine, payment);
        }
    }

    return {
        progress: () => state,
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        prepare,
        pay,
        /** Nobody is waiting any more. What was sent goes on. */
        leave() {
            callOff();
            if (state.step === "preparing") {
                visit++;
                stop(undefined);
            }
        },
        /** The page itself goes away. */
        end: () => page.abort(),
    };
}
export type PhotoPurchase = ReturnType<typeof photoPurchase>;
