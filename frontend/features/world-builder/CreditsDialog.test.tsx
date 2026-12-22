/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import api from "@api/worldBuilder/_api";
import { connectTempo, fundTempo, payTempo, prepareTempo } from "./tempoClient";
import CreditsDialog from "./CreditsDialog";
import { splitCredits, type CreditOrder } from "./credits";

jest.mock("@api/worldBuilder/_api", () => ({
    __esModule: true,
    default: { order: jest.fn(), confirm: jest.fn(), abandon: jest.fn() },
}));
jest.mock("./tempoClient", () => ({
    prepareTempo: jest.fn(),
    connectTempo: jest.fn(),
    fundTempo: jest.fn(),
    payTempo: jest.fn(),
}));

const origin = window.location.origin;
const recipient = "0x" + "a".repeat(40);
const payer = "0x" + "b".repeat(40);
const tx = "0x" + "c".repeat(64);
const quote: CreditOrder = {
    id: "test-order",
    origin,
    payer,
    recipient,
    cents: 500,
    memo: "0x" + "d".repeat(64),
    createdAt: 1,
    startBlock: 5,
    ...splitCredits(500),
};
const base = { balanceMicros: 0, heldMicros: 0 };
const configured = { ...base, checkout: { origin, recipient } };
let host: HTMLDivElement;
let root: Root;
const button = (label: string) =>
    Array.from(host.querySelectorAll("button")).find(
        (button) =>
            button.textContent === label ||
            button.getAttribute("aria-label") === label
    );
const click = (label: string) => act(async () => button(label).click());
const show = window.HTMLDialogElement.prototype.showModal;
const close = window.HTMLDialogElement.prototype.close;
const refresh = jest.fn();
const render = (
    credits: React.ComponentProps<typeof CreditsDialog>["credits"] = configured
) =>
    act(async () =>
        root.render(
            <CreditsDialog
                account="creator"
                credits={credits}
                close={jest.fn()}
                refresh={refresh}
            />
        )
    );

beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    window.HTMLDialogElement.prototype.showModal = jest.fn();
    window.HTMLDialogElement.prototype.close = jest.fn();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    sessionStorage.clear();
    jest.resetAllMocks();
    jest.mocked(prepareTempo).mockResolvedValue(undefined);
    jest.mocked(connectTempo).mockResolvedValue(payer);
    jest.mocked(api.order).mockResolvedValue(quote);
    jest.mocked(payTempo).mockResolvedValue(tx);
    jest.mocked(api.confirm).mockResolvedValue({
        status: "paid",
        balanceMicros: 4750000,
    });
});
afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    window.HTMLDialogElement.prototype.showModal = show;
    window.HTMLDialogElement.prototype.close = close;
    delete (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
});
async function choose() {
    await render();
    await click("$5.00");
    await click("Connect Tempo");
}

test("a wallet deposit never buys credits, and payment requires reviewing the exact order and approving once", async () => {
    await choose();
    expect(host.textContent).toContain("$0.02 hold");
    expect(host.textContent).toContain("catalog rates");
    expect(host.textContent).toContain("5% included");
    expect(host.textContent).toContain("$0.25");
    expect(host.textContent).toContain("$4.75 in AI credits");
    await click("Add OUSD to wallet");
    expect(fundTempo).toHaveBeenCalledWith(
        origin,
        payer,
        500,
        expect.any(AbortSignal)
    );
    expect(api.order).not.toHaveBeenCalled();
    await click("Review payment");
    expect(api.order).toHaveBeenCalledWith({
        expectedAccount: "creator",
        payer,
        cents: 500,
    });
    expect(host.textContent).toContain(recipient);
    expect(host.textContent).toContain(origin);
    expect(payTempo).not.toHaveBeenCalled();
    const pay = button("Pay 5.00 OUSD");
    await act(async () => {
        pay.click();
        pay.click();
    });
    expect(payTempo).toHaveBeenCalledTimes(1);
    expect(api.confirm).toHaveBeenCalledWith({ id: quote.id, hash: tx });
    expect(host.textContent).toContain("Payment confirmed");
    expect(host.textContent).toContain("$4.75");
    expect(refresh).toHaveBeenCalledTimes(1);
    await click("Close credits");
    expect(refresh).toHaveBeenCalledTimes(1);
});

test("an interrupted signing session permits only receipt checks even after keeping the order", async () => {
    jest.mocked(payTempo).mockRejectedValueOnce(new Error("wallet closed"));
    await choose();
    await click("Review payment");
    await click("Cancel order");
    await click("Keep order");
    await click("Pay 5.00 OUSD");
    expect(api.confirm).not.toHaveBeenCalled();
    expect(host.textContent).toContain("Payment unconfirmed");
    await click("I didn’t submit payment");
    await click("Keep order");
    expect(button("Pay 5.00 OUSD")).toBeUndefined();
    await click("Check receipt");
    expect(api.confirm).toHaveBeenCalledWith({ id: quote.id });
    expect(payTempo).toHaveBeenCalledTimes(1);
});

test.each([
    { payer: recipient },
    { recipient: payer },
    { origin: "https://example.org" },
    { cents: 100 },
    { feeMicros: 1 },
    { creditMicros: 1 },
    { hash: tx },
])("refuses to pay if the prepared order changes (%j)", async (change) => {
    jest.mocked(api.order).mockResolvedValue({ ...quote, ...change });
    await choose();
    await click("Review payment");
    expect(button("Pay 5.00 OUSD")).toBeUndefined();
    expect(host.textContent).toContain("Could not prepare");
    expect(payTempo).not.toHaveBeenCalled();
});

test("an interrupted confirmation can recover its hash after reload even if checkout has since closed", async () => {
    jest.mocked(api.confirm).mockRejectedValueOnce(new Error("private"));
    await choose();
    await click("Review payment");
    await click("Pay 5.00 OUSD");
    expect(host.textContent).toContain("Payment unconfirmed");
    expect(host.textContent).not.toContain("private");
    expect(button("Pay 5.00 OUSD")).toBeUndefined();
    await act(async () => root.render(null));
    await render({ ...base, pending: quote });
    expect(host.querySelector("input").value).toBe(tx);
    await click("Check receipt");
    expect(api.confirm).toHaveBeenLastCalledWith({ id: quote.id, hash: tx });
    expect(payTempo).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain("Payment confirmed");
});

test("a missing hash permits memo lookup and then manual receipt entry, with no repeat payment", async () => {
    jest.mocked(api.confirm).mockResolvedValueOnce({
        status: "pending",
        balanceMicros: 0,
    });
    await render({ ...configured, pending: quote });
    await click("Check receipt");
    expect(api.confirm).toHaveBeenCalledWith({ id: quote.id });
    expect(host.textContent).toContain("Still waiting");
    const input = host.querySelector("input");
    const type = (value: string) =>
        act(async () => {
            Object.getOwnPropertyDescriptor(
                HTMLInputElement.prototype,
                "value"
            ).set.call(input, value);
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
    await type("not a transaction");
    expect(button("Check receipt").disabled).toBe(true);
    await type(tx);
    await click("Check receipt");
    expect(api.confirm).toHaveBeenLastCalledWith({ id: quote.id, hash: tx });
    expect(prepareTempo).not.toHaveBeenCalled();
    expect(payTempo).not.toHaveBeenCalled();
});

test("closing an unpaid order requires a second action and later receipt checks remain available", async () => {
    await render({ ...base, pending: quote });
    await click("I didn’t submit payment");
    expect(host.textContent).toContain("five most recently closed orders");
    expect(api.abandon).not.toHaveBeenCalled();
    await click("I didn’t pay · Close order");
    expect(api.abandon).toHaveBeenCalledWith({ id: quote.id });
    await act(async () => root.render(null));
    await render({ ...base, recoverable: [quote] });
    await act(async () =>
        host.querySelector<HTMLButtonElement>("details button").click()
    );
    await click("Check receipt");
    expect(api.confirm).toHaveBeenCalledWith({ id: quote.id });
    expect(payTempo).not.toHaveBeenCalled();
});

test("a past receipt preserves retired prices and its copyable order ID", async () => {
    const past = {
        ...quote,
        id: "older-order",
        cents: 200,
        feeMicros: 80000,
        creditMicros: 1920000,
    };
    const writeText = jest.fn().mockResolvedValue(undefined);
    const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText },
    });
    try {
        await render({ ...base, recoverable: [past] });
        await act(async () =>
            host.querySelector<HTMLButtonElement>("details button").click()
        );
        expect(host.textContent).toContain("4% included");
        expect(host.textContent).toContain("$0.08");
        expect(host.textContent).toContain("$1.92 in AI credits");
        expect(host.textContent).toContain(past.id);
        await click("Copy order ID");
        expect(writeText).toHaveBeenCalledWith(past.id);
        expect(host.textContent).toContain("Copied");
        expect(api.confirm).not.toHaveBeenCalled();
        await click("Check receipt");
        expect(api.confirm).toHaveBeenCalledWith({ id: past.id });
        expect(host.textContent).toContain("$1.92 in Oncyber");
        expect(host.textContent).toContain(past.id);
    } finally {
        if (original) Object.defineProperty(navigator, "clipboard", original);
        else Reflect.deleteProperty(navigator, "clipboard");
    }
});
