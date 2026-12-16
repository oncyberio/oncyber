/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { WalletOverview } from "./WalletOverview";
import { checkout, type CheckoutView } from "./checkout";
import { activity, activityKey, activityChanged } from "./walletActivity";
import { useAccountWallet } from "./accountWallet";
import stand from "./lemonade.json";

jest.mock("./accountWallet", () => ({ useAccountWallet: jest.fn() }));
jest.mock("./walletActivity", () => ({
    ...jest.requireActual("./walletActivity"),
    activity: jest.fn(),
}));

test("the signed-in wallet can see local receipts before switching networks, without initiating a payment", async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const address = "0x" + "a".repeat(40),
        shop = stand.commerce;
    const view: CheckoutView = {
        open: true,
        walletAction: "Switch to Tempo testnet",
    };
    const connect = jest.fn();
    const visit = checkout(shop, jest.fn(), connect, () => true);
    const render = async (account = address) => {
        await act(async () => {
            root.render(
                <WalletOverview
                    view={view}
                    account={account}
                    loginAddress={address}
                    shop={shop}
                    title="Luna Luna 1987"
                    visit={visit}
                />
            );
        });
    };
    const read = activity as jest.Mock;
    (useAccountWallet as jest.Mock).mockReturnValue({
        payer: { external: true, address, cents: 1200 },
    });
    try {
        read.mockResolvedValueOnce([]);
        await render();
        expect(host.textContent).toContain("$12.00");
        expect(host.textContent).toContain("No transactions yet");
        expect(host.textContent).toContain("Switch network to view");
        expect(read).toHaveBeenCalledWith(activityKey(address, address, shop));
        const paid = {
            hash: "0x" + "b".repeat(64),
            product: "lemonade",
            time: 1750000000000,
            cents: 2,
            image: "data:image/jpeg;base64,YWJj",
        };
        read.mockResolvedValueOnce([
            paid,
            { hash: "0x" + "c".repeat(64), time: paid.time - 10000, cents: 10 },
        ]);
        await act(async () => {
            window.dispatchEvent(new Event(activityChanged));
        });
        expect(host.querySelectorAll("summary")).toHaveLength(2);
        expect(
            host.querySelector(".receipt-thumb img").getAttribute("src")
        ).toBe(paid.image);
        expect(host.querySelector("time").dateTime).toBe(
            new Date(paid.time).toISOString()
        );
        expect(host.textContent).toContain("Cold lemonade");
        expect(host.textContent).toContain("−2¢");
        expect(host.textContent).toContain("10¢ limit");
        expect(host.textContent).not.toContain("−10¢");
        read.mockRejectedValueOnce(Error("private browsing"));
        await render("another-account");
        expect(host.textContent).toContain("unavailable in this browser");
        expect(host.querySelectorAll("summary")).toHaveLength(0);
        expect(connect).not.toHaveBeenCalled();
    } finally {
        act(() => root.unmount());
        host.remove();
        visit.dispose();
    }
});
