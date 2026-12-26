/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { balanceChanged, useAccountWallet } from "../commerce/accountWallet";
import type { BirdFundingAccess } from "../commerce/mainnet/visit";
import { BirdCheckout } from "./BirdCheckout";
import { watchBirds } from "./host";
import * as sessions from "./session";

jest.mock("./host", () => ({ watchBirds: jest.fn() }));
jest.mock("../commerce/accountWallet", () => ({
    balanceChanged: jest.fn(),
    useAccountWallet: jest.fn(() => ({ mainnet: true, amount: "$4.18" })),
}));
jest.mock("../commerce/CommerceSignIn", () => () => null);

const dialog = HTMLDialogElement.prototype;
const { show, showModal, close } = dialog;
const previousAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
let root: ReturnType<typeof createRoot>;
const host = document.createElement("div");
const frame = document.createElement("iframe");
beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    Object.assign(dialog, {
        show: jest.fn(),
        showModal: jest.fn(),
        close: jest.fn(),
    });
    document.body.append(host, frame);
    root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
    frame.remove();
    Object.assign(dialog, { show, showModal, close });
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = previousAct;
    jest.restoreAllMocks();
    jest.useRealTimers();
});

function mount(funding?: () => BirdFundingAccess) {
    const bridge = jest.mocked(watchBirds).mockReturnValue(jest.fn());
    const owner = "0x" + "11".repeat(20);
    const wallet = {
        address: owner,
        once: jest.fn(),
        sendCashout: jest.fn(),
        addFunds: jest.fn(),
        dispose: jest.fn(),
    };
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
    };
    jest.spyOn(sessions, "birdSession").mockReturnValue(session);
    const verified = {
        wallet,
        balance: jest.fn(async () => 4_180_000n),
        photoPaid: jest.fn(),
    };
    const park = {
        funding,
        connect: jest.fn(async () => verified),
        funds: { current: jest.fn(), start: jest.fn(), remove: jest.fn() },
        persistent: true,
        paused: jest.fn(() => false),
        pause: jest.fn(),
        restore: undefined,
        inline: jest.fn(() => false),
        current: jest.fn((w) => w === wallet),
        release: jest.fn(),
    };
    act(() =>
        root.render(
            <BirdCheckout
                frame={{ current: frame }}
                account="player"
                birdVisit={{
                    current: {
                        openBirdReview: () => park,
                        followBird: jest.fn(),
                    },
                }}
                onBusyChange={jest.fn()}
            />
        )
    );
    const present = bridge.mock.calls[0][2];
    let end: () => void;
    act(() => {
        end = present(
            {
                sanctuary: 2,
                bird: 44,
                name: "Ziggy",
                place: "The Last Light",
                fee: 441540000000000n,
                block: 135,
            },
            () => end()
        );
    });
    const panel = document.querySelector("[data-birdwatch]");
    const add = panel.querySelector<HTMLButtonElement>(
        '[aria-label="Add funds"]'
    );
    return { wallet, session, park, panel, add, verified };
}

function quote(
    owner: string,
    sighting: sessions.Review["bird"]["sighting"],
    balance: bigint
) {
    const expires = Math.floor(Date.now() / 1000) + 45;
    return {
        once: true,
        expires,
        bird: {
            owner,
            sighting,
            gas: 10000n,
            expires,
            balance: 1000000000000000n,
        },
        balance,
        rate: 160_000_000_000n,
        debit: 707000n,
        total: 707000n,
        cap: 15000000n,
        remaining: 15000000n,
    } satisfies sessions.Review;
}

function withPicker() {
    const access = {
        walletFunding: false,
        embeddedFunding: true,
        readBalance: jest.fn(async () => 4_180_000n),
        addEmbeddedFunds: jest.fn(async () => undefined),
    } satisfies BirdFundingAccess;
    const funding = jest.fn(() => access);
    return { ...mount(funding), funding, access };
}

const action = () =>
    document.querySelector<HTMLButtonElement>("[data-main-action]");
const advance = (ms: number) =>
    act(async () => {
        jest.advanceTimersByTime(ms);
    });

test("opening the picker never funds or signs and only an increased balance returns to a fresh Ziggy quote", async () => {
    const { wallet, access, add, session, funding, park } = withPicker();
    session.review.mockImplementationOnce(async (sighting) =>
        quote(session.owner, sighting, 4_180_000n)
    );
    await advance(450);
    expect(session.review).toHaveBeenCalledTimes(1);
    await act(async () => add.click());
    expect(funding).toHaveBeenCalledWith(wallet);
    expect(access.readBalance).toHaveBeenCalledTimes(1);
    expect(access.addEmbeddedFunds).not.toHaveBeenCalled();
    expect(wallet.addFunds).not.toHaveBeenCalled();
    const choose = action();
    expect(choose.textContent).toBe("Choose payment method");
    await act(async () => {
        choose.click();
        choose.click();
    });
    expect(access.addEmbeddedFunds).toHaveBeenCalledTimes(1);
    expect(access.addEmbeddedFunds).toHaveBeenCalledWith(
        expect.any(AbortSignal),
        undefined
    );
    expect(action().textContent).toBe("Check balance");
    await advance(5000);
    expect(document.querySelector("[data-funding]")).not.toBeNull();
    expect(session.review).toHaveBeenCalledTimes(1);
    expect(balanceChanged).not.toHaveBeenCalled();
    access.readBalance.mockResolvedValue(9_180_000n);
    session.review.mockImplementationOnce(async (sighting) =>
        quote(session.owner, sighting, 9_180_000n)
    );
    await advance(5000);
    expect(document.querySelector("[data-funding]")).toBeNull();
    expect(document.querySelector("[data-birdwatch]").textContent).toContain(
        "Ziggy"
    );
    expect(balanceChanged).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".pay-source").textContent).toContain(
        "+$5.00 received"
    );
    await advance(450);
    expect(session.review).toHaveBeenCalledTimes(2);
    expect(document.querySelector("#checkout-balance").textContent).toBe(
        "$9.18"
    );
    expect(access.addEmbeddedFunds).toHaveBeenCalledTimes(1);
    expect(wallet.addFunds).not.toHaveBeenCalled();
    expect(park.funds.start).not.toHaveBeenCalled();
    expect(session.sign).not.toHaveBeenCalled();
    expect(session.finishPurchase).not.toHaveBeenCalled();
});

test("a wallet that never answers allows checking the balance without submitting twice", async () => {
    const { access, add, session } = withPicker();
    access.addEmbeddedFunds.mockImplementation(
        () => new Promise<undefined>(() => {})
    );
    await act(async () => add.click());
    await act(async () => action().click());
    expect(action().disabled).toBe(true);
    await advance(90_000);
    expect(action().textContent).toBe("Check balance");
    await act(async () => action().click());
    expect(access.addEmbeddedFunds).toHaveBeenCalledTimes(1);
    expect(session.sign).not.toHaveBeenCalled();
});

test("a newly pending transfer after opening the picker blocks the next funding click", async () => {
    const { access, add, session, wallet } = withPicker();
    await act(async () => add.click());
    expect(action().textContent).toBe("Choose payment method");
    session.unresolved.mockReturnValue({
        step: "funding",
        record: { status: "pending" },
    });
    await act(async () => action().click());
    expect(action().textContent).toBe("Check balance");
    await act(async () => action().click());
    expect(access.addEmbeddedFunds).not.toHaveBeenCalled();
    expect(wallet.addFunds).not.toHaveBeenCalled();
    expect(session.sign).not.toHaveBeenCalled();
    expect(balanceChanged).not.toHaveBeenCalled();
});

test("Back from funding preserves the auto-pay toggle and unsaved custom limit", async () => {
    const { access, add, session, park } = withPicker();
    const toggle = () =>
        document.querySelector<HTMLInputElement>('input[role="switch"]');
    const draft = () =>
        document.querySelector<HTMLInputElement>(".cap-editor input");
    await act(async () => toggle().click());
    await act(async () =>
        document
            .querySelector<HTMLButtonElement>('[aria-label="Edit $3 limit"]')
            .click()
    );
    act(() => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value"
        ).set.call(draft(), "7.25");
        draft().dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => add.click());
    expect(action().textContent).toBe("Choose payment method");
    await act(async () =>
        document.querySelector<HTMLButtonElement>('[aria-label="Back"]').click()
    );
    expect(toggle().checked).toBe(true);
    expect(draft().value).toBe("7.25");
    expect(action().disabled).toBe(true);
    await advance(500);
    expect(session.review).not.toHaveBeenCalled();
    expect(access.addEmbeddedFunds).not.toHaveBeenCalled();
    expect(park.funds.start).not.toHaveBeenCalled();
    expect(session.sign).not.toHaveBeenCalled();
});

test("Ziggy displays the signed-in preview before opening a signer and can be funded without a limit", async () => {
    const { panel, add, wallet, park, session } = mount();
    expect(useAccountWallet).toHaveBeenCalledWith("player", true);
    expect(panel.textContent).toContain("$4.18");
    expect(park.connect).not.toHaveBeenCalled();
    expect(wallet.addFunds).not.toHaveBeenCalled();
    await act(async () => add.click());
    expect(park.connect).toHaveBeenCalledTimes(1);
    expect(wallet.addFunds).toHaveBeenCalledWith(expect.any(AbortSignal));
    expect(balanceChanged).toHaveBeenCalledTimes(1);
    expect(park.funds.start).not.toHaveBeenCalled();
    expect(session.sign).not.toHaveBeenCalled();
});

test("a current quote shows the verified dollar balance and funding discards the quote", async () => {
    const { panel, add, session, wallet } = mount();
    session.review.mockImplementationOnce(async (sighting) =>
        quote(session.owner, sighting, 4_999_333n)
    );
    await act(async () => {
        jest.advanceTimersByTime(450);
    });
    expect(panel.querySelector("#checkout-balance").textContent).toBe("$5.00");
    expect(panel.querySelector("#bird-price").textContent).toContain("$");
    await act(async () => add.click());
    expect(wallet.addFunds).toHaveBeenCalledTimes(1);
    expect(panel.querySelector("#bird-price").textContent).not.toContain("$");
    expect(session.sign).not.toHaveBeenCalled();
});

test("closing Ziggy while the wallet connects drops the funding request", async () => {
    const { panel, add, wallet, park, verified } = mount();
    let resolve: (value: typeof verified) => void;
    park.connect.mockImplementationOnce(
        () =>
            new Promise((done) => {
                resolve = done;
            })
    );
    await act(async () => add.click());
    expect(park.connect).toHaveBeenCalledTimes(1);
    act(() =>
        panel.querySelector<HTMLButtonElement>('[aria-label="Close"]').click()
    );
    await act(async () => resolve(verified));
    expect(wallet.addFunds).not.toHaveBeenCalled();
    expect(balanceChanged).not.toHaveBeenCalled();
    expect(park.release).toHaveBeenCalledTimes(1);
});

test("a pending receipt blocks opening the funding provider", async () => {
    const { add, session, wallet } = mount();
    session.unresolved.mockReturnValueOnce({
        step: "funding",
        record: { status: "pending" },
    });
    await act(async () => add.click());
    expect(session.unresolved).toHaveBeenCalled();
    expect(wallet.addFunds).not.toHaveBeenCalled();
    expect(balanceChanged).not.toHaveBeenCalled();
    expect(session.sign).not.toHaveBeenCalled();
});

test("a lost wallet gesture waits for a fresh click before trying again", async () => {
    const { panel, add, wallet, session } = mount();
    wallet.addFunds.mockRejectedValueOnce(Error("unavailable"));
    await act(async () => add.click());
    expect(panel.textContent).toContain("Select Add funds again");
    expect(wallet.addFunds).toHaveBeenCalledTimes(1);
    expect(balanceChanged).not.toHaveBeenCalled();
    expect(session.sign).not.toHaveBeenCalled();
});
