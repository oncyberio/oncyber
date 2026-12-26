/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { BirdCheckout, ObservationPanel } from "./BirdCheckout";
import type { BirdPurchase } from "./purchase";
import type { BirdSession, Review } from "./session";
import * as sessions from "./session";
import { watchBirds } from "./host";

jest.mock("./host", () => ({ watchBirds: jest.fn() }));
jest.mock("../commerce/accountWallet", () => ({
    balanceChanged: jest.fn(),
    useAccountWallet: jest.fn(() => null),
}));
jest.mock("../commerce/CommerceSignIn", () => () => <button>Sign in</button>);

const sighting = Object.freeze({
    sanctuary: 2,
    bird: 3,
    name: "Robin",
    place: "Park",
    fee: 1_000_000_000_000_000n,
    block: 135,
});
const owner = "0x" + "11".repeat(20);
const hash = (byte: string) => "0x" + byte.repeat(32);
const start = 1_900_000_000;
const cap = 3_000_000n;
const gas = sighting.fee / 10n;
const funding = Object.freeze({
    owner,
    recipient: owner,
    destination: 1 as const,
    output: sighting.fee + gas / 10n,
    provider: "privy" as const,
    reference: "test",
    estimated: sighting.fee + gas / 10n,
    units: 2_120_000n,
    fee: 5_000n,
    expires: start + 60,
});
function quote(topup: boolean, selected = cap): Review {
    const expires = Math.floor(Date.now() / 1000) + 45;
    return Object.freeze({
        bird: Object.freeze({
            owner,
            sighting,
            gas,
            balance: topup ? gas : funding.output + gas,
            expires,
        }),
        funding: topup ? funding : undefined,
        balance: 5_000_000n,
        rate: 200_000_000_000n,
        expires,
        debit: topup ? 2_125_000n : 180_000n,
        total: topup ? 2_305_000n : 180_000n,
        cap: selected,
        remaining: topup ? selected : selected - 2_121_500n,
    });
}
const topUpReceipt = {
    step: "funding",
    record: { status: "pending", receipt: { reference: "bird-swap" } },
};
const observationReceipt = {
    step: "observation",
    record: { status: "pending", transaction: hash("dd"), sighting },
};
const dialog = HTMLDialogElement.prototype;
const { show, showModal, close } = dialog;
const previousAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
const socket = globalThis.WebSocket;
const host = document.createElement("div");
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(start * 1000);
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    dialog.show = jest.fn();
    dialog.showModal = jest.fn();
    dialog.close = jest.fn();
    // Reading a receipt listens for new blocks, and the wallet only signs
    // for a page in front.
    globalThis.WebSocket = jest.fn(() => ({
        close: jest.fn(),
    })) as unknown as typeof WebSocket;
    jest.spyOn(document, "hasFocus").mockReturnValue(true);
    document.body.append(host);
    root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
    Object.assign(dialog, { show, showModal, close });
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = previousAct;
    globalThis.WebSocket = socket;
    jest.restoreAllMocks();
    jest.useRealTimers();
});

// What the page keeps for whichever control is open.
function holder() {
    let running: BirdPurchase;
    return {
        purchase: () => running,
        follow: jest.fn((purchase: BirdPurchase) => {
            running = purchase;
            void purchase.done.then(() => {
                if (running === purchase) running = undefined;
            });
        }),
        cover: jest.fn(),
    };
}

function panel(
    signedIn = true,
    park?: { paused: () => boolean; pause: (paused: boolean) => void }
) {
    const finish = jest.fn();
    const session = {
        owner,
        limit: jest.fn(),
        clear: jest.fn(),
        detach: jest.fn(),
        unresolved: jest.fn(),
        review: jest.fn(),
        finishPurchase: jest.fn(),
        sign: jest.fn(),
        check: jest.fn(),
    } satisfies BirdSession;
    const access = {
        ...park,
        ...holder(),
        current: jest.fn(() => session),
        connect: jest.fn(async () => session),
        addFunds: jest.fn(),
    };
    act(() =>
        root.render(
            <ObservationPanel
                request={{ s: sighting, finish }}
                access={access}
                signedIn={signedIn}
            />
        )
    );
    return { session, access, finish };
}
const button = () => host.querySelector<HTMLButtonElement>("footer button");
const toggle = () =>
    host.querySelector<HTMLInputElement>('input[role="switch"]');
const consent = () =>
    host.querySelector<HTMLInputElement>(".confirm-address input");
const click = async (el: HTMLElement) =>
    act(async () => {
        el.click();
    });
const price = () =>
    act(async () => {
        jest.advanceTimersByTime(450);
    });
const advance = (ms: number) =>
    act(() => {
        jest.advanceTimersByTime(ms);
    });

test("the park borrows the existing wallet only on review and releases the visit when closed", async () => {
    const bridge = watchBirds as jest.MockedFunction<typeof watchBirds>;
    bridge.mockReturnValue(jest.fn());
    const session = {
        owner,
        limit: jest.fn(),
        clear: jest.fn(),
        detach: jest.fn(),
        unresolved: jest.fn(),
        review: jest.fn(async () => quote(false)),
        finishPurchase: jest.fn(),
        sign: jest.fn(),
        check: jest.fn(),
    };
    const factory = jest
        .spyOn(sessions, "birdSession")
        .mockReturnValue(session);
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const wallet = {
        address: owner,
        once: jest.fn(),
        sendCashout: jest.fn(),
        dispose: jest.fn(),
    };
    const balance = jest.fn(async () => 0n);
    const review = {
        connect: jest.fn(async () => ({
            wallet,
            balance,
            photoPaid: jest.fn(),
        })),
        funds: { current: jest.fn(), start: jest.fn(), remove: jest.fn() },
        persistent: false,
        paused: () => false,
        pause: jest.fn(),
        restore: undefined,
        inline: jest.fn(() => false),
        current: jest.fn((w) => w === wallet),
        release: jest.fn(),
    };
    const openBirdReview = jest.fn(() => review);
    const followBird = jest.fn();
    const busy = jest.fn();
    try {
        act(() =>
            root.render(
                <BirdCheckout
                    frame={{ current: frame }}
                    account="player"
                    birdVisit={{ current: { openBirdReview, followBird } }}
                    onBusyChange={busy}
                />
            )
        );
        const [source, paid, present, park] = bridge.mock.calls[0];
        expect([source, paid, park]).toEqual([frame, true, true]);
        expect(openBirdReview).not.toHaveBeenCalled();
        let cleanup: () => void;
        const finish = jest.fn(() => cleanup());
        act(() => {
            cleanup = present(sighting, finish);
        });
        expect(busy).toHaveBeenLastCalledWith(true);
        expect(frame.inert).toBe(true);
        expect(review.connect).not.toHaveBeenCalled();
        const panel = document.querySelector("[data-birdwatch]");
        await click(panel.querySelector("input[role=switch]"));
        await price();
        expect(review.connect).toHaveBeenCalledTimes(1);
        expect(factory).toHaveBeenCalledWith(
            wallet,
            balance,
            expect.any(Function),
            "player",
            review.funds
        );
        const active = factory.mock.calls[0][2];
        expect(active()).toBe(true);
        expect(session.sign).not.toHaveBeenCalled();
        await click(panel.querySelector('[aria-label="Close"]'));
        expect(finish).toHaveBeenCalledWith(false);
        expect(busy).toHaveBeenLastCalledWith(false);
        expect(active()).toBe(false);
        expect(review.release).toHaveBeenCalledTimes(1);
        expect(wallet.dispose).not.toHaveBeenCalled();
        expect(frame.inert).toBeFalsy();
        act(() => {
            window.dispatchEvent(new Event("pagehide"));
        });
        expect(session.detach).toHaveBeenCalledTimes(1);
        expect(session.clear).not.toHaveBeenCalled();
        expect(review.funds.remove).not.toHaveBeenCalled();
        expect(followBird).not.toHaveBeenCalled();
    } finally {
        frame.remove();
        factory.mockRestore();
    }
});

test("signed-out visitors see Oncyber sign-in without a wallet connection, limit or payment action", async () => {
    const { access, session, finish } = panel(false);
    expect(host.textContent).toContain("Sign in to Oncyber");
    expect(host.querySelector(".hero h2").textContent).toBe("Robin");
    expect(host.querySelector(".hero p").textContent).toBe("Park");
    expect(dialog.show).toHaveBeenCalled();
    expect(toggle()).toBeNull();
    expect(button()).toBeNull();
    await click(host.querySelector('[aria-label="Close"]'));
    expect(finish).toHaveBeenCalledWith(false);
    expect(access.connect).not.toHaveBeenCalled();
    expect(session.review).not.toHaveBeenCalled();
    expect(session.sign).not.toHaveBeenCalled();
});

test.each([false, true])(
    "a shared limit prices the host action without a second slider or automatic spend (top up %s)",
    async (topUp) => {
        const limit = {
            cap: 7_000_000n,
            remaining: 6_979_978n,
            expires: start + 840,
        };
        const leave = jest.fn();
        const client = {
            owner,
            limit: () => limit,
            clear: jest.fn(),
            detach: jest.fn(),
            unresolved: jest.fn(),
            review: jest.fn(async () => quote(topUp, limit.cap)),
            sign: jest.fn(),
            finishPurchase: jest.fn(),
            check: jest.fn(),
        } satisfies BirdSession;
        let connected = false;
        const access = {
            ...holder(),
            current: () => (connected ? client : undefined),
            connect: async () => {
                connected = true;
                return client;
            },
            addFunds: jest.fn(),
            parkLimit: () => limit,
            inlineReady: jest.fn(() => true),
        };
        act(() =>
            root.render(
                <ObservationPanel
                    signedIn
                    request={{ s: sighting, finish: jest.fn(), leave }}
                    access={access}
                />
            )
        );
        await price();
        expect(client.review).toHaveBeenCalledWith(
            sighting,
            limit.cap,
            expect.any(AbortSignal)
        );
        expect(host.querySelector("aside")).toBeNull();
        expect(toggle()).toBeNull();
        const action = host.querySelector<HTMLButtonElement>("[data-observe]");
        expect(action.querySelector("kbd").textContent).toBe("O");
        expect(action.getAttribute("aria-keyshortcuts")).toBe("O");
        expect(action.textContent).toContain(
            topUp ? "Observe onchain · $2.31" : "Observe onchain · $2.20"
        );
        expect(action.title).not.toMatch(/OUSD|ETH|Tempo|Relay|Privy/);
        if (topUp)
            expect(action.title).toContain(
                "converted funds stay in your wallet"
            );
        advance(400);
        await click(action);
        const space = new KeyboardEvent("keydown", {
            key: " ",
            bubbles: true,
            cancelable: true,
        });
        action.dispatchEvent(space);
        expect(space.defaultPrevented).toBe(true);
        action.dispatchEvent(
            new KeyboardEvent("keydown", { key: "o", bubbles: true })
        );
        expect(client.sign).not.toHaveBeenCalled();
        access.inlineReady.mockReturnValue(false);
        advance(1000);
        expect(action.textContent).toContain("View details");
        expect(action.hasAttribute("aria-keyshortcuts")).toBe(false);
        access.inlineReady.mockReturnValue(true);
        advance(43000);
        const text = action.textContent;
        expect(text).toContain("Observe onchain");
        expect(action.getAttribute("aria-disabled")).toBe("false");
        expect(client.review).toHaveBeenCalledTimes(1);
        // The price renews itself. The last one stays up for the moment that
        // takes, and can no longer be paid.
        advance(1000);
        expect(action.textContent).toBe(text);
        expect(action.getAttribute("aria-disabled")).toBe("true");
        expect(action.hasAttribute("aria-keyshortcuts")).toBe(false);
        await act(async () => {});
        expect(client.review).toHaveBeenCalledTimes(2);
        expect(action.textContent).toBe(text);
        expect(action.getAttribute("aria-disabled")).toBe("false");
        expect(client.sign).not.toHaveBeenCalled();
        await click(host.querySelector("button"));
        expect(leave).toHaveBeenCalledTimes(1);
    }
);

test("the collectible video uses the same pair, respects motion and can fail independently", () => {
    const previous = window.matchMedia;
    let reduce = true;
    let update: () => void;
    window.matchMedia = (() => ({
        get matches() {
            return reduce;
        },
        addEventListener: (_: string, fn: () => void) => (update = fn),
        removeEventListener: jest.fn(),
    })) as unknown as typeof matchMedia;
    try {
        panel();
        const image = host.querySelector(".bird-art img");
        expect(host.querySelector("video")).toBeNull();
        reduce = false;
        act(() => update());
        const clip = host.querySelector("video");
        expect(clip.src).toBe(
            image.getAttribute("src").replace(".webp", ".mp4")
        );
        expect(clip.muted && clip.loop && clip.playsInline).toBe(true);
        act(() => {
            clip.dispatchEvent(new Event("error"));
        });
        expect(host.querySelector("video")).toBeNull();
        expect(host.querySelector(".bird-art img")).toBe(image);
        expect(toggle().checked).toBe(false);
    } finally {
        window.matchMedia = previous;
    }
});

test("the shared Balance and Price rows allow one observation with auto-pay off", async () => {
    const { session, access } = panel();
    const once = { ...quote(false), once: true };
    session.review.mockResolvedValue(once);
    session.sign.mockResolvedValue(observationReceipt);
    session.check.mockResolvedValue({
        step: "observation",
        record: { ...observationReceipt.record, status: "confirmed" },
    });
    expect(button().disabled).toBe(true);
    await price();
    expect(session.review).toHaveBeenCalledWith(
        sighting,
        "once",
        expect.any(AbortSignal)
    );
    const balance = host.querySelector(".pay-source button");
    expect(balance.getAttribute("aria-label")).toBe("Add funds");
    expect(balance.querySelector("[data-cyberloop-form]")).not.toBeNull();
    expect(balance.textContent).toBe("Balance$5.00");
    expect(host.querySelector(".group summary").textContent).toBe("Price$2.20");
    expect(host.querySelector("details").open).toBe(false);
    expect(button().textContent).toBe("Observe onchain · $2.20");
    expect(toggle().checked).toBe(false);
    expect(access.addFunds).not.toHaveBeenCalled();
    expect(session.sign).not.toHaveBeenCalled();
    await click(button());
    expect(session.sign).toHaveBeenCalledWith(
        once,
        expect.any(AbortSignal),
        expect.any(Function)
    );
    expect(host.textContent).toContain("Collected");
});

test("a shared limit can be paused, resumed or removed without replacing it", async () => {
    let paused = false;
    const pause = jest.fn((value: boolean) => {
        paused = value;
    });
    const { session } = panel(true, { paused: () => paused, pause });
    session.limit.mockReturnValue({
        cap,
        remaining: 2_500_000n,
        expires: start + 360,
    });
    session.review.mockResolvedValue(quote(false));
    await price();
    expect(toggle().checked).toBe(true);
    expect(host.querySelector('input[type="range"]')).toBeNull();
    expect(host.querySelector("#budget-left").textContent).toContain(
        "$2.50 of $3 left"
    );
    await click(toggle());
    expect(pause).toHaveBeenLastCalledWith(true);
    expect(toggle().checked).toBe(false);
    expect(host.querySelector("#budget-left").textContent).toContain("Paused");
    await price();
    await click(toggle());
    expect(pause).toHaveBeenLastCalledWith(false);
    expect(toggle().checked).toBe(true);
    expect(session.clear).not.toHaveBeenCalled();
    await click(host.querySelector(".limit .link"));
    expect(session.clear).toHaveBeenCalledTimes(1);
    expect(session.sign).not.toHaveBeenCalled();
});

test("a low balance keeps the estimate visible and offers a single funding action", async () => {
    const { session, access } = panel();
    session.review.mockRejectedValue(
        new sessions.InsufficientBalance(250_000n, 735_000n, start + 45)
    );
    await price();
    expect(host.querySelector("#checkout-balance").textContent).toBe("$0.25");
    expect(host.querySelector("#bird-price").textContent).toBe("$0.74");
    expect(button().textContent).toBe("Add funds");
    expect(host.querySelector(".pay-source button")).toBeNull();
    await click(button());
    expect(access.addFunds).toHaveBeenCalledTimes(1);
    expect(session.sign).not.toHaveBeenCalled();
});

test("changing the switch in either direction invalidates the earlier price", async () => {
    const { session } = panel();
    session.review
        .mockResolvedValueOnce({ ...quote(false), once: true })
        .mockResolvedValueOnce(quote(true))
        .mockResolvedValueOnce({ ...quote(false), once: true });
    await price();
    expect(button().textContent).toContain("Observe onchain");
    await click(toggle());
    expect(button().disabled).toBe(true);
    await price();
    expect(button().textContent).toBe("Pay & Set Limit");
    await click(toggle());
    expect(button().disabled).toBe(true);
    await price();
    expect(button().textContent).toBe("Observe onchain · $2.20");
    expect(session.review.mock.calls.map((args) => args[1])).toEqual([
        "once",
        cap,
        "once",
    ]);
    expect(session.sign).not.toHaveBeenCalled();
});

test("the limit opens without extra copy and keeps guidance for custom amounts", async () => {
    panel();
    const portrait = host.querySelector(".hero img");
    expect(portrait.getAttribute("src")).toBe(
        "https://birdsspaces.nyc3.cdn.digitaloceanspaces.com/sanctuaries/2/birds/3/idle-01.webp"
    );
    expect(portrait.getAttribute("alt")).toBe("Robin · Park");
    expect(host.textContent).not.toContain("If you need ETH");
    expect(host.textContent).not.toContain("Tempo + Ethereum");
    expect(toggle().hasAttribute("aria-describedby")).toBe(false);
    expect(button().disabled).toBe(true);
    expect(host.textContent).not.toContain("Set a limit to see the price.");
    await click(toggle());
    const slider = host.querySelector('input[type="range"]');
    expect(host.querySelector(".bird-limit").textContent).not.toMatch(
        /Tempo|Ethereum/
    );
    expect(host.querySelector(".hero img")).toBe(portrait);
    expect(slider.getAttribute("aria-label")).toBe("Spending limit");
    expect(slider.hasAttribute("aria-describedby")).toBe(false);
    expect(host.querySelector("#limit-terms")).toBeNull();
    await click(host.querySelector('[aria-label="Edit $3 limit"]'));
    const entry = host.querySelector('input[inputmode="decimal"]');
    expect(button().disabled).toBe(true);
    expect(host.querySelector(".cap-editor").textContent).toContain("Done");
    expect(entry.getAttribute("aria-describedby")).toBe("limit-terms");
    expect(host.querySelector("#limit-terms").textContent).toContain(
        "$0.05 to $15"
    );
});

test("the slider opts into a visit limit and gets an all-in quote without signing", async () => {
    const { session, access } = panel();
    session.review.mockResolvedValue(quote(true, 5_000_000n));
    expect(toggle().checked).toBe(false);
    expect(access.connect).not.toHaveBeenCalled();
    await click(toggle());
    const five = Array.from(host.querySelectorAll("button")).find(
        (el) => el.textContent === "$5"
    );
    await click(five);
    expect(session.review).not.toHaveBeenCalled();
    expect(button().disabled).toBe(true);
    await price();
    expect(session.review).toHaveBeenCalledTimes(1);
    expect(session.review).toHaveBeenCalledWith(
        sighting,
        5_000_000n,
        expect.any(AbortSignal)
    );
    expect(host.textContent).toContain("15 min");
    expect(consent()).toBeNull();
    expect(button().textContent).toBe("Pay & Set Limit");
    expect(host.querySelector("#bird-price").textContent).toBe("$2.31");
    expect(button().disabled).toBe(false);
    expect(host.textContent).not.toContain("Tempo balance");
    expect(host.textContent).not.toContain("Fund Ethereum");
    const details = host.querySelector("details");
    expect(details.open).toBe(false);
    expect(details.textContent).toContain(owner);
    expect(details.textContent).toContain("2.125 OUSD");
    expect(details.textContent).toContain("Privy swap");
    expect(details.textContent).toContain("OUSD on Tempo → ETH on Ethereum");
    expect(details.textContent).toContain("Balance + wallet");
    expect(host.querySelector("footer").textContent).not.toMatch(
        /OUSD|ETH|Tempo|Relay|Privy/
    );
    await click(toggle());
    expect(host.textContent).not.toContain(owner);
    expect(session.sign).not.toHaveBeenCalled();
});

test("an observation paid entirely from the balance shows a single source", async () => {
    const { session } = panel();
    session.review.mockResolvedValue({
        ...quote(true),
        funding: { ...funding, output: sighting.fee + gas },
    });
    await click(toggle());
    await price();
    expect(host.querySelector("details").textContent).toContain(
        "Balance · Est. total with fees"
    );
    expect(session.sign).not.toHaveBeenCalled();
});

test("one click approves the exact swap and sighting and never a second swap", async () => {
    const { session, finish } = panel();
    const first = quote(true);
    session.review.mockResolvedValue(first);
    session.sign.mockResolvedValue(topUpReceipt);
    session.finishPurchase.mockResolvedValue(observationReceipt);
    session.check
        .mockResolvedValueOnce({
            step: "funding",
            record: { ...topUpReceipt.record, status: "delivered" },
        })
        .mockResolvedValueOnce({
            step: "observation",
            record: { ...observationReceipt.record, status: "confirmed" },
        });
    await click(toggle());
    await price();
    expect(host.querySelector("footer").textContent).toContain(
        "If the bird moves, any converted funds stay in your wallet."
    );
    expect(session.sign).not.toHaveBeenCalled();
    await click(button());
    expect(session.sign).toHaveBeenCalledTimes(1);
    expect(session.finishPurchase).toHaveBeenCalledTimes(1);
    expect(session.finishPurchase).toHaveBeenCalledWith(
        first,
        session.sign.mock.calls[0][1],
        expect.any(Function)
    );
    expect(session.review).toHaveBeenCalledTimes(1);
    expect(session.check).toHaveBeenCalledTimes(2);
    expect(host.textContent).toContain("Collected");
    expect(host.querySelector("a").href).toBe(
        "https://etherscan.io/tx/" + hash("dd")
    );
    expect(button()).toBeNull();
    await click(host.querySelector('[aria-label="Close"]'));
    expect(finish).toHaveBeenCalledWith(true);
});

test("if the swap settles outside approval, show the ETH without resubmission", async () => {
    const { session } = panel();
    session.review.mockResolvedValue(quote(true));
    session.sign.mockResolvedValue(topUpReceipt);
    session.check.mockResolvedValue({
        step: "funding",
        record: {
            ...topUpReceipt.record,
            status: "delivered",
            delivered: funding.output,
        },
    });
    await click(toggle());
    await price();
    await click(button());
    expect(host.textContent).toContain("Observation paused");
    const details = host.querySelector("details");
    expect(details.open).toBe(false);
    expect(details.textContent).toContain("0.00101 ETH");
    expect(details.textContent).toContain("bird-swap");
    expect(host.querySelector(".content > p").textContent).toContain(
        "No observation was recorded"
    );
    expect(button().textContent).toBe("Review again");
    expect(session.sign).toHaveBeenCalledTimes(1);
    expect(session.review).toHaveBeenCalledTimes(1);
});

test("an active limit prices existing ETH even when its budget impact is zero", async () => {
    const { session } = panel();
    session.limit.mockReturnValue({
        cap,
        remaining: 900000n,
        expires: start + 360,
    });
    session.review.mockResolvedValue({ ...quote(false), debit: 0n, total: 0n });
    advance(1000);
    await price();
    expect(button().textContent).toBe("Observe onchain · $2.20");
    expect(toggle()).toBeNull();
    expect(host.querySelector("details").textContent).toContain("Remove limit");
    expect(host.textContent).not.toContain("I checked");
    expect(host.querySelector("footer small").textContent).toBe(
        "From wallet · Est. total with fees"
    );
    expect(host.querySelector("details").textContent).toContain(
        "Wallet ETH on Ethereum"
    );
    expect(session.sign).not.toHaveBeenCalled();
});

test.each([
    "preview-jwt-token",
    "swap-permission",
    "swap-gas",
    "untrusted provider response",
])("technical diagnostics stay out of the payment alert (%s)", async (code) => {
    const { session } = panel();
    session.review.mockRejectedValue(new Error(code));
    await click(toggle());
    await price();
    const alert = host.querySelector('[role="alert"]');
    expect(alert.textContent).not.toMatch(
        /OUSD|ETH|Tempo|Relay|Privy|JWT|untrusted/
    );
    expect(host.textContent).not.toContain("untrusted");
    const advanced = host.querySelector("details");
    expect(advanced.open).toBe(false);
    if (code === "preview-jwt-token")
        expect(advanced.textContent).toContain("JWT");
    if (code === "swap-permission")
        expect(advanced.textContent).toContain("ETH in your wallet");
    expect(session.sign).not.toHaveBeenCalled();
});

test("a quote arriving after the limit changed cannot be used", async () => {
    const { session } = panel();
    let done: (q: Review) => void;
    session.review.mockReturnValueOnce(new Promise((r) => (done = r)));
    await click(toggle());
    await price();
    await click(toggle());
    await act(async () => done(quote(true)));
    expect(button().disabled).toBe(true);
    expect(session.sign).not.toHaveBeenCalled();
});

test("an expired or replaced grant cannot be used by a previously priced button", async () => {
    const { session } = panel();
    const limit = { cap, remaining: cap, expires: start + 360 };
    session.limit.mockReturnValue(limit);
    session.review.mockResolvedValue(quote(false));
    advance(1000);
    await price();
    expect(button().textContent).toContain("Observe onchain");
    session.limit.mockReturnValue({ ...limit, remaining: 2_800_000n });
    await click(button());
    expect(button().textContent).toBe("Refresh total");
    expect(session.sign).not.toHaveBeenCalled();
    session.limit.mockReturnValue(undefined);
    advance(1000);
    expect(toggle().checked).toBe(false);
    expect(button().textContent).toBe("Refresh total");
    expect(session.review).toHaveBeenCalledTimes(1);
    expect(session.sign).not.toHaveBeenCalled();
});

test("expired prices can only be refreshed, never paid", async () => {
    const { session } = panel();
    session.review.mockImplementation(async () => quote(true));
    await click(toggle());
    await price();
    advance(45_000);
    expect(button().textContent).toBe("Refresh total");
    await click(button());
    expect(session.review).toHaveBeenCalledTimes(2);
    expect(session.sign).not.toHaveBeenCalled();
});

test("a bird with a missing picture falls back to Oncyber's own", () => {
    panel();
    const portrait = host.querySelector(".bird-art img");
    act(() => {
        portrait.dispatchEvent(new Event("error"));
    });
    expect(portrait.getAttribute("src")).toBe("/game-media/birds/3.webp");
});

test("an earlier observation is settled first, and then this bird gets its price", async () => {
    const { session, access } = panel();
    const ziggy = {
        step: "observation",
        record: {
            ...observationReceipt.record,
            sighting: { ...sighting, bird: 44, name: "Ziggy" },
        },
    };
    session.unresolved.mockReturnValueOnce(ziggy);
    session.check.mockResolvedValueOnce(ziggy).mockResolvedValueOnce({
        ...ziggy,
        record: { ...ziggy.record, status: "confirmed" },
    });
    session.review.mockResolvedValue({ ...quote(false), once: true });
    await price();
    expect(access.follow).toHaveBeenCalledTimes(1);
    expect(button().textContent).toBe("Confirming Ziggy…");
    expect(button().disabled).toBe(true);
    expect(host.querySelector(".hero h2").textContent).toBe("Robin");
    expect(session.review).not.toHaveBeenCalled();
    await act(async () => {
        jest.advanceTimersByTime(4000);
    });
    await price();
    expect(session.review).toHaveBeenCalledTimes(1);
    expect(button().textContent).toBe("Observe onchain · $2.20");
    expect(session.sign).not.toHaveBeenCalled();
});

test("a payment saved before a reload is only ever read, and never repeated", async () => {
    const { session, access, finish } = panel();
    session.unresolved.mockReturnValue(topUpReceipt);
    session.check.mockResolvedValue(topUpReceipt);
    await price();
    expect(host.textContent).toContain("Waiting for confirmation.");
    expect(button().textContent).toBe("Paying…");
    expect(button().disabled).toBe(true);
    // It stops looking after a while, and then leaves the asking to them.
    for (let i = 0; i < 110; i++)
        await act(async () => {
            jest.advanceTimersByTime(20_000);
        });
    expect(session.check).toHaveBeenCalledTimes(105);
    expect(host.textContent).toContain("No confirmation yet.");
    expect(button().textContent).toBe("Check receipt");
    await click(button());
    await price();
    expect(access.follow).toHaveBeenCalledTimes(2);
    expect(session.check).toHaveBeenCalledTimes(106);
    expect(session.review).not.toHaveBeenCalled();
    expect(session.sign).not.toHaveBeenCalled();
    await click(host.querySelector('[aria-label="Close"]'));
    expect(finish).toHaveBeenCalledWith(false);
});
