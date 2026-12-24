/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { walletActivity } from "./WalletActivity";
import type { State } from "./visit";

const grant = {
    address: "0x" + "12".repeat(20),
    expires: 1900000000,
    cap: 7_000_000n,
    remaining: 6_979_978n,
};

test("the inline dollar limit opens Manage independently of the verified receipt", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const before = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const manage = jest.fn();
    const draw = (changes: Partial<State> = {}) => {
        const activity = walletActivity(
            { open: false, embedded: true, grant, ...changes },
            manage
        );
        act(() =>
            root.render(
                <>
                    {activity?.limit}
                    {activity?.row}
                </>
            )
        );
        return host.querySelector<HTMLButtonElement>("[data-limit]");
    };
    try {
        const button = draw();
        expect(button.textContent).toBe("6.98$ left");
        expect(button.getAttribute("aria-label")).toBe(
            "Auto-pay, 6.98$ left. Manage wallet"
        );
        expect(getComputedStyle(button).whiteSpace).toBe("nowrap");
        expect(button.querySelectorAll("svg")).toHaveLength(1);
        expect(button.querySelector("svg mask")).not.toBeNull();
        act(() => button.click());
        expect(manage).toHaveBeenCalledTimes(1);
        expect(draw({ paused: true }).textContent).toBe("Paused");
        draw({ notice: "Updated" });
        expect(host.querySelector('[role="status"]').textContent).toBe(
            "Updated"
        );
        draw({ busy: "Verifying…" });
        expect(host.querySelector('[role="status"]').textContent).toBe(
            "Verifying…"
        );
        expect(draw({ purchase: { automatic: true, fee: 1000n } })).toBe(
            button
        );
        const receipt = host.querySelector("[data-receipt] button");
        expect(receipt.textContent).toContain("Paid 2¢");
        expect(receipt.textContent).not.toContain("left");
        expect(receipt.getAttribute("aria-label")).toContain("−0.1¢");
        expect(
            draw({ grant: { ...grant, remaining: 79_578n } }).textContent
        ).toBe("0.08$ left");
        expect(
            draw({ grant: { ...grant, remaining: 999_978n } }).textContent
        ).toBe("1.00$ left");
        expect(draw({ grant: { ...grant, remaining: 0n } }).textContent).toBe(
            "0.00$ left"
        );
        expect(draw({ grant: undefined })).toBeNull();
    } finally {
        act(() => root.unmount());
        host.remove();
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = before;
    }
});
