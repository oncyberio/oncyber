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
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const dialog = HTMLDialogElement.prototype;
    const { showModal, close } = dialog;
    dialog.showModal = jest.fn();
    dialog.close = jest.fn();
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    try {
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
                            external: true,
                            spender: "0x" + "3".repeat(40),
                        },
                        funds: { balance: 1000, remaining: 0 },
                    }}
                />
            )
        );
        const selected = () =>
            host.querySelector("input:checked").closest("label").textContent;
        const confirm = () =>
            host.querySelector<HTMLButtonElement>("footer > button");
        expect(host.querySelector("h2").textContent).toBe("Cold lemonade");
        expect(selected()).toBe("10¢");
        expect(host.querySelector(".purchase .amount").textContent).toBe("2¢");
        expect(host.querySelector(".remainder strong").textContent).toBe("8¢");
        expect(confirm().textContent).toBe("Allow 10¢ and buy for 2¢");
        const once = host.querySelector<HTMLInputElement>(
            '[aria-label="Spending limit"] input'
        );
        act(() => once.click());
        expect(selected()).toBe("2¢");
        expect(host.querySelector(".purchase .amount").textContent).toBe("2¢");
        expect(host.querySelector(".remainder").textContent).toContain(
            "One purchase only"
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
        expect(selected()).toBe("2¢");
        expect(host.querySelector("footer").textContent).toContain(
            "0.02 AlphaUSD"
        );
        expect(confirm().textContent).toBe("Allow 2¢ and buy for 2¢");
        expect(approve).not.toHaveBeenCalled();
        act(() => confirm().click());
        expect(approve).toHaveBeenCalledWith(2);
    } finally {
        act(() => root.unmount());
        host.remove();
        dialog.showModal = showModal;
        dialog.close = close;
        visit.dispose();
    }
});
