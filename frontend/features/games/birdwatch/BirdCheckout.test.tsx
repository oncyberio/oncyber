/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { BirdCheckout, ObservationPanel } from "./BirdCheckout";
import { balanceChanged } from "../commerce/accountWallet";
import type { BirdSession, Review } from "./session";
import * as sessions from "./session";
import { watchBirds } from "./host";

jest.mock("./host", () => ({ watchBirds: jest.fn() }));
jest.mock("../commerce/accountWallet", () => ({ balanceChanged: jest.fn() }));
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
    document.body.append(host);
    root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
    Object.assign(dialog, { show, showModal, close });
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = previousAct;
    jest.useRealTimers();
});

function panel(signedIn = true) {
    const finish = jest.fn();
    const session = {
        owner,
        limit: jest.fn(),
        clear: jest.fn(),
        unresolved: jest.fn(),
        review: jest.fn(),
        sign: jest.fn(),
        check: jest.fn(),
    } satisfies BirdSession;
    const access = {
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
        unresolved: jest.fn(),
        review: jest.fn(async () => quote(false)),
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
        connect: jest.fn(async () => ({ wallet, balance })),
        current: jest.fn((w) => w === wallet),
        release: jest.fn(),
    };
    const openBirdReview = jest.fn(() => review);
    const busy = jest.fn();
    try {
        act(() =>
            root.render(
                <BirdCheckout
                    frame={{ current: frame }}
                    account="player"
                    birdVisit={{ current: { openBirdReview } }}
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
        await click(panel.querySelector("footer button"));
        expect(review.connect).toHaveBeenCalledTimes(1);
        expect(factory).toHaveBeenCalledWith(
            wallet,
            balance,
            expect.any(Function),
            "player"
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
    } finally {
        frame.remove();
        factory.mockRestore();
    }
});

test("signed-out visitors see Oncyber sign-in without a wallet connection, limit or payment action", async () => {
    const { access, session, finish } = panel(false);
    expect(host.textContent).toContain("Sign in to Oncyber");
    expect(host.textContent).toContain("Robin · Park");
    expect(dialog.show).toHaveBeenCalled();
    expect(toggle()).toBeNull();
    expect(button()).toBeNull();
    await click(host.querySelector('[aria-label="Close"]'));
    expect(finish).toHaveBeenCalledWith(false);
    expect(access.connect).not.toHaveBeenCalled();
    expect(session.review).not.toHaveBeenCalled();
    expect(session.sign).not.toHaveBeenCalled();
});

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
    expect(entry.getAttribute("aria-describedby")).toBe("limit-terms");
    expect(host.querySelector("#limit-terms").textContent).toContain(
        "$0.05 to $15"
    );
});

test("the shared limit starts off and an explicit selection only requests a review", async () => {
    const { session, access } = panel();
    session.review.mockResolvedValue(quote(true, 5_000_000n));
    expect(toggle().getAttribute("aria-label")).toBe("Spending limit");
    expect(toggle().checked).toBe(false);
    expect(button().disabled).toBe(true);
    await click(button());
    expect(access.connect).not.toHaveBeenCalled();
    await click(toggle());
    expect(button().disabled).toBe(false);
    expect(host.querySelector('[aria-label="Edit $3 limit"]')).not.toBeNull();
    const five = Array.from(host.querySelectorAll("button")).find(
        (el) => el.textContent === "$5"
    );
    await click(five);
    expect(session.review).not.toHaveBeenCalled();
    await click(toggle());
    expect(button().disabled).toBe(true);
    await click(toggle());
    await click(button());
    expect(session.review).toHaveBeenCalledWith(
        sighting,
        5_000_000n,
        expect.any(AbortSignal)
    );
    expect(host.textContent).toContain("Allow up to $5 for 15 minutes");
    expect(host.textContent).not.toContain("across both chains");
    expect(consent().checked).toBe(false);
    expect(button().disabled).toBe(true);
    expect(session.sign).not.toHaveBeenCalled();
});

test("funding never records an observation without a second review, checkbox and click", async () => {
    const { session, finish } = panel();
    const first = quote(true),
        second = quote(false);
    session.review.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    session.sign
        .mockImplementationOnce(async () => {
            session.limit.mockReturnValue({
                cap,
                remaining: second.remaining,
                expires: start + 900,
            });
            return topUpReceipt;
        })
        .mockResolvedValueOnce(observationReceipt);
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
    await click(button());
    expect(host.textContent).toContain(owner);
    expect(host.textContent).toContain("Swap with Privy");
    expect(host.textContent).not.toContain("Max Ethereum gas");
    expect(host.textContent).toContain("2.125 OUSD");
    expect(button().textContent).toContain("Fund with");
    expect(consent().closest("footer")).toBe(button().closest("footer"));
    expect(consent().checked).toBe(false);
    expect(button().disabled).toBe(true);
    await click(button());
    expect(session.sign).not.toHaveBeenCalled();
    await click(consent());
    expect(button().disabled).toBe(false);
    expect(session.sign).not.toHaveBeenCalled();
    await click(button());
    expect(session.sign).toHaveBeenCalledTimes(1);
    expect(session.sign.mock.calls[0][0]).toBe(first);
    expect(session.review).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain("Ethereum funded");
    expect(button().textContent).toBe("Review observation");
    expect(host.textContent).toContain("bird-swap");
    expect(host.querySelector("a")).toBeNull();
    expect(finish).not.toHaveBeenCalled();
    await click(button());
    expect(session.review).toHaveBeenCalledTimes(2);
    expect(session.review).toHaveBeenLastCalledWith(
        sighting,
        cap,
        expect.any(AbortSignal)
    );
    expect(host.textContent).toContain("I checked the bird and cost");
    expect(button().textContent).toBe("Pay & observe");
    expect(consent().checked).toBe(false);
    expect(button().disabled).toBe(true);
    await click(button());
    expect(session.sign).toHaveBeenCalledTimes(1);
    await click(consent());
    expect(session.sign).toHaveBeenCalledTimes(1);
    await click(button());
    expect(session.sign).toHaveBeenCalledTimes(2);
    expect(session.sign.mock.calls[1][0]).toBe(second);
    expect(session.check).toHaveBeenCalledTimes(2);
    expect(balanceChanged).toHaveBeenCalledTimes(2);
    expect(host.textContent).toContain("Observation recorded");
    expect(host.querySelector("a").href).toBe(
        "https://etherscan.io/tx/" + hash("dd")
    );
    expect(button().textContent).toBe("Done");
    await click(button());
    expect(finish).toHaveBeenCalledWith(true);
});

test("an expired checked quote cannot carry consent to the next review", async () => {
    const { session } = panel();
    session.review.mockImplementation(async () => quote(true));
    await click(toggle());
    await click(button());
    await click(consent());
    expect(button().disabled).toBe(false);
    advance(45_000);
    expect(consent()).toBeNull();
    expect(button().textContent).toBe("Refresh review");
    await click(button());
    expect(session.review).toHaveBeenCalledTimes(2);
    expect(consent().checked).toBe(false);
    expect(button().disabled).toBe(true);
    expect(session.sign).not.toHaveBeenCalled();
});

test("a recovered observation shows its own portrait and name", async () => {
    const { session } = panel();
    session.unresolved.mockReturnValue({
        step: "observation",
        record: {
            ...observationReceipt.record,
            sighting: { ...sighting, bird: 44, name: "Ziggy" },
        },
    });
    await click(toggle());
    await click(button());
    const portrait = host.querySelector(".bird-art img");
    expect(portrait.getAttribute("src")).toMatch(
        /\/sanctuaries\/2\/birds\/44\/idle-01\.webp$/
    );
    act(() => {
        portrait.dispatchEvent(new Event("error"));
    });
    expect(portrait.getAttribute("src")).toBe("/game-media/birds/44.webp");
    expect(portrait.getAttribute("alt")).toBe("Ziggy · Bird #44");
    expect(host.querySelector(".hero p").textContent).toBe("Ziggy · Park");
    expect(session.review).not.toHaveBeenCalled();
});

test("a saved pending transfer only permits checking its receipt", async () => {
    const { session, finish } = panel();
    session.unresolved.mockReturnValue(topUpReceipt);
    session.check.mockResolvedValue(topUpReceipt);
    await click(toggle());
    await click(button());
    expect(button().textContent).toBe("Check receipt");
    await click(button());
    expect(session.check).toHaveBeenCalledTimes(1);
    expect(session.review).not.toHaveBeenCalled();
    expect(session.sign).not.toHaveBeenCalled();
    await click(host.querySelector('[aria-label="Close"]'));
    expect(finish).toHaveBeenCalledWith(false);
});
