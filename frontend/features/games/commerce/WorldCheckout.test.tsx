/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { randomUUID } from "crypto";
import { manageAtCounter } from "./accountWallet";
import { WorldCheckout } from "./WorldCheckout";
import { openWorldWallet } from "./tempo";
import { gamePauseHeld } from "../contract/gamePause";
import stand from "./lemonade.json";

jest.mock("./tempo", () => ({ openWorldWallet: jest.fn() }));
jest.mock("next/dynamic", () => () => require("./CommerceSignIn").default);
const mockGoogle = jest.fn();
jest.mock("@components/modals/SignupProvider/ProviderButtonsWrapper", () => ({
    ProviderButtonsWrapper: ({ children }) =>
        require("react").cloneElement(children, {
            authWeb2AfterConnect: mockGoogle,
        }),
}));
jest.mock("@ui/components/WalletButtons", () => ({
    WalletButtons: () => <button>MetaMask</button>,
}));

test("one foreground E stays pending through sign-in, buys on approval, then buys directly only after confirmation", async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const dialog = HTMLDialogElement.prototype;
    const { showModal, show, close } = dialog;
    dialog.show = dialog.showModal = function () {
        this.open = true;
    };
    dialog.close = function () {
        this.open = false;
    };
    const frame = { current: document.createElement("iframe") };
    const container = document.createElement("div");
    document.body.append(frame.current, container);
    const root = createRoot(container);
    const activation = { isActive: true };
    const prior = Object.getOwnPropertyDescriptor(navigator, "userActivation");
    Object.defineProperty(navigator, "userActivation", {
        configurable: true,
        value: activation,
    });
    const now = jest.spyOn(Date, "now").mockReturnValue(20000);
    let left = 0;
    let receipt: () => void;
    let balance = 0;
    const funds = async () => ({ balance, remaining: left });
    const wallet = {
        address: "alice",
        external: false,
        spender: "this-visit",
        read: funds,
        dispose: jest.fn(),
        fund: jest.fn(async () => {
            balance = 100;
            return funds();
        }),
        allow: jest.fn(async (cents) => {
            left = cents;
            return funds();
        }),
        charge: jest.fn(
            () =>
                new Promise<void>((resolve) => {
                    receipt = () => {
                        left -= 2;
                        resolve();
                    };
                })
        ),
    };
    (openWorldWallet as jest.Mock).mockImplementation(
        async (_shop, _external, _signal, _change, options) =>
            options?.restore ? undefined : wallet
    );
    const busy = jest.fn();
    const mount = (account?: string) =>
        act(() => {
            root.render(
                <WorldCheckout
                    title="Luna Luna"
                    cover="/game-media/lemonade.webp"
                    frame={frame}
                    shop={stand.commerce}
                    onBusyChange={busy}
                    account={account}
                />
            );
        });
    const button = (name: string) =>
        Array.from(container.querySelectorAll("button")).find(
            (b) => b.textContent === name
        )!;
    const press = async (cents = 2) => {
        const port = { postMessage: jest.fn(), close: jest.fn() };
        const request = randomUUID();
        const data = {
            type: "oncyber:game:purchase",
            product: "lemonade",
            request,
            cents,
        };
        await act(async () => {
            window.dispatchEvent(
                new MessageEvent("message", {
                    origin: "null",
                    source: frame.current.contentWindow,
                    data,
                    ports: [port as any],
                })
            );
        });
        return {
            request,
            replies: () => port.postMessage.mock.calls.map(([msg]) => msg),
        };
    };
    const text = () => container.textContent;
    try {
        mount();
        frame.current.focus();
        activation.isActive = false;
        expect((await press()).replies().at(-1)).toMatchObject({
            bought: false,
        });
        activation.isActive = true;
        expect((await press(1)).replies().at(-1)).toMatchObject({
            bought: false,
        });
        const first = await press();
        expect(gamePauseHeld()).toBe(false);
        expect(busy).toHaveBeenLastCalledWith(true);
        expect(first.replies()).toHaveLength(1);
        expect(text()).toContain("MetaMask");
        expect(text()).not.toContain("Spending limit");
        expect(
            container.querySelector(".preview img")?.getAttribute("src")
        ).toBe("/game-media/lemonade.webp");
        expect(container.querySelector(".purchase .amount").textContent).toBe(
            "2¢"
        );
        act(() => button("Continue with Google").click());
        expect(mockGoogle).toHaveBeenCalledWith("google");
        mount("one");
        expect(text()).not.toContain("Continue with Google");
        expect(openWorldWallet).not.toHaveBeenCalled();
        await act(async () => button("Use browser test wallet").click());
        expect(text()).not.toContain("Spending limit");
        const checkbox = container.querySelector<HTMLInputElement>(
            "input[type=checkbox]"
        );
        expect(checkbox.checked).toBe(false);
        act(() => checkbox.click());
        expect(text()).toContain("Spending limit");
        expect(wallet.fund).not.toHaveBeenCalled();
        await act(async () => button("Fund my wallet").click());
        expect(wallet.allow).not.toHaveBeenCalled();
        expect(wallet.charge).not.toHaveBeenCalled();
        await act(async () => {
            button("Allow 10¢ and buy for 2¢").click();
        });
        expect(wallet.fund).toHaveBeenCalledTimes(1);
        expect(wallet.allow).toHaveBeenCalledWith(10, expect.any(AbortSignal));
        expect(wallet.charge).toHaveBeenCalledWith("lemonade", first.request);
        expect(first.replies().every((r) => r.pending === true)).toBe(true);
        // The sheet was open, so the game has nothing to start serving yet.
        expect(first.replies().some((r) => r.paying)).toBe(false);
        expect(text()).not.toContain("You spent");
        await act(async () => receipt());
        expect(first.replies().at(-1)).toMatchObject({
            bought: true,
            order: first.request,
        });
        expect(gamePauseHeld()).toBe(false);
        expect(busy).toHaveBeenLastCalledWith(false);
        expect(text()).toContain("You spent 2¢");
        expect(text()).toContain("8¢ left");
        expect(text()).not.toContain("Manage");
        expect(document.activeElement).toBe(frame.current);
        now.mockReturnValue(24000);
        const direct = await press();
        expect(gamePauseHeld()).toBe(false);
        expect(busy).toHaveBeenLastCalledWith(true);
        expect(container.querySelector("dialog")).toBeNull();
        expect(wallet.charge).toHaveBeenCalledTimes(2);
        expect(wallet.allow).toHaveBeenCalledTimes(1);
        expect(direct.replies().every((r) => r.pending)).toBe(true);
        expect(direct.replies().filter((r) => r.paying)).toHaveLength(1);
        expect((await press()).replies().at(-1)).toMatchObject({
            bought: false,
        });
        await act(async () => receipt());
        expect(direct.replies().at(-1)).toMatchObject({
            bought: true,
            order: direct.request,
        });
        expect(busy).toHaveBeenLastCalledWith(false);
        expect(text()).toContain("6¢ left");
        expect(text()).not.toContain("Manage");
        expect(manageAtCounter("someone-else")).toBe(false);
        await act(async () => {
            expect(manageAtCounter("one")).toBe(true);
        });
        expect(text()).toContain("6¢ left");
        expect(busy).toHaveBeenLastCalledWith(true);
        expect(gamePauseHeld()).toBe(false);
        act(() =>
            container
                .querySelector<HTMLButtonElement>('[aria-label="Close"]')
                .click()
        );
        expect(busy).toHaveBeenLastCalledWith(false);
        mount("two");
        expect(wallet.dispose).toHaveBeenCalledTimes(1);
        expect(text()).not.toContain("left");
        now.mockReturnValue(28000);
        const cancelled = await press();
        act(() =>
            container
                .querySelector<HTMLButtonElement>('[aria-label="Close"]')
                .click()
        );
        expect(busy).toHaveBeenLastCalledWith(false);
        expect(cancelled.replies().at(-1)).toMatchObject({
            bought: false,
            reason: "cancelled",
        });
        expect(wallet.charge).toHaveBeenCalledTimes(2);
    } finally {
        act(() => root.unmount());
        now.mockRestore();
        frame.current.remove();
        container.remove();
        Object.assign(dialog, { showModal, show, close });
        if (prior) Object.defineProperty(navigator, "userActivation", prior);
        else Reflect.deleteProperty(navigator, "userActivation");
    }
});

test("a signed-in address does not become the game payer or need a network switch", async () => {
    const id = "0x" + "a".repeat(40);
    const frame = { current: document.createElement("iframe") };
    const host = document.createElement("div");
    document.body.append(frame.current, host);
    const root = createRoot(host);
    const prior = Object.getOwnPropertyDescriptor(navigator, "userActivation");
    Object.defineProperty(navigator, "userActivation", {
        configurable: true,
        value: { isActive: true },
    });
    const dialog = HTMLDialogElement.prototype;
    const { show, showModal, close } = dialog;
    dialog.show = dialog.showModal = function () {
        this.open = true;
    };
    dialog.close = function () {
        this.open = false;
    };
    const fund = jest.fn(),
        allow = jest.fn(),
        charge = jest.fn();
    const wallet = {
        address: "0x" + "b".repeat(40),
        external: false,
        read: async () => ({ remaining: 0, balance: 2, needsFees: true }),
        buyOnce: jest.fn(),
        fund,
        allow,
        charge,
        dispose: jest.fn(),
    };
    (openWorldWallet as jest.Mock)
        .mockReset()
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(wallet);
    const mount = async (account?: string) =>
        act(async () =>
            root.render(
                <WorldCheckout
                    frame={frame}
                    title="Luna Luna"
                    account={account}
                    shop={stand.commerce}
                    cover=""
                    onBusyChange={() => {}}
                />
            )
        );
    try {
        await mount();
        frame.current.focus();
        await act(async () => {
            window.dispatchEvent(
                new MessageEvent("message", {
                    origin: "null",
                    source: frame.current.contentWindow,
                    data: {
                        type: "oncyber:game:purchase",
                        product: "lemonade",
                        cents: 2,
                        request: randomUUID(),
                    },
                    ports: [
                        { postMessage: jest.fn(), close: jest.fn() } as any,
                    ],
                })
            );
        });
        expect(host.textContent).toContain("Continue with Google");
        await mount(id);
        const action = (text: string) =>
            Array.from(host.querySelectorAll("button")).find(
                (b) => b.textContent === text
            )!;
        expect(host.textContent).not.toContain("Switch to Tempo");
        await act(async () => action("Use browser test wallet").click());
        expect(host.textContent).not.toContain("Spending limit");
        expect(host.textContent).toContain("Don’t ask again for this game");
        await act(async () => action("Buy for 2¢").click());
        expect(wallet.buyOnce).toHaveBeenCalledTimes(1);
        expect(host.textContent).toContain("You spent 2¢");
        expect(fund).not.toHaveBeenCalled();
        expect(allow).not.toHaveBeenCalled();
        expect(charge).not.toHaveBeenCalled();
    } finally {
        await act(async () => root.unmount());
        host.remove();
        frame.current.remove();
        Object.assign(dialog, { show, showModal, close });
        if (prior) Object.defineProperty(navigator, "userActivation", prior);
        else Reflect.deleteProperty(navigator, "userActivation");
    }
});
