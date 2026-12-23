/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { CheckoutSheet, MainnetCheckout } from "./MainnetCheckout";
import * as visits from "./visit";
import { mainnetVisit, type State } from "./visit";
import { RECIPIENT } from "./terms";

jest.mock("./terms", () => ({
    ...jest.requireActual("./terms"),
    ORIGIN: globalThis.location.origin,
}));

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
        confirm: jest.fn(),
        checkAllowance: jest.fn(),
        cancelAllowanceCheck: jest.fn(),
        pause: jest.fn(),
        connect: jest.fn(),
        fund: jest.fn(),
        dismissUnconfirmed: jest.fn(),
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
const selectLimit = (amount: string) => {
    const input = slider();
    act(() => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value"
        ).set.call(input, amount);
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
};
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
    expect(button("Pay 2¢ & set 7.5¢ limit")).toBe(initial);
    expect(initial.disabled).toBe(true);
    expect(initial.getAttribute("aria-describedby")).toBe(
        "lemonade-cap drink-terms"
    );
    expect(host.textContent).toContain("Includes this drink and fees");
    expect(host.textContent).toContain("7 days on this browser");
    expect(host.textContent).toContain("0.5¢ max fee");
    expect(visit.confirm).not.toHaveBeenCalled();
    selectLimit("5.5");
    expect(visit.checkAllowance).toHaveBeenLastCalledWith(55000n);
    render({
        rememberAvailable: true,
        allowanceCheck: "standard",
        allowanceCap: 55000n,
    });
    expect(button("Pay 2¢ & set 5.5¢ limit")).toBe(initial);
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
    expect(button(pay)).toBe(action);
    expect(button(pay).disabled).toBe(false);
    expect(host.textContent).toContain(RECIPIENT);
    expect(host.textContent).not.toContain(owner);
    expect(visit.confirm).not.toHaveBeenCalled();
});

test("the player can stop a stalled deposit without submitting again", () => {
    const { visit } = checkout({
        funding: true,
        owner: "0x" + "12".repeat(20),
        busy: "Continue in Tempo…",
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
    expect(button(pay).disabled).toBe(true);
    expect(button("Add funds").disabled).toBe(true);
    expect(checkbox()).toBeNull();
    act(() => button(pay).click());
    act(() => button("I reviewed my activity").click());
    expect(visit.dismissUnconfirmed).toHaveBeenCalledTimes(1);
    expect(visit.confirm).not.toHaveBeenCalled();
});

test.each([false, true])(
    "an unconnected player has one game wallet, including on a failed allowance restore (%s)",
    (restoreProblem) => {
        const { visit } = checkout({ embeddedAvailable: true, restoreProblem });
        expect(host.textContent).toContain("Game wallet");
        expect(host.textContent).not.toMatch(
            /Use Tempo Wallet|Use game wallet|Continue with Privy|Open Tempo Wallet/
        );
        expect(Boolean(button("Check again"))).toBe(restoreProblem);
        expect(button(pay)).toBeUndefined();
        expect(checkbox()).toBeNull();
        expect(visit.chooseEmbedded).not.toHaveBeenCalled();
        act(() => button("Continue").click());
        expect(visit.chooseEmbedded).toHaveBeenCalledWith();
        act(() => button("Add funds").click());
        expect(visit.chooseEmbedded).toHaveBeenCalledWith(true);
        expect(visit.confirm).not.toHaveBeenCalled();
        expect(visit.connect).not.toHaveBeenCalled();
    }
);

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
        act(() => button(buying ? "Back to game" : "Done").click());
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
    expect(button("Continue")).toBeUndefined();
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
    expect(host.textContent).toContain(view.owner);
    expect(host.textContent).not.toContain("Open Tempo Wallet");
    act(() => button("Add funds with Privy").click());
    expect(visit.addEmbeddedFunds).toHaveBeenCalledTimes(1);
    render({ ...view, funding: true, deposit: "received" });
    expect(button("Add funds with Privy")).toBeUndefined();
    expect(button("Check balance")).toBeDefined();
    render({ ...view, funding: true, balance: 100000n });
    expect(button("Back to checkout")).toBeDefined();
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

test("the visit limit is off by default and only applies after review and Pay", () => {
    const { visit, render } = checkout(eligible);
    expect(host.textContent).toContain("4.92 OUSD");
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
        "5",
        "10",
        "0.5",
    ]);
    expect(slider().value).toBe("7.5");
    expect(visit.checkAllowance).toHaveBeenCalledTimes(1);
    expect(visit.confirm).not.toHaveBeenCalled();
    const action = button("Pay 2¢ & set 7.5¢ limit");
    expect(action.disabled).toBe(true);
    render({ ...eligible, allowanceCheck: "standard", allowanceCap: 75000n });
    expect(action.disabled).toBe(false);
    selectLimit("10");
    expect(action.disabled).toBe(true);
    expect(button("Pay 2¢ & set 10¢ limit")).toBe(action);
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

test("a blocked limit can be edited or turned off without paying", () => {
    const { visit, render } = checkout(eligible);
    act(() => checkbox().click());
    render({
        ...eligible,
        allowanceCheck: "block",
        allowanceCap: 75000n,
        message: "Check limit",
    });
    expect(button("Pay 2¢ & set 7.5¢ limit").disabled).toBe(true);
    selectLimit("5");
    expect(slider().getAttribute("aria-valuetext")).toContain("2 drinks");
    render({ ...eligible, allowanceCheck: "review", allowanceCap: 50000n });
    expect(host.textContent).toContain("Review the full 5¢ limit");
    expect(button("Pay 2¢ & set 5¢ limit").disabled).toBe(false);
    act(() => checkbox().click());
    expect(visit.cancelAllowanceCheck).toHaveBeenCalledTimes(2);
    expect(slider().disabled).toBe(true);
    expect(visit.confirm).not.toHaveBeenCalled();
    act(() => button(pay).click());
    expect(visit.confirm).toHaveBeenCalledWith(false);
});

test("a saved lower limit displays its own total and cannot be raised in place", () => {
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
    act(() => button("Pay 2¢ & set 7.5¢ limit").click());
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
    expect(button("Pay 2¢ & set 7.5¢ limit").disabled).toBe(true);
    act(() => window.dispatchEvent(new Event("pagehide")));
    expect(checkbox().checked).toBe(false);
});

test("the embedded wallet can pause and stop its current limit", () => {
    const { visit } = checkout({
        ...eligible,
        buying: false,
        grant: {
            address: eligible.owner,
            expires: 1900000000,
            remaining: 79000n,
        },
    });
    expect(host.querySelector("h2").textContent).toBe("4.92 OUSD");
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
    expect(button("Pay 2¢ & set 7.5¢ limit")).toBe(action);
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

test("funding success replaces Deposit with Back to checkout and requires a separate purchase click", () => {
    const initial = { funding: true, owner: spending, balance: 0n };
    const { visit, render } = checkout(initial);
    const deposit = button("Deposit OUSD");
    render({ ...initial, deposit: "received" });
    expect(button("Deposit OUSD")).toBeUndefined();
    expect(button("Check balance")).toBe(deposit);
    render({ ...initial, deposit: "received", balance: 300000n });
    expect(host.textContent).toContain("+0.30 OUSD received");
    expect(button("Back to checkout")).toBe(deposit);
    act(() => deposit.click());
    expect(button(pay)).toBe(deposit);
    act(() => {
        deposit.dispatchEvent(
            new MouseEvent("click", { bubbles: true, detail: 2 })
        );
    });
    expect(visit.confirm).not.toHaveBeenCalled();
    expect(visit.fund).not.toHaveBeenCalled();
});

test("embedded funding shows the on-chain address and does not initiate a Tempo popup", () => {
    const { visit } = checkout({
        owner: spending,
        embedded: true,
        funding: true,
    });
    expect(host.querySelector("details").open).toBe(true);
    expect(host.textContent).toContain(spending);
    expect(button("Deposit OUSD")).toBeUndefined();
    expect(button("Copy address")).toBeDefined();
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
    expect(balance.textContent).toBe("— OUSD");
    expect(host.textContent).toContain("Game wallet · Tempo mainnet");
    expect(host.textContent).toContain("Verifying…");
    expect(host.textContent).not.toMatch(
        /Your wallet|Open wallet|Try again|Cash out|Add funds/
    );
    render({ ...wallet, owner: spending, embedded: true, balance: 0n });
    expect(host.querySelector("h2")).toBe(balance);
    expect(balance.textContent).toBe("0.00 OUSD");
    expect(button("Add funds")).toBeDefined();
    expect(button("Cash out")).toBeDefined();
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
    act(() => button("Continue with Tempo").click());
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
