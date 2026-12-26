/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { balanceChanged } from "../commerce/accountWallet";
import { paidHold } from "../commerce/mainnet/checkoutStyle";
import { BirdCheckout } from "./BirdCheckout";
import { watchBirds } from "./host";
import * as sessions from "./session";
import type { Receipt, Review } from "./session";

jest.mock("./host", () => ({ watchBirds: jest.fn() }));
jest.mock("../commerce/accountWallet", () => ({
    balanceChanged: jest.fn(),
    useAccountWallet: jest.fn(() => null),
}));
jest.mock("../commerce/CommerceSignIn", () => () => null);

const start = 1_900_000_000;
const owner = "0x" + "11".repeat(20);
const ziggy = {
    sanctuary: 2,
    bird: 44,
    name: "Ziggy",
    place: "The Last Light",
    fee: 1_000_000_000_000_000n,
    block: 135,
};
const robin = { ...ziggy, bird: 3, name: "Robin" };
const mint = (status: string, change = {}) =>
    ({
        step: "observation",
        record: {
            status,
            transaction: "0x" + "dd".repeat(32),
            sighting: ziggy,
        },
        ...change,
    } as unknown as Receipt);
const swap = (status: string) =>
    ({
        step: "funding",
        record: { status, receipt: { reference: "bird-swap" } },
    } as unknown as Receipt);

const dialog = HTMLDialogElement.prototype;
const { show, showModal, close } = dialog;
const previousAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
const socket = globalThis.WebSocket;
const host = document.createElement("div");
const frame = document.createElement("iframe");
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(start * 1000);
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    Object.assign(dialog, {
        show: jest.fn(),
        showModal: jest.fn(),
        close: jest.fn(),
    });
    globalThis.WebSocket = jest.fn(() => ({
        close: jest.fn(),
    })) as unknown as typeof WebSocket;
    jest.spyOn(document, "hasFocus").mockReturnValue(true);
    document.body.append(host, frame);
    root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
    frame.remove();
    Object.assign(dialog, { show, showModal, close });
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = previousAct;
    globalThis.WebSocket = socket;
    jest.restoreAllMocks();
    jest.useRealTimers();
});
const flush = (ms = 0) =>
    act(async () => {
        jest.advanceTimersByTime(ms);
    });

// The page around a park visit: the park's requests, the visit's wallet and
// its header are played by the test.
async function visit() {
    const bridge = jest.mocked(watchBirds).mockReturnValue(jest.fn());
    const limit = {
        cap: 7_000_000n,
        remaining: 6_979_978n,
        expires: start + 840,
    };
    const review = async (sighting: typeof ziggy) => {
        const expires = Math.floor(Date.now() / 1000) + 45;
        return {
            bird: {
                owner,
                sighting,
                gas: sighting.fee / 10n,
                balance: 0n,
                expires,
            },
            balance: 5_000_000n,
            rate: 200_000_000_000n,
            expires,
            debit: 0n,
            total: 0n,
            cap: limit.cap,
            remaining: limit.remaining,
        } as Review;
    };
    let submitted: () => void;
    let answer: { yes(receipt?: Receipt): void; no(error: Error): void };
    const wallet = (_: Review, signal: AbortSignal, sent: () => void) => {
        submitted = sent;
        return new Promise<Receipt>((yes, no) => {
            answer = { yes, no };
            // What the real one does with something called off.
            signal.addEventListener("abort", () => no(Error("inactive")));
        });
    };
    const session = {
        owner,
        limit: jest.fn(() => limit),
        clear: jest.fn(),
        detach: jest.fn(),
        unresolved: jest.fn((): Receipt => undefined),
        review: jest.fn(review),
        finishPurchase: jest.fn(wallet),
        sign: jest.fn(wallet),
        check: jest.fn(),
    };
    const factory = jest.spyOn(sessions, "birdSession");
    factory.mockReturnValue(session);
    const signer = { address: owner, dispose: jest.fn() };
    const reviews = { open: false };
    const park = {
        connect: jest.fn(async () => ({
            wallet: signer,
            balance: jest.fn(async () => 5_000_000n),
        })),
        funds: { current: () => ({ ...limit, remaining: () => 6_979_978n }) },
        persistent: true,
        paused: () => false,
        pause: jest.fn(),
        restore: undefined,
        inline: jest.fn(() => true),
        current: jest.fn((w) => reviews.open && w === signer),
        release: jest.fn(() => (reviews.open = false)),
    };
    const openBirdReview = jest.fn(() => {
        reviews.open = true;
        return park;
    });
    const header = {
        current: jest.fn((w) => w === signer),
        status: jest.fn(),
        tell: jest.fn(),
        end: jest.fn(),
    };
    const followBird = jest.fn((_name?: string) => header);
    act(() =>
        root.render(
            <BirdCheckout
                frame={{ current: frame }}
                account="player"
                birdVisit={{ current: { openBirdReview, followBird } } as any}
                onBusyChange={jest.fn()}
            />
        )
    );
    const [, , sheet, , inline] = bridge.mock.calls[0];
    function present(work: (finish: () => void) => () => void) {
        let away: () => void;
        const finish = jest.fn(() => act(() => away()));
        act(() => void (away = work(finish)));
        return { finish, away: () => act(() => away()) };
    }
    return {
        session,
        park,
        header,
        followBird,
        live: () => (factory.mock.calls[0][2] as () => boolean)(),
        /** Walks up to a bird, with a limit that covers it. */
        async watch(s = ziggy) {
            const sent = jest.fn();
            const { finish, away } = present((done) => inline(s, done, sent));
            await flush();
            return { finish, away, sent };
        },
        /** Opens the sheet from the park. */
        async open(s = ziggy) {
            const opened = present((done) => sheet(s, done));
            await flush(450);
            return opened;
        },
        /** The payment leaves the wallet. */
        async send(receipt: Receipt) {
            session.unresolved.mockReturnValue(receipt);
            await act(async () => submitted());
        },
        async sent(receipt?: Receipt) {
            await act(async () => answer.yes(receipt));
        },
        async failed(code: string) {
            await act(async () => answer.no(Error(code)));
        },
    };
}
const find = (text: string) =>
    [...document.querySelectorAll("button")].find((b) =>
        b.textContent.includes(text)
    );
// Pressing it takes a person, and none of these tests is one.
async function press() {
    // The price has to have been up for a moment.
    await flush(400);
    const button = find("Observe onchain");
    const key = Object.keys(button).find((k) => k.startsWith("__reactProps"));
    await act(async () =>
        (button as any)[key].onClick({ isTrusted: true, detail: 1 })
    );
}
const words = (mock: jest.Mock) => {
    const all = mock.mock.calls.map(([text]) => text);
    return all.filter((text, i) => !i || text !== all[i - 1]);
};

test("a paid bird goes on without its control, and its receipt lands in the header", async () => {
    const { watch, send, sent, session, header, live, followBird } =
        await visit();
    const { finish, sent: submitted } = await watch();
    await press();
    expect(session.sign).toHaveBeenCalledTimes(1);
    expect(followBird).toHaveBeenCalledWith("Ziggy");
    expect(find("Stop watching")).toBeTruthy();
    expect(find("Paying…")).toBeTruthy();
    const pending = mint("pending");
    await send(pending);
    session.check.mockResolvedValue(pending);
    await sent(pending);
    expect(submitted).toHaveBeenCalled();
    expect(find("Confirming…")).toBeTruthy();
    // Nothing is said twice while the control still says it.
    expect(words(header.status)).toEqual([undefined]);
    act(() => find("Walk on").click());
    expect(finish).toHaveBeenCalledWith("leave");
    expect(document.querySelector("dialog")).toBeNull();
    expect(words(header.status)).toEqual([undefined, "Confirming Ziggy…"]);
    // The wallet that paid stays until the receipt is written down.
    expect(live()).toBe(true);
    expect(session.sign.mock.calls[0][1].aborted).toBe(false);
    expect(balanceChanged).not.toHaveBeenCalled();
    session.check
        .mockResolvedValueOnce(mint("pending", { included: true }))
        .mockResolvedValueOnce(mint("confirmed"));
    await flush(4000);
    expect(header.tell).toHaveBeenCalledTimes(1);
    expect(header.tell).toHaveBeenCalledWith({
        name: "Ziggy",
        price: "$2.20",
        image: "/game-media/birds/44.webp",
    });
    expect(words(header.status).slice(-1)).toEqual([undefined]);
    expect(balanceChanged).toHaveBeenCalledTimes(1);
    expect(header.end).not.toHaveBeenCalled();
    await flush(4000);
    expect(header.end).toHaveBeenCalledTimes(1);
    expect(header.tell).toHaveBeenCalledTimes(1);
    expect(balanceChanged).toHaveBeenCalledTimes(1);
});

test("staying shows Collected right there, with the receipt above it", async () => {
    const { watch, send, sent, session, header } = await visit();
    const { finish } = await watch();
    await press();
    await send(mint("pending"));
    session.check
        .mockResolvedValueOnce(mint("pending", { included: true }))
        .mockResolvedValue(mint("confirmed"));
    await sent(mint("pending"));
    expect(find("Collected")).toBeTruthy();
    expect(header.tell).toHaveBeenCalledTimes(1);
    expect(finish).not.toHaveBeenCalled();
    await flush(paidHold);
    expect(finish).toHaveBeenCalledWith("confirmed");
});

test("one press converts and observes, also for somebody who has walked on", async () => {
    const { watch, send, sent, session, header } = await visit();
    await watch();
    await press();
    session.check.mockResolvedValue(swap("pending"));
    await send(swap("pending"));
    await sent(swap("pending"));
    expect(header.status).toHaveBeenLastCalledWith(undefined, true);
    act(() => find("Walk on").click());
    expect(header.status).toHaveBeenLastCalledWith("Paying for Ziggy…", true);
    session.check.mockResolvedValue(swap("delivered"));
    await flush(4000);
    expect(session.finishPurchase).toHaveBeenCalledTimes(1);
    expect(balanceChanged).toHaveBeenCalledTimes(1);
    session.check.mockResolvedValue(mint("confirmed"));
    await send(mint("pending"));
    // From here on a lemonade no longer has to wait.
    expect(header.status).toHaveBeenLastCalledWith("Confirming Ziggy…", false);
    await sent(mint("pending"));
    expect(header.tell).toHaveBeenCalledTimes(1);
    expect(balanceChanged).toHaveBeenCalledTimes(2);
    expect(session.sign).toHaveBeenCalledTimes(1);
});

test("news waits behind a sheet until it has closed", async () => {
    const { open, send, sent, session, header } = await visit();
    const { finish } = await open();
    await act(async () => find("Observe onchain").click());
    await send(mint("pending"));
    session.check.mockResolvedValue(mint("confirmed"));
    await sent(mint("pending"));
    expect(document.querySelector("dialog").textContent).toContain("Collected");
    expect(header.tell).not.toHaveBeenCalled();
    // The payment is over by now, and the news still has to come out.
    await flush(1000);
    act(() =>
        document
            .querySelector<HTMLButtonElement>('[aria-label="Close"]')
            .click()
    );
    expect(finish).toHaveBeenCalledWith(true);
    expect(header.tell).toHaveBeenCalledTimes(1);
});

test("what a visitor calls off themselves needs no news", async () => {
    const { watch, session, header } = await visit();
    await watch();
    await press();
    act(() => find("Stop watching").click());
    expect(session.sign.mock.calls[0][1].aborted).toBe(true);
    await flush();
    expect(header.tell).not.toHaveBeenCalled();
    expect(header.end).toHaveBeenCalledTimes(1);
});

test("a bird that flies off before the wallet has signed says what it cost", async () => {
    const { watch, session, header } = await visit();
    const { away } = await watch();
    await press();
    // The park, and not the visitor, ends this one.
    away();
    expect(session.sign.mock.calls[0][1].aborted).toBe(true);
    await flush();
    expect(header.tell).toHaveBeenCalledWith(
        "Ziggy wasn’t collected. Nothing was spent."
    );
});

test("a failure is told where the visitor is looking, and only once", async () => {
    const { watch, send, sent, session, header } = await visit();
    await watch();
    await press();
    await send(mint("pending"));
    session.check.mockResolvedValue(mint("failed"));
    await sent(mint("pending"));
    expect(find("View details")).toBeTruthy();
    expect(header.tell).not.toHaveBeenCalled();
    act(() => find("Walk on").click());
    await flush();
    expect(header.tell).not.toHaveBeenCalled();
});

test("the bird that is being paid for keeps its control, and another waits its turn", async () => {
    const { watch, send, sent, session, park, header } = await visit();
    await watch();
    await press();
    await send(mint("pending"));
    session.check.mockResolvedValue(mint("pending"));
    await sent(mint("pending"));
    act(() => find("Walk on").click());
    // The limit is on hold for the first one, so nothing new can be offered.
    park.inline.mockReturnValue(false);
    expect((await watch(robin)).finish).not.toHaveBeenCalled();
    expect(document.querySelector("dialog")).toBeNull();
    const again = await watch();
    expect(find("Confirming…")).toBeTruthy();
    expect(session.review).toHaveBeenCalledTimes(1);
    act(() => find("Walk on").click());
    expect(again.finish).toHaveBeenCalledWith("leave");
    // With room for both, the second still waits for the first.
    park.inline.mockReturnValue(true);
    await watch(robin);
    expect(find("Confirming Ziggy…")).toBeTruthy();
    expect(session.review).toHaveBeenCalledTimes(1);
    session.unresolved.mockReturnValue(undefined);
    session.check.mockResolvedValue(mint("confirmed"));
    await flush(4000);
    expect(header.tell).toHaveBeenCalledTimes(1);
    await flush();
    expect(session.review).toHaveBeenLastCalledWith(
        robin,
        7_000_000n,
        expect.any(AbortSignal)
    );
    expect(find("Observe onchain · $2.20")).toBeTruthy();
    expect(session.sign).toHaveBeenCalledTimes(1);
});

test("leaving the page stops following a payment", async () => {
    const { watch, send, sent, session, live, header } = await visit();
    await watch();
    await press();
    await send(mint("pending"));
    session.check.mockResolvedValue(mint("pending"));
    await sent(mint("pending"));
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(session.sign.mock.calls[0][1].aborted).toBe(true);
    expect(session.detach).toHaveBeenCalledTimes(1);
    expect(live()).toBe(false);
    await flush();
    expect(header.end).toHaveBeenCalledTimes(1);
});
