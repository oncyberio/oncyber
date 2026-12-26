/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { FundingSources } from "./FundingSources";
import { CHAIN } from "./terms";

const host = document.createElement("div");
const previous = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    document.body.append(host);
    root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = previous;
});

function show(balances?: Record<number, bigint>) {
    const back = jest.fn();
    const select = jest.fn();
    act(() =>
        root.render(
            <FundingSources
                amount="5.05"
                walletName="MetaMask"
                sourceId={1}
                balances={balances}
                select={select}
                back={back}
            />
        )
    );
    const rows = Array.from(host.querySelectorAll("button"));
    return { rows, select, back };
}

test("balances sort without switching the reviewed source or rounding a short amount up", () => {
    const { rows, select } = show({
        [CHAIN]: 12_500_000n,
        8453: 5_049_999n,
        42161: 5_050_000n,
        137: 0n,
        1: 12_000_000n,
    });
    expect(
        rows.slice(0, 5).map((row) => row.getAttribute("aria-label"))
    ).toEqual(["MetaMask", "Ethereum", "Arbitrum", "Base", "Polygon"]);
    expect(
        rows.map((row) => row.querySelector(".available").textContent)
    ).toEqual(["$12.50", "$12.00", "$5.05", "$5.04", "$0.00", "—", "—", "—"]);
    expect(host.querySelectorAll("[data-covered]")).toHaveLength(3);
    expect(host.textContent).not.toMatch(/Tempo|OUSD|USDC|Relay/i);
    expect(rows[1].getAttribute("aria-checked")).toBe("true");
    expect(select).not.toHaveBeenCalled();
});
test("keyboard navigation follows displayed order and Escape returns without selecting", () => {
    const { rows, select, back } = show({ 1: 1n });
    const press = (key: string) => {
        document.activeElement.dispatchEvent(
            new KeyboardEvent("keydown", { key, bubbles: true })
        );
    };
    expect(document.activeElement).toBe(rows[1]);
    expect(rows[1].textContent).toContain("<$0.01");
    press("End");
    expect(document.activeElement).toBe(rows.at(-1));
    press("ArrowDown");
    expect(document.activeElement).toBe(rows[0]);
    press("ArrowUp");
    expect(document.activeElement).toBe(rows.at(-1));
    press("Home");
    press("Escape");
    expect(back).toHaveBeenCalledTimes(1);
    expect(select).not.toHaveBeenCalled();
    rows[0].click();
    expect(select).toHaveBeenCalledWith(CHAIN);
});
