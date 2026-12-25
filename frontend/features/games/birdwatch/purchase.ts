import { FOLLOW_UP } from "./privySwap";
import { readReceipt } from "./receipt";
import {
    focused,
    type BirdSession,
    type Receipt,
    type Review,
} from "./session";

export type Progress = Readonly<{
    step:
        | "paying" // the wallet is at work, and closing still calls it off
        | "converting" // sent: the balance is turning into ETH
        | "observing" // the ETH is there, the wallet is at work again
        | "confirming" // sent: Ethereum has it
        | "collected"
        | "ended"; // without the bird: see the receipt, or else the error
    receipt?: Receipt;
    error?: unknown;
}>;

const now = () => Math.floor(Date.now() / 1000);
// A price holds for 45 seconds. A wallet still at work after a minute has
// nothing left that it may sign.
const GIVE_UP = 60_000;
// How long a wallet gets to put down what was called off.
const LET_GO = 5000;

function wait(ms: number, signal?: AbortSignal) {
    return new Promise<void>((resolve) => {
        const timer = setTimeout(done, ms);
        function done() {
            clearTimeout(timer);
            signal?.removeEventListener("abort", done);
            resolve();
        }
        signal?.addEventListener("abort", done);
    });
}

// One observation, from the press to its receipt. It belongs to the visit and
// not to the control that was pressed, so a visitor can walk on while
// Ethereum confirms. Given an earlier receipt, it only follows that one.
export function birdPurchase(client: BirdSession, order: Review | Receipt) {
    const review = "bird" in order ? order : undefined;
    let receipt = "step" in order ? order : undefined;
    const sighting =
        review?.bird.sighting ??
        (receipt.step === "observation" ? receipt.record.sighting : undefined);
    const task = new AbortController();
    const { signal } = task;
    const listeners = new Set<() => void>();
    let state: Progress = Object.freeze({ step: "paying" });
    let sent = !!receipt;
    let working: Promise<unknown>;

    // Nothing that goes wrong in showing it may get in the payment's way.
    function move(step: Progress["step"], error?: unknown) {
        state = Object.freeze({ step, receipt, error });
        for (const listen of listeners) {
            try {
                listen();
            } catch (problem) {
                console.error(problem);
            }
        }
    }
    function seen(next: Receipt) {
        receipt = next;
        if (
            next.step === "observation" &&
            (next.included || next.record.status === "confirmed")
        )
            return move("collected");
        // Seen in a block once, it stays collected until it turns out failed.
        if (next.record.status === "pending" && state.step !== "collected")
            move(next.step === "observation" ? "confirming" : "converting");
    }
    // Called by the wallet as the payment leaves, right after it has been
    // written down.
    function submitted() {
        sent = true;
        try {
            seen(client.unresolved());
        } catch {
            // The wallet answers with the same receipt in a moment.
        }
    }
    // The wallet looks at the signal right before it sends, so what is called
    // off here never leaves. There's no need to sit through the rest.
    function pay(work: Promise<Receipt | undefined>) {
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
    function follow(next: Receipt) {
        seen(next);
        return readReceipt(client, signal, next, seen);
    }
    function leave() {
        if (!sent) task.abort();
    }

    async function run() {
        if (review) {
            const timer = setTimeout(leave, GIVE_UP);
            try {
                receipt = await pay(client.sign(review, signal, submitted));
                sent = true;
            } finally {
                clearTimeout(timer);
            }
        }
        await follow(receipt);
        if (
            !review ||
            receipt.step !== "funding" ||
            receipt.record.status !== "delivered"
        )
            return;
        // The same press covered the observation. A wallet only signs for a
        // page in front, so it waits for somebody who is looking elsewhere.
        move("observing");
        while (
            !signal.aborted &&
            !focused() &&
            now() < review.expires + FOLLOW_UP
        )
            await wait(500, signal);
        if (signal.aborted) return;
        const next = await pay(
            client.finishPurchase(review, signal, submitted)
        );
        if (next) await follow(next);
    }
    // Never rejects. Once it resolves the wallet is free for the next bird.
    const done = run()
        .then(
            () => undefined,
            (error: unknown) => error
        )
        .then(async (error) => {
            if (
                state.step !== "collected" ||
                receipt.record.status === "failed"
            )
                move("ended", error);
            await Promise.race([working, wait(LET_GO)]);
        });
    return {
        review,
        sighting,
        progress: () => state,
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        done,
        /** Nobody is waiting any more. What was sent goes on. */
        leave,
        stop: () => task.abort(),
    };
}
export type BirdPurchase = ReturnType<typeof birdPurchase>;
