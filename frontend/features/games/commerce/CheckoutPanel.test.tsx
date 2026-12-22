/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { checkout } from "./checkout";
import { CheckoutPanel } from "./CheckoutPanel";

test("the price, selected limit and wallet approval stay distinct as the player changes limits", () => {
    const shop = {
        products: { lemonade: { name: "Cold lemonade", cents: 2 } },
        recipient: "0x" + "1".repeat(40),
    };
    const visit = checkout(shop, jest.fn(), jest.fn(), () => true);
    const approve = jest.spyOn(visit, "approve");
    const dismiss = jest.spyOn(visit, "close");
    const pageStyle = document.createElement("style");
    pageStyle.textContent =
        "strong, small { position: absolute; display: none; }";
    document.head.append(pageStyle);
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const dialog = HTMLDialogElement.prototype;
    const { showModal, close } = dialog;
    dialog.showModal = jest.fn();
    dialog.close = jest.fn();
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    try {
        const stop = jest.spyOn(visit, "stopWaiting");
        for (const product of ["lemonade", undefined]) {
            act(() =>
                root.render(
                    <CheckoutPanel
                        shop={shop}
                        title="Lemonade stand"
                        cover=""
                        visit={visit}
                        view={{
                            open: true,
                            product,
                            wallet: {
                                address: "0x" + "2".repeat(40),
                                external: false,
                                spender: "0x" + "3".repeat(40),
                            },
                            funds: { balance: 0, remaining: 0 },
                            progress:
                                "Waiting for the AlphaUSD balance to update…",
                            waitingForFunds: true,
                        }}
                    />
                )
            );
            const button =
                host.querySelector<HTMLButtonElement>("footer > button");
            expect(button.textContent).toBe("Stop waiting");
            expect(button.disabled).toBe(false);
            act(() => button.click());
        }
        expect(stop).toHaveBeenCalledTimes(2);
        expect(approve).not.toHaveBeenCalled();
        act(() =>
            root.render(
                <CheckoutPanel
                    shop={shop}
                    title="Lemonade stand"
                    cover="/game-media/lemonade.webp"
                    visit={visit}
                    view={{
                        open: true,
                        product: "lemonade",
                        wallet: {
                            address: "0x" + "2".repeat(40),
                            external: false,
                            spender: "0x" + "3".repeat(40),
                        },
                        settingLimit: true,
                        funds: { balance: 1000, remaining: 0 },
                    }}
                />
            )
        );
        const selected = () =>
            host.querySelector(".scale [data-selected]").textContent;
        const confirm = () =>
            host.querySelector<HTMLButtonElement>("footer > button");
        const sidebar = host.querySelector<HTMLElement>("dialog > aside");
        expect(sidebar.querySelector(".wallet strong").textContent).toBe(
            "$10.00"
        );
        for (const label of sidebar.querySelectorAll("small, strong")) {
            const style = getComputedStyle(label);
            expect(style.position).toBe("static");
            expect(style.display).not.toBe("none");
        }
        act(() => sidebar.click());
        expect(dismiss).not.toHaveBeenCalled();
        expect(host.querySelector("h2").textContent).toBe("Cold lemonade");
        expect(selected()).toBe("10¢");
        expect(host.querySelector(".purchase .amount").textContent).toBe("2¢");
        expect(host.querySelector(".remainder strong").textContent).toBe("8¢");
        expect(confirm().textContent).toBe("Allow 10¢ and buy for 2¢");
        const slider = host.querySelector<HTMLInputElement>(
            'input[type=range][aria-label="Spending limit"]'
        );
        const select = (step: number) =>
            act(() => {
                Object.getOwnPropertyDescriptor(
                    HTMLInputElement.prototype,
                    "value"
                ).set.call(slider, String(step));
                slider.dispatchEvent(new Event("input", { bubbles: true }));
            });
        for (const [i, dollars] of [1, 5, 10, 20, 100].entries()) {
            select(i + 3);
            expect(selected()).toBe("$" + dollars);
            expect(slider.getAttribute("aria-valuetext")).toBe(
                "$" + dollars.toFixed(2)
            );
            expect(host.querySelector(".purchase .amount").textContent).toBe(
                "2¢"
            );
            expect(confirm().textContent).toBe(
                dollars > 10
                    ? "Fund my wallet"
                    : "Allow $" + dollars.toFixed(2) + " and buy for 2¢"
            );
        }
        expect(approve).not.toHaveBeenCalled();
        select(0);
        expect(selected()).toBe("10¢");
        expect(host.querySelector(".purchase .amount").textContent).toBe("2¢");
        expect(host.querySelector(".remainder").textContent).toContain(
            "without asking"
        );
        const details = () =>
            host.querySelector<HTMLButtonElement>(".network button");
        act(() => details().click());
        expect(host.querySelector("h2").textContent).toBe("Payment details");
        expect(host.textContent).toContain(shop.recipient);
        expect(host.textContent).toContain("0x" + "3".repeat(40));
        expect(host.textContent).not.toContain("Allow 2¢");
        expect(confirm().textContent).toContain("Back to checkout");
        act(() => confirm().click());
        expect(document.activeElement).toBe(details());
        expect(selected()).toBe("10¢");
        expect(host.querySelector("footer").textContent).toContain("Allow 10¢");
        expect(confirm().textContent).toBe("Allow 10¢ and buy for 2¢");
        expect(approve).not.toHaveBeenCalled();
        act(() => confirm().click());
        expect(approve).toHaveBeenCalledWith(10);
        act(() => host.querySelector("dialog").click());
        expect(dismiss).toHaveBeenCalledTimes(1);

        const refresh = jest.spyOn(visit, "refresh");
        const fees = "0x" + "3".repeat(40);
        act(() =>
            root.render(
                <CheckoutPanel
                    shop={shop}
                    title="Lemonade stand"
                    cover="/game-media/lemonade.webp"
                    visit={visit}
                    view={{
                        open: true,
                        product: "lemonade",
                        wallet: {
                            address: "0x" + "2".repeat(40),
                            external: false,
                            spender: fees,
                        },
                        funds: { balance: 1000, remaining: 0, needsFees: true },
                        funding: { address: fees, fees: true },
                        error: "Check gas",
                    }}
                />
            )
        );
        expect(
            host
                .querySelector(
                    '[aria-label="Copy fee wallet address for Tempo"]'
                )
                .getAttribute("title")
        ).toBe(fees);
        expect(host.querySelector(".funding-help a").getAttribute("rel")).toBe(
            "noopener noreferrer"
        );
        expect(host.querySelector(".scale")).toBeNull();
        expect(host.querySelector<HTMLButtonElement>(".fund").disabled).toBe(
            true
        );
        expect(confirm().textContent).toBe("Check balance");
        act(() => confirm().click());
        expect(refresh).toHaveBeenCalledTimes(1);
        expect(approve).toHaveBeenCalledTimes(1);
    } finally {
        act(() => root.unmount());
        host.remove();
        pageStyle.remove();
        dialog.showModal = showModal;
        dialog.close = close;
        visit.dispose();
    }
});
