/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { TradePanel } from "./TradePanel";
import { load } from "./practice";

const market = {
    id: "123",
    question: "Will it rain?",
    outcomes: '["Yes","No"]',
    clobTokenIds: '["11","22"]',
    outcomePrices: '["0.5","0.5"]',
    active: true,
    closed: false,
    acceptingOrders: true,
    enableOrderBook: true,
};
let ask = "0.5";
let blocked = true;
let root: Root;
let host: HTMLElement;
const button = (text: RegExp) =>
    [...document.querySelectorAll("button")].find((b) =>
        text.test(b.textContent)
    );
const flush = () =>
    act(async () => void (await new Promise((r) => setTimeout(r, 0))));

beforeEach(async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    HTMLDialogElement.prototype.showModal = function () {
        this.setAttribute("open", "");
    };
    localStorage.clear();
    ask = "0.5";
    blocked = true;
    global.fetch = jest.fn(async (url: string) => ({
        ok: true,
        json: async () =>
            url.includes("geoblock")
                ? { blocked, country: "US" }
                : url.includes("/book")
                ? {
                      bids: [{ price: "0.4", size: "500" }],
                      asks: [{ price: ask, size: "500" }],
                  }
                : market,
    })) as any;
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
});
afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
});

async function open(onPlaced = jest.fn(), onClose = jest.fn()) {
    await act(async () =>
        root.render(
            <TradePanel
                ask={{ market: "123", outcome: 0 }}
                onPlaced={onPlaced}
                onClose={onClose}
            />
        )
    );
    await flush();
    await flush();
    return { onPlaced, onClose };
}

test("buys with practice money, and says so", async () => {
    const { onPlaced } = await open();
    expect(document.body.textContent).toContain("Will it rain?");
    expect(document.body.textContent).toContain("Practice balance $1,000");
    expect(document.body.textContent).toContain(
        "nothing is sent to Polymarket, which takes no new orders where you are (United States)"
    );
    await act(async () => button(/^Buy Yes for \$10$/).click());
    await flush();
    expect(onPlaced).toHaveBeenCalledWith(10);
    expect(load()).toMatchObject({
        cash: 990,
        positions: [{ market: "123", outcome: 0, shares: 20 }],
    });
    // Only public prices were ever asked for: nothing was sent.
    for (const [, init] of (fetch as jest.Mock).mock.calls)
        expect(init.method ?? "GET").toBe("GET");
});

test("a price that moved is shown before anything is bought", async () => {
    const { onPlaced } = await open();
    ask = "0.8";
    await act(async () => button(/^Buy Yes/).click());
    await flush();
    expect(onPlaced).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("The price moved");
    expect(load().cash).toBe(1000);
});

test("Escape closes it", async () => {
    const { onClose } = await open();
    await act(async () => {
        document
            .querySelector("dialog")
            .dispatchEvent(new Event("cancel", { cancelable: true }));
        await new Promise((r) => setTimeout(r, 250));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
});
