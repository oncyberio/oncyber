/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { CheckoutSheet, MainnetCheckout } from "./MainnetCheckout";
import * as visits from "./visit";
import * as fundingWallet from "./walletFunding";
import * as fundingProviders from "./fundingProviders";
import * as fundingBalances from "./fundingBalances";
import * as fundingOptions from "./fundingOptions";
import { solanaId } from "./fundingAssets";
import { CHAIN } from "./terms";
import * as accountWallet from "../accountWallet";
import { mainnetVisit, type State } from "./visit";
import { MAX_CAP, OUSD, RECIPIENT } from "./terms";

jest.mock("./terms", () => ({
    ...jest.requireActual("./terms"),
    ORIGIN: globalThis.location.origin,
}));

jest.mock("../ConfirmAccount", () => ({
    ConfirmAccount: ({ onConfirmed }) => (
        <>
            <p>You stay signed in</p>
            <button onClick={onConfirmed}>Confirm</button>
        </>
    ),
}));
// Opening a checkout fetches the wallet's code ahead. Its own test stands in
// for the provider, and Jest would keep the real one it had seen here.
const mockAskEarly = jest.fn();
jest.mock("../moments/sepolia/EmbeddedTempo", () => ({
    askEarly: (account: string) => mockAskEarly(account),
    connectEmbedded: jest.fn(),
}));
// The real one loads its part of the page on demand.
jest.mock("next/dynamic", () => (load) => {
    const { lazy, Suspense } = jest.requireActual("react");
    const Part = lazy(async () => ({ default: await load() }));
    return (props) => (
        <Suspense fallback={null}>
            <Part {...props} />
        </Suspense>
    );
});

const dialog = HTMLDialogElement.prototype;
const { show, showModal, close } = dialog;
const previousAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
let root: ReturnType<typeof createRoot>;
const host = document.body;
const container = document.createElement("div");

beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    dialog.show = jest.fn();
    dialog.showModal = jest.fn();
    dialog.close = jest.fn();
    host.append(container);
    root = createRoot(container);
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
    dialog.show = show;
    dialog.showModal = showModal;
    dialog.close = close;
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = previousAct;
});

function checkout(initial: Partial<State> = {}) {
    const visit = {
        ...mainnetVisit(jest.fn(), () => true, jest.fn()),
        init: jest.fn(),
        close: jest.fn(),
        back: jest.fn(),
        confirm: jest.fn(),
        checkAllowance: jest.fn(),
        cancelAllowanceCheck: jest.fn(),
        pause: jest.fn(),
        connect: jest.fn(),
        fund: jest.fn(),
        dismissUnconfirmed: jest.fn(),
        checkAgain: jest.fn(),
        chooseEmbedded: jest.fn(),
        revoke: jest.fn(),
        addEmbeddedFunds: jest.fn(),
        stop: jest.fn(),
    };
    function render(changes: Partial<State>, paid = false) {
        const view = { open: true, ready: true, buying: true, ...changes };
        act(() =>
            root.render(
                <CheckoutSheet
                    visit={visit}
                    view={view}
                    closing={paid}
                    paid={paid}
                />
            )
        );
    }
    render(initial);
    return { visit, render };
}

function button(name: string) {
    return Array.from(host.querySelectorAll("button")).find(
        (el) =>
            (el.getAttribute("aria-label") || el.textContent.trim()) === name
    );
}

const checkbox = () =>
    host.querySelector<HTMLInputElement>('input[type="checkbox"]');
const slider = () =>
    host.querySelector<HTMLInputElement>('input[type="range"]');
const enter = (input: HTMLInputElement, amount: string) => {
    act(() => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value"
        ).set.call(input, amount);
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
};
const selectLimit = (position: string) => enter(slider(), position);
const pay = "Pay 2¢";

describe("one-shot hosted checkout", () => {
    const env = process.env;
    const offer = () => ({
        action: "buy" as const,
        request: "popup",
        product: "lemonade",
        finish: jest.fn(),
    });
    beforeEach(() => {
        process.env = { ...env, NEXT_PUBLIC_GAME_TEMPO_EMBEDDED: "1" };
        jest.useFakeTimers();
    });
    afterEach(() => {
        jest.useRealTimers();
        process.env = env;
    });
    test.each([
        ["0x" + "12".repeat(20), "username", "0x1212…1212"],
        ["GoogleUser42", "@player", "@player"],
        ["GoogleUser42", "googleuser42", "Google account"],
        ["GoogleUser42", undefined, "Google account"],
    ])(
        "shows only the trusted site's payer for %s",
        (account, hostedUsername, label) => {
            const original = visits.mainnetVisit;
            const factory = jest
                .spyOn(visits, "mainnetVisit")
                .mockImplementation((_load, _active, notify, options) =>
                    original(
                        () => new Promise<never>(() => {}),
                        () => true,
                        notify,
                        options
                    )
                );
            try {
                act(() =>
                    root.render(
                        <MainnetCheckout
                            account={account}
                            hostedUsername={hostedUsername}
                            hostedOffer={offer()}
                        />
                    )
                );
                act(() => jest.advanceTimersByTime(1));
                expect(host.textContent).toContain("Paying as " + label);
                expect(host.textContent.toLowerCase()).not.toContain(
                    account.toLowerCase()
                );
                expect(checkbox()).toBeNull();
            } finally {
                factory.mockRestore();
            }
        }
    );
    test("Strict Mode and focus changes submit one offer to review without opening Manage", () => {
        const hostedOffer = offer();
        const suggest = jest.fn(),
            manage = jest.fn(),
            resume = jest.fn();
        const original = visits.mainnetVisit;
        const factory = jest
            .spyOn(visits, "mainnetVisit")
            .mockImplementation((...args) => ({
                ...original(...args),
                suggest,
                manage,
                resume,
            }));
        try {
            act(() =>
                root.render(
                    <React.StrictMode>
                        <MainnetCheckout
                            account="player"
                            hostedOffer={hostedOffer}
                        />
                    </React.StrictMode>
                )
            );
            expect(suggest).not.toHaveBeenCalled();
            act(() => {
                window.dispatchEvent(new Event("focus"));
                jest.advanceTimersByTime(1);
                window.dispatchEvent(new Event("focus"));
            });
            expect(suggest).toHaveBeenCalledTimes(1);
            expect(suggest).toHaveBeenCalledWith(hostedOffer);
            expect(factory.mock.calls[0][3]).toMatchObject({
                account: "player",
                hostedOffer,
                gameVisit: false,
                connectEmbedded: expect.any(Function),
            });
            expect(manage).not.toHaveBeenCalled();
            expect(resume).not.toHaveBeenCalled();
            expect(hostedOffer.finish).not.toHaveBeenCalled();
        } finally {
            factory.mockRestore();
        }
    });
    test.each([
        { account: undefined, mode: "1", frame: undefined },
        { account: "player", mode: "", frame: undefined },
        { account: "player", mode: "1", frame: { current: null } },
    ])(
        "refuses untrusted checkout combinations",
        ({ account, mode, frame }) => {
            const hostedOffer = offer();
            const onClose = jest.fn();
            process.env.NEXT_PUBLIC_GAME_TEMPO_EMBEDDED = mode;
            act(() =>
                root.render(
                    <React.StrictMode>
                        <MainnetCheckout
                            account={account}
                            frame={frame}
                            hostedOffer={hostedOffer}
                            onClose={onClose}
                        />
                    </React.StrictMode>
                )
            );
            act(() => jest.advanceTimersByTime(1));
            expect(hostedOffer.finish).toHaveBeenCalledTimes(1);
            expect(hostedOffer.finish).toHaveBeenCalledWith({
                ok: false,
                reason: "unavailable",
            });
            expect(onClose).toHaveBeenCalledTimes(1);
            expect(host.querySelector("dialog")).toBeNull();
        }
    );
});

test.each([
    { account: "player", mode: "1", asked: [["player"]] },
    { account: "player", mode: "", asked: [] },
    { account: undefined, mode: "1", asked: [] },
])(
    "fetches the wallet ahead only when it will be used",
    async ({ account, mode, asked }) => {
        const env = process.env;
        const visit = mainnetVisit(jest.fn(), () => true, jest.fn());
        let ahead: () => void;
        const factory = jest
            .spyOn(visits, "mainnetVisit")
            .mockImplementationOnce((_load, _active, _update, options) => {
                ahead = options.preload;
                return visit;
            });
        process.env = { ...env, NEXT_PUBLIC_GAME_TEMPO_EMBEDDED: mode };
        mockAskEarly.mockClear();
        try {
            act(() => root.render(<MainnetCheckout account={account} />));
            expect(mockAskEarly).not.toHaveBeenCalled();
            await act(async () => ahead());
            await act(async () => {});
            expect(mockAskEarly.mock.calls).toEqual(asked);
        } finally {
            process.env = env;
            factory.mockRestore();
        }
    }
);

test("refreshes the profile once per embedded balance change or confirmed purchase", () => {
    const account = "player";
    const receipt = "0x" + "34".repeat(32);
    const changed = jest.fn();
    const visit = mainnetVisit(jest.fn(), () => true, jest.fn());
    let update: (state: State) => void;
    const factory = jest
        .spyOn(visits, "mainnetVisit")
        .mockImplementationOnce((_load, _active, notify) => {
            update = notify;
            return { ...visit, manage: jest.fn() };
        });
    const show = (patch: Partial<State>) =>
        act(() => update({ open: false, account, embedded: true, ...patch }));
    window.addEventListener("oc.tempo.balance", changed);
    try {
        act(() => root.render(<MainnetCheckout account={account} />));
        show({ account: "previous", balance: 100n });
        show({ embedded: false, balance: 100n });
        show({});
        expect(changed).not.toHaveBeenCalled();
        show({ balance: 0n });
        show({ balance: 0n, funding: true });
        expect(changed).toHaveBeenCalledTimes(1);
        show({ balance: 100000n });
        show({ balance: 100000n, receipt, needsReview: true });
        show({ receipt, needsReview: true });
        expect(changed).toHaveBeenCalledTimes(2);
        show({ receipt, needsReview: false });
        show({ receipt, notice: "Paid" });
        expect(changed).toHaveBeenCalledTimes(3);
    } finally {
        factory.mockRestore();
        window.removeEventListener("oc.tempo.balance", changed);
    }
});

test("only a verified purchase appears beneath the account after the sheet exits", () => {
    jest.useFakeTimers();
    const visit = mainnetVisit(jest.fn(), () => true, jest.fn());
    let update: (state: State) => void;
    const factory = jest
        .spyOn(visits, "mainnetVisit")
        .mockImplementationOnce((_load, _active, notify) => {
            update = notify;
            return { ...visit, resume: jest.fn() };
        });
    const onActivity = jest.fn();
    const frame = { current: null };
    const show = (state: State) =>
        act(() => update({ account: "player", embedded: true, ...state }));
    try {
        act(() =>
            root.render(
                <MainnetCheckout
                    account="player"
                    frame={frame}
                    onActivity={onActivity}
                />
            )
        );
        show({ open: false, receipt: "pending", needsReview: true });
        show({ open: false, account: "old", purchase: {} });
        show({ open: true, buying: true, ready: true, owner: eligible.owner });
        show({ open: false, purchase: { fee: 1000n } });
        expect(onActivity).not.toHaveBeenCalled();
        expect(button("Paid 2¢")).toBeDefined();
        act(() => jest.advanceTimersByTime(1000));
        expect(host.querySelector("dialog")).toBeNull();
        expect(host.querySelector('[role="status"]')).toBeNull();
        expect(onActivity).toHaveBeenLastCalledWith(
            expect.objectContaining({ paid: true, fee: "−0.1¢" })
        );
        show({ open: false });
        expect(onActivity).toHaveBeenLastCalledWith(undefined);
        show({ open: false, purchase: { automatic: true } });
        expect(onActivity).toHaveBeenLastCalledWith(
            expect.objectContaining({ paid: true, automatic: true })
        );
        const grant = {
            address: eligible.owner,
            remaining: 6_979_978n,
            expires: 1900000000,
        };
        show({
            open: true,
            ...eligible,
            buying: true,
            grant,
            busy: "Checking…",
        });
        expect(onActivity).toHaveBeenLastCalledWith({
            limit: expect.objectContaining({
                props: expect.objectContaining({ "data-limit": "active" }),
            }),
        });
        show({ open: false, grant, purchase: { fee: 1000n } });
        expect(onActivity).toHaveBeenLastCalledWith({
            limit: expect.anything(),
        });
        act(() => jest.advanceTimersByTime(1000));
        expect(onActivity).toHaveBeenLastCalledWith(
            expect.objectContaining({ limit: expect.anything(), paid: true })
        );
        // A bird's receipt says nothing about the sheet that is closing.
        show({ open: true, ...eligible, buying: true, grant });
        show({
            open: false,
            grant,
            purchase: { automatic: true, bird: { name: "Ziggy" } },
        });
        expect(host.querySelector("dialog")).not.toBeNull();
        expect(button("Paid 2¢")).toBeUndefined();
        act(() => jest.advanceTimersByTime(1000));
        expect(host.querySelector("dialog")).toBeNull();
        expect(onActivity).toHaveBeenLastCalledWith(
            expect.objectContaining({ limit: expect.anything(), paid: true })
        );
    } finally {
        factory.mockRestore();
        jest.useRealTimers();
    }
});

test("the sheet uses both frontend Aeonik registrations before the open fallback", () => {
    checkout();
    const stack = getComputedStyle(host.querySelector("dialog"))
        .getPropertyValue("--oc-font")
        .split(",")
        .map((name) => name.trim());
    expect(stack.slice(0, 3)).toEqual([
        '"Oncyber Sans"',
        '"Aeonik"',
        '"SpaceGrotesk"',
    ]);
});

test("the clear area around the checkout belongs to the modal and only dismisses it", () => {
    const { visit } = checkout();
    expect(dialog.showModal).toHaveBeenCalledTimes(1);
    // jsdom can't compute pseudo-element styles. Check the open rule,
    // including the override for the shared sidebar's shade animation.
    const backdrop = Array.from(document.styleSheets)
        .flatMap((sheet) => Array.from(sheet.cssRules))
        .find((rule) => rule.cssText.includes("[open]::backdrop"));
    expect(backdrop?.cssText).toContain("background: transparent");
    expect(backdrop?.cssText).toContain("animation: none");
    act(() => host.querySelector("aside").click());
    expect(visit.close).not.toHaveBeenCalled();
    act(() => host.querySelector("dialog").click());
    expect(visit.close).toHaveBeenCalledTimes(1);
    expect(visit.confirm).not.toHaveBeenCalled();
});

test("the default approval buys one drink only", () => {
    const { visit } = checkout();
    expect(checkbox().checked).toBe(false);
    act(() => button(pay).click());
    expect(visit.confirm).toHaveBeenCalledWith(false);
});

test("opting into the limit changes the review without approving it", () => {
    const { visit, render } = checkout({ rememberAvailable: true });
    const initial = button(pay);
    expect(initial.getAttribute("aria-describedby")).toBe("drink-terms");
    act(() => checkbox().click());
    expect(button(pay)).toBe(initial);
    expect(initial.disabled).toBe(true);
    expect(document.getElementById("drink-price").textContent).toBe("2¢");
    expect(initial.textContent).toBe(pay);
    expect(initial.getAttribute("aria-describedby")).toBe(
        "drink-price lemonade-cap drink-terms"
    );
    expect(host.textContent).toContain("Includes this drink and fees");
    expect(host.textContent).toContain("7 days on this browser");
    expect(host.textContent).toContain("Fee up to 0.5¢");
    expect(visit.confirm).not.toHaveBeenCalled();
    selectLimit("1");
    expect(visit.checkAllowance).toHaveBeenLastCalledWith(55000n);
    render({
        rememberAvailable: true,
        allowanceCheck: "standard",
        allowanceCap: 55000n,
    });
    expect(button(pay)).toBe(initial);
    act(() => initial.click());
    expect(visit.confirm).toHaveBeenCalledWith(true, 55000n);
});

test("funding is a separate step and returning never charges the player", () => {
    const { visit, render } = checkout();
    const action = button(pay);
    act(() => button("Add funds").click());
    expect(visit.connect).toHaveBeenCalledTimes(1);
    expect(visit.fund).not.toHaveBeenCalled();
    const owner = "0x" + "12".repeat(20);
    render({ funding: true, owner });
    expect(host.textContent).toContain("10¢ covers 4 drinks");
    expect(host.textContent).toContain(owner);
    expect(host.textContent).not.toContain(RECIPIENT);
    expect(button(pay)).toBeUndefined();
    expect(checkbox()).toBeNull();
    expect(button("Deposit OUSD")).toBe(action);
    act(() => button("Deposit OUSD").click());
    expect(visit.fund).toHaveBeenCalledTimes(1);
    act(() => button("Back").click());
    expect(button(pay)).not.toBe(action);
    expect(action.isConnected).toBe(false);
    expect(button(pay).disabled).toBe(false);
    expect(host.textContent).toContain(RECIPIENT);
    expect(host.textContent).not.toContain(owner);
    expect(visit.confirm).not.toHaveBeenCalled();
});

test("the player can stop a stalled deposit without submitting again", () => {
    const { visit } = checkout({
        funding: true,
        owner: "0x" + "12".repeat(20),
        busy: "Opening wallet…",
    });
    expect(button("Deposit OUSD")).toBeUndefined();
    expect(button(pay)).toBeUndefined();
    act(() => button("Stop waiting").click());
    expect(visit.stop).toHaveBeenCalledTimes(1);
    expect(visit.confirm).not.toHaveBeenCalled();
    expect(visit.fund).not.toHaveBeenCalled();
});

test("an unresolved payment only guards the ordinary checkout", () => {
    const { visit } = checkout({
        checking: true,
        receipt: "0x" + "34".repeat(32),
    });
    expect(host.querySelector("h2").textContent).toBe("Cold lemonade");
    expect(button("Check payment")).toBeUndefined();
    expect(button(pay)).toBeUndefined();
    expect(button("Add funds")).toBeUndefined();
    expect(checkbox()).toBeNull();
    expect(host.querySelector("[data-main-action]")).toBe(
        button("I reviewed my activity")
    );
    act(() => button("I reviewed my activity").click());
    expect(visit.dismissUnconfirmed).toHaveBeenCalledTimes(1);
    expect(visit.confirm).not.toHaveBeenCalled();
});

test("a drink whose receipt is late is looked for again, not written off", () => {
    const receipt = "0x" + "34".repeat(32);
    const { visit } = checkout({ checking: true, awaiting: true, receipt });
    expect(host.textContent).toContain("Your payment was sent.");
    expect(host.textContent).not.toContain("A previous payment");
    expect(button("I reviewed my activity")).toBeUndefined();
    expect(button(pay)).toBeUndefined();
    expect(
        host.querySelector<HTMLAnchorElement>("#payment-status a").href
    ).toBe("https://explore.tempo.xyz/tx/" + receipt);
    expect(host.querySelector("[data-main-action]")).toBe(
        button("Check again")
    );
    act(() => button("Check again").click());
    expect(visit.checkAgain).toHaveBeenCalledTimes(1);
    expect(visit.dismissUnconfirmed).not.toHaveBeenCalled();
});

test.each([false, true])(
    "an unconnected player has one game wallet, including on a failed allowance restore (%s)",
    (restoreProblem) => {
        const { visit } = checkout({ embeddedAvailable: true, restoreProblem });
        expect(host.textContent).toContain("Balance");
        expect(host.textContent).not.toMatch(
            /Use Tempo Wallet|Use game wallet|Continue with Privy|Open Tempo Wallet/
        );
        expect(Boolean(button("Check again"))).toBe(restoreProblem);
        expect(button(pay)).toBeDefined();
        expect(checkbox()).toBeNull();
        expect(visit.chooseEmbedded).not.toHaveBeenCalled();
        act(() => button(pay).click());
        expect(visit.confirm).toHaveBeenCalledWith(false);
        expect(visit.chooseEmbedded).not.toHaveBeenCalled();
        act(() => button("Add funds").click());
        expect(visit.chooseEmbedded).toHaveBeenCalledWith(true);
        expect(visit.confirm).toHaveBeenCalledTimes(1);
        expect(visit.connect).not.toHaveBeenCalled();
    }
);

const firstPress = {
    account: "player",
    embeddedAvailable: true,
    proposedLimit: { park: true, persistent: true },
    opening: true,
};
test("the first frame offers a priced, editable limit and stays modal as the wallet connects", () => {
    const { visit, render } = checkout({ ...firstPress, ready: false });
    const action = button(pay);
    expect(action.disabled).toBe(false);
    expect(checkbox().disabled).toBe(false);
    act(() => checkbox().click());
    const input = slider();
    input.focus();
    selectLimit("10");
    render({ ...firstPress, connectingEmbedded: true });
    expect(button(pay)).toBe(action);
    expect(action.disabled).toBe(false);
    expect(document.activeElement).toBe(input);
    expect(dialog.showModal).toHaveBeenCalledTimes(1);
    expect(dialog.show).not.toHaveBeenCalled();
    expect(visit.checkAllowance).not.toHaveBeenCalled();
    act(() => action.click());
    expect(visit.confirm).toHaveBeenCalledWith(true, 100000n);
    render({ ...firstPress, busy: "Paying 2¢…", pressed: true });
    expect(button("Close").disabled).toBe(false);
    act(() => button("Stop waiting").click());
    expect(visit.stop).toHaveBeenCalledTimes(1);
});

test("the verified balance triggers a review without moving the selected amount", () => {
    const { visit, render } = checkout(firstPress);
    act(() => checkbox().click());
    selectLimit("10");
    const input = slider();
    render({ ...firstPress, ...eligible, opening: false });
    expect(slider()).toBe(input);
    expect(visit.checkAllowance).toHaveBeenCalledWith(100000n);
    expect(button(pay).disabled).toBe(true);
    render({
        ...firstPress,
        ...eligible,
        opening: false,
        allowanceCap: 100000n,
        allowanceCheck: "standard",
    });
    expect(button(pay).disabled).toBe(false);
    expect(visit.confirm).not.toHaveBeenCalled();
});

test("an account check that arrived first stays hidden until the player presses Pay", async () => {
    const waiting = {
        ...firstPress,
        opening: false,
        confirming: "wallet" as const,
    };
    const { visit, render } = checkout(waiting);
    await act(async () => {});
    expect(button("Confirm").closest("[hidden]")).not.toBeNull();
    act(() => button(pay).click());
    expect(visit.confirm).toHaveBeenCalledWith(false, 75000n, undefined);
    render({ ...waiting, pressed: true });
    expect(button("Confirm").closest("[hidden]")).toBeNull();
    expect(button(pay)).toBeUndefined();
    expect(checkbox().disabled).toBe(true);
});

test.each([true, false])(
    "a wallet setup issue leaves one clear exit and no sign-in loop (buying %s)",
    (buying) => {
        const { visit, render } = checkout({ embeddedAvailable: true, buying });
        render({
            embeddedAvailable: true,
            buying,
            walletIssue: "wallet-setup",
        });
        expect(host.querySelector('[role="alert"]').textContent).toContain(
            "Oncyber hasn’t finished setting up game wallets"
        );
        expect(host.textContent).not.toMatch(
            /sign.in|Add funds|Open wallet|Continue|Pay 2¢|MetaMask/i
        );
        render({ embeddedAvailable: true, buying, walletIssue: "wallet-link" });
        expect(host.querySelector('[role="alert"]').textContent).toContain(
            "verify this game wallet for your Oncyber account. No funds moved."
        );
        expect(host.textContent).not.toMatch(
            /Link existing|sign.in|Privy|migrat/i
        );
        expect(button("Back to game")).toBeUndefined();
        expect(button("Done")).toBeUndefined();
        expect(host.querySelector("[data-main-action]")).toBeNull();
        act(() => button("Close").click());
        expect(visit.close).toHaveBeenCalledTimes(1);
        expect(visit.chooseEmbedded).not.toHaveBeenCalled();
        expect(visit.confirm).not.toHaveBeenCalled();
    }
);

test("an existing direct allowance retains its funding and revoke controls", () => {
    const view = {
        owner: spending,
        embeddedAvailable: true,
        grant: { address: spending, remaining: 79600n, expires: 1900000000 },
    };
    const { visit, render } = checkout(view);
    expect(checkbox().checked).toBe(true);
    expect(button("Open wallet")).toBeUndefined();
    act(() => button("Remove allowance").click());
    expect(visit.revoke).toHaveBeenCalledTimes(1);
    act(() => button("Add funds").click());
    expect(visit.connect).toHaveBeenCalledWith();
    render({ ...view, funding: true });
    expect(button("Deposit OUSD")).toBeDefined();
    expect(visit.chooseEmbedded).not.toHaveBeenCalled();
    expect(visit.confirm).not.toHaveBeenCalled();
});

test("funding the embedded account has an address fallback and stays separate from Pay", () => {
    const view = {
        embedded: true,
        embeddedFunding: true,
        owner: "0x" + "12".repeat(20),
        balance: 0n,
    };
    const { visit, render } = checkout({ ...view, funding: true });
    expect(host.querySelector(".funding-source").textContent).toBe(
        "FromCard or wallet"
    );
    expect(host.querySelectorAll(".route-row")).toHaveLength(1);
    expect(host.querySelector(".funding-details").textContent).toContain(
        "Destination"
    );
    expect(host.querySelector(".funding-details bdi").textContent).toBe(
        "0x1212…1212"
    );
    expect(host.querySelector(".funding-details").hasAttribute("open")).toBe(
        false
    );
    expect(host.querySelector(".money input")).toBeNull();
    expect(host.textContent).not.toContain("Open Tempo Wallet");
    act(() => button("Choose payment method").click());
    expect(visit.addEmbeddedFunds).toHaveBeenCalledTimes(1);
    render({ ...view, funding: true, deposit: "received" });
    expect(button("Choose payment method")).toBeUndefined();
    expect(button("Check balance")).toBeDefined();
    render({ ...view, funding: true, balance: 100000n });
    expect(button("Back to checkout")).toBeUndefined();
    expect(visit.back).toHaveBeenCalledTimes(1);
    expect(button(pay)).toBeDefined();
    expect(visit.confirm).not.toHaveBeenCalled();
    render({ ...view, balance: 100000n });
    expect(checkbox()).toBeNull();
    act(() => button(pay).click());
    expect(visit.confirm).toHaveBeenCalledWith(false);
    expect(visit.connect).not.toHaveBeenCalled();
    expect(visit.fund).not.toHaveBeenCalled();
});

const eligible = {
    account: "player",
    owner: "0x" + "12".repeat(20),
    balance: 4923621n,
    embedded: true,
    visitAllowanceAvailable: true,
};

test("the wallet balance and plus open funding without starting a payment", () => {
    const { visit, render } = checkout(eligible);
    const add = button("Add funds");
    expect(add.textContent).toBe("Balance$4.92");
    expect(add.querySelector("[data-cyberloop-form]")).not.toBeNull();
    expect(
        document.getElementById(add.getAttribute("aria-describedby"))
            .textContent
    ).toBe("$4.92");
    act(() => {
        add.querySelector(".add svg").dispatchEvent(
            new MouseEvent("click", { bubbles: true })
        );
    });
    expect(visit.connect).toHaveBeenCalledTimes(1);
    expect(visit.confirm).not.toHaveBeenCalled();
    expect(visit.fund).not.toHaveBeenCalled();
    render({ ...eligible, balance: 0n });
    expect(host.querySelector(".pay-source .line").textContent).toBe(
        "Balance$0.00"
    );
    expect(host.querySelector(".pay-source button")).toBeNull();
    expect(host.querySelector("[data-main-action]")).toBe(button("Add funds"));
    expect(button(pay)).toBeUndefined();
    render({ ...eligible, balance: undefined });
    expect(button("Add funds").textContent).toBe("BalanceChecking…");
    expect(button("Add funds").getAttribute("aria-describedby")).toBe(
        "checkout-balance"
    );
    render({ ...eligible, balance: undefined, balanceStatus: "failed" });
    expect(button("Add funds").textContent).toBe("BalanceUnavailable");
    expect(button("Retry balance")).toBeDefined();
});

test("Luna discloses a non-expiring limit before opt-in and after restoration", () => {
    const options = { ...eligible, parkBudget: true, persistentPark: true };
    const { render } = checkout(options);
    expect(checkbox().checked).toBe(false);
    expect(host.textContent).not.toContain("Lemonade & bird observation");
    expect(host.querySelector("#refill-hint")).toBeNull();
    act(() => checkbox().click());
    expect(host.textContent).toContain("No expiry");
    expect(host.textContent).not.toContain("On this browser");
    expect(slider().getAttribute("aria-describedby")).toBe("limit-terms");
    expect(host.querySelector("#limit-terms").textContent).toBe(
        "will be used in this game without confirmation"
    );
    render({
        ...options,
        grant: {
            address: eligible.owner,
            cap: 7000000n,
            remaining: 6979978n,
            expires: Number.MAX_SAFE_INTEGER,
        },
    });
    expect(host.textContent).toContain("until spent or removed");
    expect(host.querySelector("#budget-left time")).toBeNull();
    expect(host.textContent).not.toContain("Invalid Date");
});

test("the visit limit is off by default and only applies after review and Pay", () => {
    const { visit, render } = checkout(eligible);
    expect(host.textContent).toContain("Balance");
    expect(host.textContent).not.toContain("4.92 OUSD");
    expect(checkbox().checked).toBe(false);
    expect(checkbox().getAttribute("role")).toBe("switch");
    expect(slider().disabled).toBe(true);
    expect(slider().closest('[aria-hidden="true"]')).toBeTruthy();
    expect(host.textContent).toContain("15 minutes");
    expect(host.textContent).not.toContain("7 days");
    act(() => checkbox().click());
    expect(slider().disabled).toBe(false);
    expect(slider().closest('[aria-hidden="true"]')).toBeNull();
    expect([slider().min, slider().max, slider().step]).toEqual([
        "0",
        "64",
        "1",
    ]);
    expect(slider().getAttribute("aria-valuetext")).toContain("7.5¢");
    expect(visit.checkAllowance).toHaveBeenCalledTimes(1);
    expect(visit.confirm).not.toHaveBeenCalled();
    const action = button(pay);
    expect(action.disabled).toBe(true);
    render({ ...eligible, allowanceCheck: "standard", allowanceCap: 75000n });
    expect(action.disabled).toBe(false);
    selectLimit("10");
    expect(action.disabled).toBe(true);
    expect(button(pay)).toBe(action);
    expect(slider().getAttribute("aria-valuetext")).toContain("4 drinks");
    expect(visit.checkAllowance).toHaveBeenLastCalledWith(100000n);
    act(() => action.click());
    expect(visit.confirm).not.toHaveBeenCalled();
    render({ ...eligible, allowanceCheck: "standard", allowanceCap: 100000n });
    expect(action.disabled).toBe(false);
    act(() => action.click());
    expect(visit.confirm).toHaveBeenCalledWith(true, 100000n);
    render({ ...eligible, message: "Try again." });
    expect(checkbox().checked).toBe(false);
    expect(button(pay).disabled).toBe(false);
    act(() => button(pay).click());
    expect(visit.confirm).toHaveBeenLastCalledWith(false);
});

test("the $15 maximum is reviewed as one limit and never triggers a top-up", () => {
    const { visit, render } = checkout(eligible);
    act(() => checkbox().click());
    selectLimit(slider().max);
    expect(slider().getAttribute("aria-valuetext")).toBe(
        "$15 total, covers 600 drinks with fees"
    );
    expect(visit.checkAllowance).toHaveBeenLastCalledWith(MAX_CAP);
    const action = button(pay);
    render({ ...eligible, allowanceCap: 100000n, allowanceCheck: "standard" });
    expect(action.disabled).toBe(true);
    render({ ...eligible, allowanceCap: MAX_CAP, allowanceCheck: "standard" });
    expect(action.disabled).toBe(true);
    render({ ...eligible, allowanceCap: MAX_CAP, allowanceCheck: "review" });
    expect(host.textContent).toContain("Review the full $15 limit");
    expect(action.disabled).toBe(false);
    act(() => button("$15").click());
    expect(visit.checkAllowance).toHaveBeenCalledTimes(2);
    expect(visit.cancelAllowanceCheck).toHaveBeenCalledTimes(1);
    expect(button("Top up balance")).toBeUndefined();
    expect(button("Add funds")).toBeDefined();
    act(() => action.click());
    expect(visit.confirm).toHaveBeenCalledWith(true, 15_000_000n);
    expect(visit.connect).not.toHaveBeenCalled();
    expect(visit.fund).not.toHaveBeenCalled();
});

test("custom dollar entry supports half cents and cannot approve a stale or invalid amount", () => {
    const { visit, render } = checkout(eligible);
    act(() => checkbox().click());
    render({ ...eligible, allowanceCap: 75000n, allowanceCheck: "standard" });
    act(() => button("Edit 7.5¢ limit").click());
    const input = host.querySelector<HTMLInputElement>(
        '[aria-label="Custom auto-pay limit in dollars"]'
    );
    expect(input.value).toBe("0.075");
    expect(button(pay).disabled).toBe(true);
    for (const invalid of [
        "",
        "0.04",
        "0.051",
        "1.234",
        "15.005",
        "-5",
        "1e1",
        "$5",
        "15.0001",
    ]) {
        enter(input, invalid);
        expect(button("Done").disabled).toBe(true);
    }
    enter(input, "14,995");
    act(() => button("Done").click());
    expect(visit.checkAllowance).toHaveBeenLastCalledWith(14995000n);
    expect(slider().getAttribute("aria-valuetext")).toContain("$14.995");
    expect(button(pay).disabled).toBe(true);
    render({ ...eligible, allowanceCap: 14995000n, allowanceCheck: "review" });
    expect(button(pay).disabled).toBe(false);
    act(() => button("Edit $14.995 limit").click());
    act(() => button("Cancel").click());
    expect(visit.checkAllowance).toHaveBeenCalledTimes(3);
    expect(visit.confirm).not.toHaveBeenCalled();
});

describe("Luna auto-pay draft while choosing a funding source", () => {
    const luna = { ...eligible, parkBudget: true, persistentPark: true };
    const funding = { ...luna, funding: true };
    function openFunding() {
        const checkoutState = checkout(luna);
        act(() => checkbox().click());
        act(() => button("$15").click());
        checkoutState.render({
            ...luna,
            allowanceCap: MAX_CAP,
            allowanceCheck: "review",
        });
        act(() => button("Add funds").click());
        checkoutState.visit.checkAllowance.mockClear();
        checkoutState.render(funding);
        return checkoutState;
    }
    test("Back rechecks the same cap and waits for a new payment click", () => {
        const { visit, render } = openFunding();
        act(() => button("Choose network").click());
        act(() => button("Back").click());
        expect(visit.back).not.toHaveBeenCalled();
        expect(visit.checkAllowance).not.toHaveBeenCalled();
        act(() => button("Back").click());
        render(luna);
        expect(checkbox().checked).toBe(true);
        expect(slider().getAttribute("aria-valuetext")).toMatch(/^\$15 /);
        expect(visit.checkAllowance).toHaveBeenCalledTimes(1);
        expect(visit.checkAllowance).toHaveBeenCalledWith(MAX_CAP);
        expect(button(pay).disabled).toBe(true);
        expect(visit.confirm).not.toHaveBeenCalled();
        expect(visit.addEmbeddedFunds).not.toHaveBeenCalled();
        render({ ...luna, allowanceCap: MAX_CAP, allowanceCheck: "review" });
        act(() => button(pay).click());
        expect(visit.confirm).toHaveBeenCalledWith(true, MAX_CAP);
        render({ ...luna, message: "Payment cancelled" });
        expect(checkbox().checked).toBe(false);
        expect(visit.checkAllowance).toHaveBeenCalledTimes(1);
    });
    test("Back preserves unfinished custom input without checking or applying it", () => {
        const { visit, render } = checkout(luna);
        const entry = () =>
            host.querySelector<HTMLInputElement>(".cap-editor input");
        act(() => checkbox().click());
        act(() => button("Edit 7.5¢ limit").click());
        enter(entry(), "7.25");
        act(() => button("Add funds").click());
        visit.checkAllowance.mockClear();
        render(funding);
        act(() => button("Back").click());
        render(luna);
        expect(checkbox().checked).toBe(true);
        expect(entry().value).toBe("7.25");
        expect(button(pay).disabled).toBe(true);
        expect(visit.checkAllowance).not.toHaveBeenCalled();
        expect(visit.confirm).not.toHaveBeenCalled();
    });
    test.each([
        ["account", { account: "another-player" }],
        ["wallet", { owner: "0x" + "41".repeat(20) }],
        ["pending deposit", { deposit: "received" as const }],
    ] as const)("changing %s invalidates the draft", (_, change) => {
        const { visit, render } = openFunding();
        render({ ...funding, ...change });
        act(() => button("Back").click());
        expect(checkbox().checked).toBe(false);
        if ("owner" in change || "account" in change)
            expect(slider().getAttribute("aria-valuetext")).toContain("7.5¢");
        expect(visit.checkAllowance).not.toHaveBeenCalled();
        expect(visit.confirm).not.toHaveBeenCalled();
    });
    test("pagehide drops the draft and a confirmed deposit cannot restore it", () => {
        const { visit, render } = openFunding();
        act(() => window.dispatchEvent(new Event("pagehide")));
        act(() => button("Back").click());
        expect(checkbox().checked).toBe(false);
        render(luna);
        act(() => checkbox().click());
        act(() => button("Add funds").click());
        visit.checkAllowance.mockClear();
        render(funding);
        render({ ...funding, balance: 14_891_234n });
        expect(checkbox().checked).toBe(false);
        expect(visit.checkAllowance).not.toHaveBeenCalled();
        expect(visit.confirm).not.toHaveBeenCalled();
    });
});

test("Relay funding follows the verified payer, never grants access, and waits for balance", () => {
    const popup = jest.spyOn(window, "open").mockReturnValue(null);
    try {
        const { visit, render } = checkout(eligible);
        act(() => checkbox().click());
        act(() => button("$15").click());
        act(() => button("Add funds").click());
        expect(visit.connect).toHaveBeenCalledTimes(1);
        const funding = { ...eligible, funding: true };
        render(funding);
        const input = host.querySelector<HTMLInputElement>(
            '[aria-label="Amount in dollars"]'
        );
        expect(input.value).toBe("10.07");
        expect(button("Review transfer ↗")).toBeUndefined();
        expect(button("Choose funding source")).toBeUndefined();
        act(() => button("Choose network").click());
        act(() => button("Base").click());
        const review = button("Review transfer ↗");
        expect(host.querySelector(".funding-source").textContent).toBe(
            "FromBase"
        );
        expect(host.querySelectorAll(".route-row")).toHaveLength(1);
        expect(
            host.querySelector(".funding-details").hasAttribute("open")
        ).toBe(false);
        expect(host.querySelector("footer").textContent).toContain(
            "in a new tab"
        );
        expect(host.querySelector(".funding-details").textContent).toContain(
            "USDC on Base"
        );
        enter(
            host.querySelector<HTMLInputElement>(
                '[aria-label="Amount in dollars"]'
            ),
            "15.01"
        );
        expect(review.disabled).toBe(true);
        act(() => button("$15").click());
        expect(popup).not.toHaveBeenCalled();
        expect(review.disabled).toBe(false);
        act(() => review.click());
        expect(popup).toHaveBeenCalledTimes(1);
        expect(popup).toHaveBeenCalledWith(
            expect.any(String),
            "_blank",
            "noopener,noreferrer"
        );
        const target = new URL(String(popup.mock.calls[0][0]));
        expect(target.origin + target.pathname).toBe(
            "https://relay.link/bridge/tempo"
        );
        expect(target.searchParams.get("fromChainId")).toBe("8453");
        expect(target.searchParams.get("amount")).toBe("15");
        expect(host.textContent).not.toMatch(/relay/i);
        expect(target.searchParams.get("toAddress")).toBe(eligible.owner);
        expect(target.searchParams.get("toCurrency")).toBe(OUSD.toLowerCase());
        expect(button("Check balance")).toBeDefined();
        expect(button("Back to checkout")).toBeUndefined();
        render({ ...funding, balance: 14_891_234n });
        expect(visit.back).toHaveBeenCalledTimes(1);
        expect(button("Back to checkout")).toBeUndefined();
        expect(checkbox().checked).toBe(false);
        expect(button(pay)).toBeDefined();
        act(() => checkbox().click());
        expect(slider().getAttribute("aria-valuetext")).toMatch(/^\$15 /);
        expect(button(pay).disabled).toBe(true);
        expect(visit.confirm).not.toHaveBeenCalled();
        expect(visit.addEmbeddedFunds).not.toHaveBeenCalled();
        expect(visit.fund).not.toHaveBeenCalled();
    } finally {
        popup.mockRestore();
    }
});

test("a network transfer opens the picker directly and preserves the amount on back", () => {
    const { visit } = checkout({ owner: eligible.owner, funding: true });
    act(() => button("$5").click());
    act(() => button("From another network").click());
    expect(button("Choose network")).toBeUndefined();
    expect(button("Deposit OUSD")).toBeUndefined();
    act(() => button("Back").click());
    expect(button("$5").getAttribute("aria-pressed")).toBe("true");
    act(() => button("From another network").click());
    act(() => button("Base").click());
    expect(host.querySelector<HTMLInputElement>(".money input").value).toBe(
        "5"
    );
    act(() => button("$10").click());
    act(() => button("Back").click());
    expect(button("$10").getAttribute("aria-pressed")).toBe("true");
    expect(visit.back).not.toHaveBeenCalled();
    expect(visit.confirm).not.toHaveBeenCalled();
    expect(visit.fund).not.toHaveBeenCalled();
});

test("the network picker works with an unfinished amount, but transfer review stays disabled", () => {
    checkout({ ...eligible, funding: true });
    enter(host.querySelector<HTMLInputElement>(".money input"), "");
    expect(button("Choose funding source")).toBeUndefined();
    act(() => button("Choose network").click());
    act(() => button("Base").click());
    expect(button("Review transfer ↗").disabled).toBe(true);
    act(() => button("$5").click());
    expect(button("Review transfer ↗").disabled).toBe(false);
});

test("Relay is unavailable for the merchant and does not carry a reviewed route to another account", () => {
    const funding = { ...eligible, funding: true };
    const { render } = checkout(funding);
    expect(button("Choose funding source")).toBeUndefined();
    act(() => button("Choose network").click());
    act(() => button("Solana").click());
    expect(button("Review transfer ↗").disabled).toBe(false);
    render({ ...funding, owner: "0x" + "41".repeat(20) });
    expect(button("Review transfer ↗")).toBeUndefined();
    render(funding);
    expect(button("Review transfer ↗")).toBeUndefined();
    render({ ...funding, owner: RECIPIENT });
    expect(button("From another network")).toBeUndefined();
});

test("a blocked limit can be edited or turned off without paying", () => {
    const { visit, render } = checkout(eligible);
    act(() => checkbox().click());
    render({
        ...eligible,
        allowanceCheck: "block",
        allowanceCap: 75000n,
        message: "Check limit",
    });
    expect(button(pay).disabled).toBe(true);
    selectLimit("0");
    expect(slider().getAttribute("aria-valuetext")).toContain("2 drinks");
    render({ ...eligible, allowanceCheck: "review", allowanceCap: 50000n });
    expect(host.textContent).toContain("Review the full 5¢ limit");
    expect(button(pay).disabled).toBe(false);
    act(() => checkbox().click());
    expect(visit.cancelAllowanceCheck).toHaveBeenCalledTimes(2);
    expect(slider().disabled).toBe(true);
    expect(visit.confirm).not.toHaveBeenCalled();
    act(() => button(pay).click());
    expect(visit.confirm).toHaveBeenCalledWith(false);
});

test("a saved lower limit displays its own total and cannot be raised in place", async () => {
    checkout({
        ...eligible,
        buying: false,
        grant: {
            address: eligible.owner,
            expires: 1900000000,
            cap: 50000n,
            remaining: 25000n,
        },
    });
    await act(async () => {});
    expect(host.querySelector("#budget-left").textContent).toContain(
        "2.5¢ of 5¢ left"
    );
    expect(host.querySelector<HTMLElement>(".meter span").style.width).toBe(
        "50%"
    );
    expect(slider()).toBeNull();
});

test("a rejected first payment cannot restart the limit check or erase its error", () => {
    const { visit, render } = checkout(eligible);
    act(() => checkbox().click());
    render({ ...eligible, allowanceCap: 75000n, allowanceCheck: "standard" });
    act(() => button(pay).click());
    render({
        ...eligible,
        busy: "Confirm payment…",
        grant: {
            address: eligible.owner,
            cap: 75000n,
            remaining: 75000n,
            expires: 1900000000,
        },
    });
    render({ ...eligible, message: "Payment cancelled" });
    expect(visit.checkAllowance).toHaveBeenCalledTimes(1);
    expect(checkbox().checked).toBe(false);
    expect(host.textContent).toContain("Payment cancelled");
    expect(button(pay).disabled).toBe(false);
    act(() => checkbox().click());
    expect(visit.checkAllowance).toHaveBeenCalledTimes(2);
    expect(button(pay).disabled).toBe(true);
    act(() => window.dispatchEvent(new Event("pagehide")));
    expect(checkbox().checked).toBe(false);
});

test("the embedded wallet can pause and stop its current limit", async () => {
    const { visit } = checkout({
        ...eligible,
        buying: false,
        grant: {
            address: eligible.owner,
            expires: 1900000000,
            remaining: 79000n,
        },
    });
    await act(async () => {});
    expect(host.querySelector("h2").textContent).toBe("$4.92");
    expect(checkbox().checked).toBe(true);
    act(() => checkbox().click());
    expect(visit.pause).toHaveBeenCalledWith(true);
    act(() => button("Remove allowance").click());
    expect(visit.revoke).toHaveBeenCalledTimes(1);
    expect(visit.confirm).not.toHaveBeenCalled();
});

test("the pay button stays put and inert through approval, verification and success", () => {
    const { visit, render } = checkout();
    const action = button(pay);
    const toggle = checkbox();
    act(() => toggle.click());
    render({ allowanceCheck: "standard", allowanceCap: 75000n });
    expect(button(pay)).toBe(action);
    act(() => action.click());
    render({ busy: "Confirm in Tempo…" });
    expect(button("Confirm in Tempo…")).toBe(action);
    expect(button("Stop waiting")).not.toBe(action);
    expect(action.disabled).toBe(true);
    act(() => action.click());
    const grant = {
        address: "0x" + "12".repeat(20),
        expires: 1234,
        remaining: BigInt(100000),
    };
    const verifying = { busy: "Verifying payment…", grant };
    render(verifying);
    expect(checkbox()).toBe(toggle);
    expect(button("Verifying payment…")).toBe(action);
    expect(button("Paid 2¢")).toBeUndefined();
    act(() => action.click());
    render(verifying, true);
    expect(button("Paid 2¢")).toBe(action);
    expect(button("Stop waiting")).toBeUndefined();
    expect(action.disabled).toBe(true);
    act(() => action.click());
    expect(visit.confirm).toHaveBeenCalledTimes(1);
    expect(visit.stop).not.toHaveBeenCalled();
});

test.each([false, true])(
    "cash-out confirmation is tied to one quote (embedded %s)",
    (embedded) => {
        const owner = "0x" + "12".repeat(20);
        const quote = {
            owner,
            to: "0x" + "78".repeat(20),
            units: 3500000n,
            fee: 500n,
            memo: "0x" + "11".repeat(32),
            expires: Math.floor(Date.now() / 1000) + 60,
        };
        const { render, visit } = checkout();
        visit.personal.send = jest.fn();
        const review = (memo: string) =>
            render({
                owner,
                buying: false,
                embedded,
                personal: {
                    stage: "review",
                    quote: { ...quote, memo },
                    caution: !embedded,
                },
            });
        review(quote.memo);
        const send = button("Send 3.50 OUSD");
        expect(send.disabled).toBe(true);
        act(() => checkbox().click());
        expect(send.disabled).toBe(false);
        review("0x" + "22".repeat(32));
        expect(checkbox().checked).toBe(false);
        expect(send.disabled).toBe(true);
        expect(visit.personal.send).not.toHaveBeenCalled();
    }
);

test("a Privy signing prompt can take focus and returns it to the host modal", () => {
    const prior = dialog.show;
    dialog.show = jest.fn();
    try {
        const { render } = checkout({ embedded: true });
        const sheet = host.querySelector("dialog");
        const panel = sheet.querySelector("aside");
        expect(sheet.parentElement).toBe(document.body);
        expect(sheet.querySelector("h2").hasAttribute("autofocus")).toBe(true);
        const layer = Number(getComputedStyle(sheet).zIndex);
        expect(layer).toBeGreaterThan(10020);
        expect(layer).toBeLessThan(999999);
        // jsdom stubs show()/close(), leaving the dialog between modes.
        // Its panel must keep layout even during that synchronous gap.
        expect(getComputedStyle(sheet).display).toBe("flex");
        expect(getComputedStyle(sheet).visibility).toBe("hidden");
        render({ embedded: true, busy: "Confirm payment…" });
        expect(dialog.show).toHaveBeenCalledTimes(1);
        expect(host.querySelector("aside")).toBe(panel);
        render({ embedded: true });
        expect(dialog.showModal).toHaveBeenCalledTimes(2);
        expect(host.querySelector("aside")).toBe(panel);
        expect(document.activeElement).toBe(sheet.querySelector("h2"));
    } finally {
        dialog.show = prior;
    }
});

const spending = "0x" + "12".repeat(20);
const receiving = "0x" + "34".repeat(20);

test("moving from sign-in to funding leaves Privy's prompt focused until it returns", () => {
    const prior = dialog.show;
    dialog.show = jest.fn();
    const provider = document.createElement("button");
    try {
        const { render } = checkout({ embeddedAvailable: true });
        const sheet = host.querySelector("dialog");
        render({ connectingEmbedded: true, busy: "Connecting…" });
        host.append(provider);
        provider.focus();
        const funding = { embedded: true, owner: spending, funding: true };
        render({ ...funding, busy: "Checking balance…" });
        expect(document.activeElement).toBe(provider);
        expect(dialog.show).toHaveBeenCalledTimes(1);
        expect(host.querySelector("dialog")).toBe(sheet);
        render(funding);
        expect(document.activeElement).toBe(sheet.querySelector("h2"));
        expect(dialog.showModal).toHaveBeenCalledTimes(2);
    } finally {
        provider.remove();
        dialog.show = prior;
    }
});

test("funding returns automatically once idle and requires a separate purchase click", () => {
    const initial = { funding: true, owner: spending, balance: 0n };
    const { visit, render } = checkout(initial);
    const deposit = button("Deposit OUSD");
    render({ ...initial, deposit: "received" });
    expect(button("Deposit OUSD")).toBeUndefined();
    expect(button("Check balance")).toBe(deposit);
    const credited = {
        ...initial,
        deposit: "received" as const,
        balance: 300000n,
    };
    render({ ...credited, busy: "Checking balance…" });
    expect(visit.back).not.toHaveBeenCalled();
    render(credited);
    expect(host.textContent).toContain("+$0.30 received");
    expect(visit.back).toHaveBeenCalledTimes(1);
    expect(button("Back to checkout")).toBeUndefined();
    expect(deposit.isConnected).toBe(false);
    act(() => deposit.click());
    act(() => {
        button(pay).dispatchEvent(
            new MouseEvent("click", { bubbles: true, detail: 2 })
        );
    });
    expect(visit.confirm).not.toHaveBeenCalled();
    expect(visit.fund).not.toHaveBeenCalled();
    act(() => button(pay).click());
    expect(visit.confirm).toHaveBeenCalledTimes(1);
    expect(visit.confirm).toHaveBeenCalledWith(false);
});

test("funding from the wallet goes straight back to the updated wallet, with temporary feedback", async () => {
    jest.useFakeTimers();
    try {
        const wallet = {
            ...eligible,
            buying: false,
            balance: 0n,
            funding: true,
        };
        const { visit, render } = checkout(wallet);
        render({ ...wallet, balance: 300000n });
        await act(async () => {});
        expect(visit.back).toHaveBeenCalledTimes(1);
        expect(host.querySelector("h2").textContent).toBe("$0.30");
        expect(host.textContent).toContain("+$0.30 received");
        expect(button("Back to wallet")).toBeUndefined();
        expect(button("Cash out")).toBeDefined();
        act(() => jest.advanceTimersByTime(3600));
        expect(host.textContent).not.toContain("received");
        expect(host.textContent).toContain("Balance");
        expect(visit.confirm).not.toHaveBeenCalled();
    } finally {
        jest.useRealTimers();
    }
});

test("embedded funding shows the on-chain address and does not initiate a Tempo popup", () => {
    const { visit } = checkout({
        owner: spending,
        embedded: true,
        funding: true,
    });
    const details = host.querySelector("details");
    expect(details.open).toBe(false);
    act(() => details.querySelector("summary").click());
    expect(details.open).toBe(true);
    expect(details.textContent).toContain("OUSD on Tempo");
    expect(button("Deposit OUSD")).toBeUndefined();
    expect(button("Receive by address")).toBeDefined();
    expect(visit.fund).not.toHaveBeenCalled();
});

test("shortcuts select a rounded-down base-unit amount and only request review", () => {
    const { visit, render } = checkout();
    visit.personal.review = jest.fn();
    const wallet = {
        address: receiving,
        owner: spending,
        issued: 1,
        expires: 2,
        nonce: "",
        signature: "",
    };
    render({
        buying: false,
        owner: spending,
        balance: 12345679n,
        personal: { stage: "amount", wallet },
    });
    act(() => button("25%").click());
    expect(host.querySelector("input").value).toBe("3.086419");
    act(() => button("50%").click());
    expect(host.querySelector("input").value).toBe("6.172839");
    expect(visit.personal.review).not.toHaveBeenCalled();
    act(() => button("Review transfer").click());
    expect(visit.personal.review).toHaveBeenCalledWith(6172839n);
    expect(visit.confirm).not.toHaveBeenCalled();
});

test("an expired review becomes a fresh estimate, even with the confirmation already checked", () => {
    jest.useFakeTimers();
    try {
        const { visit, render } = checkout();
        const quote = {
            owner: spending,
            to: receiving,
            units: 1000000n,
            fee: 500n,
            memo: "0x" + "55".repeat(32),
            expires: Math.floor(Date.now() / 1000) + 60,
        };
        visit.personal.review = jest.fn();
        visit.personal.send = jest.fn();
        render({
            owner: spending,
            buying: false,
            personal: { stage: "review", quote, caution: true },
        });
        act(() => checkbox().click());
        expect(button("Send 1.00 OUSD").disabled).toBe(false);
        act(() => {
            jest.advanceTimersByTime(60100);
        });
        expect(button("Send 1.00 OUSD")).toBeUndefined();
        expect(checkbox()).toBeNull();
        act(() => button("Refresh estimate").click());
        expect(visit.personal.review).toHaveBeenCalledWith(1000000n);
        expect(visit.personal.send).not.toHaveBeenCalled();
        render({
            owner: spending,
            buying: false,
            personal: {
                stage: "activity",
                record: {
                    quote,
                    status: "sending",
                    started: Date.now(),
                    auto: false,
                },
            },
        });
        expect(button("I checked activity · Dismiss")).toBeUndefined();
        act(() => {
            jest.advanceTimersByTime(120100);
        });
        expect(button("I checked activity · Dismiss")).toBeDefined();
    } finally {
        jest.useRealTimers();
    }
});

test("the receipt stays in place and only interrupted transfers show a recovery warning", () => {
    const quote = {
        owner: spending,
        to: receiving,
        units: 2500000n,
        fee: 500n,
        memo: "0x" + "55".repeat(32),
        expires: Math.floor(Date.now() / 1000) + 60,
    };
    const record = {
        quote,
        status: "sending" as const,
        started: Date.now(),
        auto: false,
    };
    const wallet = {
        owner: spending,
        buying: false,
        personal: { stage: "activity" as const, record },
    };
    const { render } = checkout({ ...wallet, busy: "Sending…" });
    const hero = host.querySelector("h2");
    expect(hero.textContent).toBe("Transfer in progress");
    expect(host.textContent).not.toContain("may still settle");
    expect(host.textContent).not.toContain("Open Tempo Wallet");
    render({
        ...wallet,
        busy: "Sending…",
        personal: {
            ...wallet.personal,
            record: { ...record, status: "pending" },
        },
    });
    expect(button("Verifying transfer…")).toBeDefined();
    render({
        ...wallet,
        personal: {
            ...wallet.personal,
            record: { ...record, status: "pending" },
        },
    });
    expect(button("Check transfer")).toBeDefined();
    expect(button("Back")).toBeDefined();
    expect(button("Back to wallet")).toBeUndefined();
    render(wallet);
    expect(host.querySelector("h2")).toBe(hero);
    expect(host.textContent).toContain("may still settle");
    expect(host.textContent).toContain("Open Tempo Wallet");
    render({
        ...wallet,
        personal: {
            ...wallet.personal,
            record: { ...record, status: "verified" },
        },
    });
    expect(host.querySelector("h2")).toBe(hero);
    expect(hero.textContent).toBe("Sent to your wallet");
    expect(host.textContent).not.toContain("may still settle");
    expect(button("Back")).toBeUndefined();
    expect(button("Back to wallet")).toBeDefined();
    render({ ...wallet, personal: { record } });
    expect(
        Array.from(host.querySelectorAll("button")).filter((b) =>
            b.textContent.startsWith("Check transfer")
        )
    ).toHaveLength(1);
    expect(button("Cash out")).toBeUndefined();
});

test("the wallet rounds the running dollar remainder but keeps the chosen cap exact", () => {
    checkout({
        grant: {
            remaining: 6_979_978n,
            cap: 7_005_000n,
            expires: 1900000000,
            address: spending,
        },
    });
    const budget = host.querySelector("#budget-left");
    expect(budget.textContent).toContain("$6.98 of $7.005 left");
    expect(budget.textContent).not.toContain("drink");
    expect(checkbox().getAttribute("aria-describedby")).toBe("budget-left");
});

test.each([
    [79600n, "7.96¢ of 10¢ left · 3 drinks with fees"],
    [49000n, "4.9¢ of 10¢ left · 1 drink with fees"],
    [21000n, "2.1¢ of 10¢ left"],
] as const)(
    "the budget counts only whole drinks after reserving the maximum fee (%s)",
    (remaining, copy) => {
        checkout({
            grant: { remaining, expires: 1900000000, address: spending },
        });
        const budget = host.querySelector("#budget-left");
        expect(budget.textContent).toContain(copy);
        if (remaining === 21000n)
            expect(budget.textContent).not.toContain("drink");
        expect(button(pay).getAttribute("aria-describedby")).toBe(
            "budget-left drink-terms"
        );
    }
);

test("Manage shows the wallet while connecting and keeps the same screen for a verified zero balance", () => {
    const wallet = { buying: false, embeddedAvailable: true };
    const { render } = checkout({ ...wallet, busy: "Loading wallet…" });
    const balance = host.querySelector("h2");
    expect(balance.textContent).toBe("—");
    expect(host.textContent).toContain("Balance");
    expect(host.textContent).toContain("Verifying…");
    expect(host.textContent).not.toMatch(
        /Your wallet|Open wallet|Try again|Cash out|Add funds/
    );
    render({ ...wallet, owner: spending, embedded: true, balance: 0n });
    expect(host.querySelector("h2")).toBe(balance);
    expect(balance.textContent).toBe("$0.00");
    expect(button("Add funds")).toBeDefined();
    expect(button("Cash out")).toBeUndefined();
    expect(button("Done")).toBeUndefined();
    expect(button("Close")).toBeDefined();
    expect(button("Refresh balance")).toBeDefined();
});

test("a failed wallet connection offers a retry without offering receipt recovery or a wallet switch", () => {
    const { visit } = checkout({
        buying: false,
        needsReview: true,
        embeddedAvailable: true,
        message: "Couldn’t open your game wallet. Please try again.",
    });
    expect(host.querySelector('[role="alert"]').textContent).toContain(
        "game wallet"
    );
    expect(button("Check payment")).toBeUndefined();
    expect(button(pay)).toBeUndefined();
    expect(host.textContent).not.toMatch(
        /Open wallet|Use Tempo Wallet|Continue with Privy|Disconnect/
    );
    act(() => button("Try again").click());
    expect(visit.init).toHaveBeenCalledTimes(1);
    expect(visit.connect).not.toHaveBeenCalled();
    expect(visit.confirm).not.toHaveBeenCalled();
});

test("direct Tempo users choose when to connect", () => {
    const { visit } = checkout({ buying: false });
    expect(visit.connect).not.toHaveBeenCalled();
    act(() => button("Open wallet").click());
    expect(visit.connect).toHaveBeenCalledWith(false);
    expect(visit.chooseEmbedded).not.toHaveBeenCalled();
});

test("the spending wallet remains bound and a personal cash-out destination can be unlinked", () => {
    const wallet = {
        address: receiving,
        owner: spending,
        issued: 100,
        expires: 200,
        nonce: "test",
        signature: "signature",
    };
    const view = { buying: false, owner: spending, personal: { wallet } };
    const { render } = checkout({
        ...view,
        embedded: true,
        embeddedAvailable: true,
    });
    expect(button("Disconnect")).toBeUndefined();
    expect(button("Unlink personal wallet")).toBeDefined();
    expect(button("Cash out")).toBeDefined();
    render({ ...view, embeddedAvailable: true });
    expect(button("Disconnect")).toBeUndefined();
    expect(button("Unlink personal wallet")).toBeDefined();
    render(view);
    expect(button("Disconnect")).toBeDefined();
});

test("the profile preview only supplies a display amount before wallet verification", () => {
    const refresh = jest.fn();
    const account = jest.spyOn(accountWallet, "useAccountWallet");
    try {
        account.mockReturnValue({ mainnet: true, amount: "$4.08" } as any);
        const initial = { account: "player", embeddedAvailable: true };
        const { visit, render } = checkout(initial);
        expect(button("Add funds").textContent).toBe("Balance$4.08");
        expect(button(pay)).toBeDefined();
        expect(checkbox()).toBeNull();
        expect(visit.confirm).not.toHaveBeenCalled();
        account.mockReturnValue({
            mainnet: true,
            failed: true,
            refresh,
        } as any);
        render(initial);
        act(() => button("Retry balance").click());
        expect(refresh).toHaveBeenCalledTimes(1);
        expect(visit.chooseEmbedded).not.toHaveBeenCalled();
        render(eligible);
        expect(button("Add funds").textContent).toBe("Balance$4.92");
    } finally {
        account.mockRestore();
    }
});

test("Receive preserves the funding route and never submits a payment", async () => {
    const { visit } = checkout({
        ...eligible,
        funding: true,
        embeddedFunding: true,
    });
    act(() =>
        host.querySelector<HTMLElement>(".funding-details summary").click()
    );
    act(() => button("Choose funding source").click());
    act(() => button("Base").click());
    act(() => button("$10").click());
    act(() =>
        host.querySelector<HTMLElement>(".funding-details summary").click()
    );
    await act(async () => button("Receive by address").click());
    expect(host.querySelector("figure code").textContent).toBe(eligible.owner);
    expect(button("Review transfer ↗")).toBeUndefined();
    expect(button("Choose payment method")).toBeUndefined();
    act(() => button("Back").click());
    expect(document.activeElement).toBe(button("Receive by address"));
    expect(button("Review transfer ↗")).toBeDefined();
    expect(host.querySelector(".funding-source").textContent).toContain("Base");
    expect(host.querySelector<HTMLInputElement>(".money input").value).toBe(
        "10"
    );
    expect(visit.confirm).not.toHaveBeenCalled();
    expect(visit.fund).not.toHaveBeenCalled();
    expect(visit.addEmbeddedFunds).not.toHaveBeenCalled();
});

test("Change opens the payment method picker once without sending the network draft", () => {
    const { visit } = checkout({
        ...eligible,
        funding: true,
        embeddedFunding: true,
    });
    expect(button("Change payment method")).toBeUndefined();
    expect(button("Choose payment method")).toBeDefined();
    act(() =>
        host.querySelector<HTMLElement>(".funding-details summary").click()
    );
    act(() => button("Choose funding source").click());
    act(() => button("Base").click());
    expect(button("Choose payment method")).toBeUndefined();
    expect(button("Other payment methods")).toBeUndefined();
    act(() => button("Change payment method").click());
    expect(visit.addEmbeddedFunds).toHaveBeenCalledTimes(1);
    expect(visit.addEmbeddedFunds).toHaveBeenCalledWith();
    expect(visit.confirm).not.toHaveBeenCalled();
    expect(visit.fund).not.toHaveBeenCalled();
});

describe("wallet funding suggestions", () => {
    const sender = {
        address: receiving,
        chainId: 1,
        name: "Phantom",
        providerId: "phantom",
    };
    const walletView = {
        ...eligible,
        account: receiving,
        funding: true,
        walletFunding: true,
        embeddedFunding: true,
    };
    const ready = async () => {
        await act(async () => {});
        await act(async () => {
            jest.advanceTimersByTime(320);
        });
    };
    const prices = () =>
        jest
            .spyOn(fundingOptions, "compareFunding")
            .mockImplementation(async (accounts, balances, _owner, amount) => {
                const units = fundingOptions.fundingUnits(amount);
                const quotes = fundingOptions
                    .fundingCandidates(accounts, balances, amount)
                    .filter((r) => r.kind === "stable")
                    .map((r) => ({
                        ...r,
                        input: units.toString(),
                        inputUsd: units.toString(),
                        gas: "100",
                        gasUsd: r.id === 1 ? "120000" : "10",
                        output: (units - 1000n).toString(),
                        expires: fundingOptions.nowSeconds() + 25,
                    }));
                return fundingOptions.fundingOptions(
                    accounts,
                    balances,
                    amount,
                    quotes,
                    500n
                );
            });
    beforeEach(() => {
        jest.useFakeTimers();
    });
    afterEach(() => {
        jest.restoreAllMocks();
        jest.useRealTimers();
    });

    test("review uses the displayed account, amount and destination without starting checkout", async () => {
        const read = jest
            .spyOn(fundingWallet, "readFundingWallets")
            .mockResolvedValue([sender]);
        const balances = jest
            .spyOn(fundingBalances, "readFundingBalances")
            .mockResolvedValue({ [CHAIN]: { stable: 18_220_000n } });
        prices();
        const { visit } = checkout(walletView);
        await ready();
        expect(read).toHaveBeenCalledWith(
            expect.objectContaining({
                account: receiving,
                destination: eligible.owner,
            }),
            true
        );
        expect(balances).toHaveBeenCalledWith(
            { evm: receiving },
            expect.any(AbortSignal)
        );
        expect(host.textContent).toContain("ask to switch networks");
        expect(button("Change payment method")).toBeDefined();
        expect(button("Other payment methods")).toBeUndefined();
        expect(host.querySelector(".funding-source").textContent).toBe(
            "FromPhantom$18.22 availableChange"
        );
        expect(host.querySelectorAll(".route-row")).toHaveLength(1);
        expect(host.querySelector(".funding-details").textContent).toContain(
            "Destination 0x1212…1212"
        );
        expect(
            host.querySelector(".funding-details").hasAttribute("open")
        ).toBe(false);
        expect(host.querySelector(".funding-details").textContent).toContain(
            "OUSD on Tempo"
        );
        expect(visit.addEmbeddedFunds).not.toHaveBeenCalled();
        act(() => button("$10").click());
        expect(button("Checking options…").disabled).toBe(true);
        await ready();
        act(() => button("Review in Phantom").click());
        expect(visit.addEmbeddedFunds).toHaveBeenCalledWith({
            source: receiving,
            owner: eligible.owner,
            amount: "10",
        });
        expect(visit.confirm).not.toHaveBeenCalled();
        act(() => button("Change payment method").click());
        expect(host.querySelectorAll('[role="menuitemradio"]')).toHaveLength(8);
        act(() => button("Ethereum").click());
        expect(button("Review transfer ↗")).toBeDefined();
        expect(host.querySelector<HTMLInputElement>(".money input").value).toBe(
            "10"
        );
        expect(visit.addEmbeddedFunds).toHaveBeenCalledTimes(1);
    });

    test("uses the matching wallet and least expensive funded route, keeps a manual choice across amount changes", async () => {
        const other = {
            name: "MetaMask",
            chainId: 1,
            address: "0x" + "55".repeat(20),
            providerId: "mm",
        };
        jest.spyOn(fundingWallet, "readFundingWallets").mockResolvedValue([
            other,
            sender,
        ]);
        const balances = jest
            .spyOn(fundingBalances, "readFundingBalances")
            .mockResolvedValue({
                [CHAIN]: { stable: 0n },
                1: { stable: 49_000_000n, native: 900n },
                8453: { stable: 7_000_000n, native: 120n },
            });
        const quotes = prices();
        const popup = jest.spyOn(window, "open").mockReturnValue(null);
        const { visit } = checkout(walletView);
        await ready();
        const from = () => host.querySelector(".funding-source").textContent;
        expect(from()).toContain("Phantom · USDCBase · $7.00 available");
        expect(balances).toHaveBeenCalledTimes(1);
        expect(balances).toHaveBeenCalledWith(
            { evm: receiving },
            expect.any(AbortSignal)
        );
        act(() => button("$15").click());
        act(() => button("$10").click());
        await ready();
        expect(quotes).toHaveBeenCalledTimes(2);
        expect(from()).toContain("Ethereum");
        act(() => button("Change payment method").click());
        act(() => button("Ethereum").click());
        act(() => button("$1").click());
        await ready();
        expect(from()).toContain("Ethereum");
        expect(popup).not.toHaveBeenCalled();
        act(() => button("Review transfer ↗").click());
        const url = new URL(String(popup.mock.calls[0][0]));
        expect(url.searchParams.get("fromChainId")).toBe("1");
        expect(url.searchParams.get("amount")).toBe("1");
        expect(url.searchParams.get("toAddress")).toBe(eligible.owner);
        expect(visit.addEmbeddedFunds).not.toHaveBeenCalled();
        expect(visit.confirm).not.toHaveBeenCalled();
    });

    test("a connected Phantom Solana source preselects SOL and sends the exact token amount only to review", async () => {
        const solana = {
            name: "Phantom",
            address: "9xQeWvG816bUx9EPfEZP1U8hVhnktZRewRiQCcLsPkZ4",
        };
        jest.spyOn(fundingWallet, "readFundingWallets").mockResolvedValue([
            sender,
        ]);
        jest.spyOn(fundingProviders, "solanaFundingWallets").mockReturnValue([
            solana,
        ]);
        const balances = jest
            .spyOn(fundingBalances, "readFundingBalances")
            .mockResolvedValue({
                [solanaId]: { stable: 0n, native: 200_000_000n },
            });
        jest.spyOn(fundingOptions, "compareFunding").mockImplementation(
            async (accounts, balances, _owner, amount) =>
                fundingOptions.fundingOptions(accounts, balances, amount, [
                    {
                        id: solanaId,
                        kind: "native",
                        source: solana.address,
                        input: "50000000",
                        inputUsd: "5000000",
                        output: "4992000",
                        gas: "5000",
                        gasUsd: "500",
                        expires: fundingOptions.nowSeconds() + 25,
                    },
                ])
        );
        const popup = jest.spyOn(window, "open").mockReturnValue(null);
        const { visit } = checkout(walletView);
        await ready();
        act(() => button("Change payment method").click());
        act(() =>
            Array.from(host.querySelectorAll("button"))
                .find((b) => b.textContent.includes("Phantom · Solana"))
                .click()
        );
        await ready();
        expect(balances).toHaveBeenLastCalledWith(
            { solana: solana.address },
            expect.any(AbortSignal)
        );
        expect(host.querySelector(".funding-source").textContent).toContain(
            "Phantom · SOLSolana · $20.00"
        );
        expect(popup).not.toHaveBeenCalled();
        act(() => button("Change payment method").click());
        expect(
            host
                .querySelector('[role="menuitemradio"]')
                .getAttribute("aria-label")
        ).toBe("Solana · SOL");
        act(() => button("Solana · SOL").click());
        act(() => button("Review transfer ↗").click());
        const url = new URL(String(popup.mock.calls[0][0]));
        expect(url.searchParams.get("fromChainId")).toBe(String(solanaId));
        expect(url.searchParams.get("amount")).toBe("0.05");
        expect(url.searchParams.get("toAddress")).toBe(eligible.owner);
        expect(visit.addEmbeddedFunds).not.toHaveBeenCalled();
    });

    test("an ambiguous login requires a wallet choice before any balance lookup and never silently switches", async () => {
        const other = {
            name: "MetaMask",
            chainId: 1,
            address: "0x" + "55".repeat(20),
            providerId: "mm",
        };
        const read = jest
            .spyOn(fundingWallet, "readFundingWallets")
            .mockResolvedValue([other, sender]);
        const balances = jest
            .spyOn(fundingBalances, "readFundingBalances")
            .mockResolvedValue({ [CHAIN]: { stable: 8_000_000n } });
        prices();
        const { visit } = checkout({ ...walletView, account: "player" });
        await ready();
        expect(balances).not.toHaveBeenCalled();
        act(() => button("Choose source").click());
        const phantom = Array.from(host.querySelectorAll("button")).find((b) =>
            b.textContent.includes("Phantom")
        );
        act(() => phantom.click());
        await ready();
        expect(button("Review in Phantom")).toBeDefined();
        expect(read).toHaveBeenLastCalledWith(
            expect.objectContaining({
                providerId: "phantom",
                sourceAddress: receiving,
            }),
            true
        );
        read.mockResolvedValue([other]);
        act(() => {
            window.dispatchEvent(new Event("focus"));
        });
        await ready();
        expect(button("Choose source")).toBeDefined();
        expect(button("Review in MetaMask")).toBeUndefined();
        expect(balances).toHaveBeenCalledTimes(1);
        expect(visit.addEmbeddedFunds).not.toHaveBeenCalled();
    });

    test("does not offer a transfer that would use the fee reserve or leave the sender short of gas", async () => {
        jest.spyOn(fundingWallet, "readFundingWallets").mockResolvedValue([
            sender,
        ]);
        jest.spyOn(fundingBalances, "readFundingBalances").mockResolvedValue({
            [CHAIN]: { stable: 5_000_000n },
            8453: { stable: 8_000_000n, native: 99n },
        });
        prices();
        const popup = jest.spyOn(window, "open").mockReturnValue(null);
        const { visit } = checkout(walletView);
        await ready();
        expect(button("Review in Phantom")).toBeUndefined();
        expect(host.textContent).toContain("network fee");
        act(() => button("Choose source").click());
        expect(host.querySelectorAll("[data-covered]")).toHaveLength(0);
        act(() => button("Base").click());
        expect(button("Review transfer ↗").disabled).toBe(true);
        act(() => button("Review transfer ↗").click());
        expect(popup).not.toHaveBeenCalled();
        expect(visit.addEmbeddedFunds).not.toHaveBeenCalled();
        act(() => button("Change payment method").click());
        act(() => button("Card or another wallet").click());
        expect(visit.addEmbeddedFunds).toHaveBeenCalledTimes(1);
        expect(host.querySelector('[role="menu"]')).toBeNull();
        expect(host.querySelector("footer")).not.toBeNull();
    });

    test("a network can still be manually reviewed without an unambiguous connected sender", async () => {
        const other = {
            name: "MetaMask",
            chainId: 1,
            address: "0x" + "55".repeat(20),
            providerId: "mm",
        };
        jest.spyOn(fundingWallet, "readFundingWallets").mockResolvedValue([
            other,
            sender,
        ]);
        const balances = jest.spyOn(fundingBalances, "readFundingBalances");
        const { visit } = checkout({ ...walletView, account: "player" });
        await ready();
        act(() => button("Choose source").click());
        act(() => button("Base").click());
        expect(button("Choose source")).toBeUndefined();
        expect(button("Review transfer ↗").disabled).toBe(false);
        expect(balances).not.toHaveBeenCalled();
        expect(visit.addEmbeddedFunds).not.toHaveBeenCalled();
    });

    test("a slower previous estimate cannot overwrite the current amount or wallet", async () => {
        jest.spyOn(fundingWallet, "readFundingWallets").mockResolvedValue([
            sender,
        ]);
        jest.spyOn(fundingBalances, "readFundingBalances").mockResolvedValue({
            8453: { stable: 6_000_000n, native: 1000n },
            1: { stable: 20_000_000n, native: 1000n },
        });
        let finish: () => void;
        const quote = prices().mockImplementationOnce(
            async (accounts, balances, _owner, amount) =>
                new Promise((resolve) => {
                    finish = () =>
                        resolve(
                            fundingOptions.fundingOptions(
                                accounts,
                                balances,
                                amount,
                                [
                                    {
                                        id: 8453,
                                        source: receiving,
                                        kind: "stable",
                                        input: "5000000",
                                        inputUsd: "5000000",
                                        output: "4998000",
                                        gas: "100",
                                        gasUsd: "10",
                                        expires:
                                            fundingOptions.nowSeconds() + 25,
                                    },
                                ]
                            )
                        );
                })
        );
        checkout(walletView);
        await ready();
        act(() => button("$10").click());
        await ready();
        expect(quote.mock.calls[0][4].aborted).toBe(true);
        await act(async () => finish());
        expect(host.querySelector(".funding-source").textContent).toContain(
            "Ethereum"
        );
    });

    test("connecting stays separate from reviewing even when focus returns", async () => {
        jest.spyOn(fundingWallet, "fundingWalletName").mockReturnValue(
            "Phantom"
        );
        const read = jest
            .spyOn(fundingWallet, "readFundingWallets")
            .mockResolvedValue([]);
        jest.spyOn(fundingWallet, "readFundingWallet").mockImplementation(
            async (connect) => {
                expect(connect).toBe(true);
                window.dispatchEvent(new Event("focus"));
                read.mockResolvedValue([sender]);
                return sender;
            }
        );
        jest.spyOn(fundingBalances, "readFundingBalances").mockResolvedValue(
            {}
        );
        prices();
        const { visit } = checkout(walletView);
        await ready();
        await act(async () => button("Connect Phantom").click());
        await ready();
        expect(button("Review in Phantom").disabled).toBe(false);
        expect(visit.addEmbeddedFunds).not.toHaveBeenCalled();
        expect(visit.confirm).not.toHaveBeenCalled();
    });
});

test("somebody signed in earlier confirms inside the sheet and never pays from that step", async () => {
    const { visit, render } = checkout();
    const confirmed = jest.fn();
    Object.assign(visit, { confirmed });
    render({
        account: "player",
        embeddedAvailable: true,
        confirming: "wallet",
    });
    await act(async () => {});
    expect(host.textContent).toContain("You stay signed in");
    expect(host.textContent).not.toContain("Sign out");
    expect(button("Open wallet")).toBeUndefined();
    await act(async () => button("Confirm").click());
    expect(confirmed).toHaveBeenCalledTimes(1);
    expect(visit.confirm).not.toHaveBeenCalled();
    render({ account: "player", embeddedAvailable: true });
    expect(button(pay)).toBeDefined();
});
