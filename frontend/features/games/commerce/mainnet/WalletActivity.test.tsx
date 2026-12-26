/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { actionTokens } from "@styles/tokens";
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
        const pill = host.querySelector('[role="status"]');
        expect(pill.textContent).toBe("Updated");
        expect(pill.getAttribute("aria-atomic")).toBe("true");
        expect(getComputedStyle(pill).borderRadius).toBe(
            `${actionTokens.radius.pill}px`
        );
        expect(pill.querySelector(".progress-rim")).toBeNull();
        draw({ busy: "Verifying…" });
        expect(host.querySelector('[role="status"]')).toBe(pill);
        expect(pill.textContent).toBe("Verifying…");
        expect(
            pill.querySelector(".progress-rim")?.getAttribute("aria-hidden")
        ).toBe("true");
        expect(pill.querySelector("button")).toBeNull();
        expect(getComputedStyle(pill).pointerEvents).toBe("none");
        expect(draw({ purchase: { automatic: true, fee: 1000n } })).toBe(
            button
        );
        const receipt = host.querySelector("[data-receipt] button");
        expect(receipt.parentElement).toBe(pill);
        expect(pill.querySelector(".progress-rim")).toBeNull();
        expect(receipt.querySelector(".copy > span").textContent).toBe(
            "Lemonade"
        );
        expect(receipt.querySelector(".charge").textContent).toBe("−2¢");
        expect(receipt.textContent).not.toContain("Paid");
        expect(receipt.querySelector("small").textContent).toBe("6.98$ left");
        expect(receipt.getAttribute("aria-label")).toContain(
            "Auto-pay, 6.98$ left"
        );
        expect(receipt.getAttribute("aria-label")).toContain("−0.1¢");
        expect(receipt.getAttribute("aria-label")).toContain("Lemonade paid");
        act(() => (receipt as HTMLButtonElement).click());
        expect(manage).toHaveBeenCalledTimes(2);
        for (const props of [{ paused: true }, { grant: undefined }]) {
            draw({ ...props, purchase: {} });
            expect(receipt.querySelector("small")).toBeNull();
            expect(receipt.getAttribute("aria-label")).not.toContain("left");
        }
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
        const status = () => host.querySelector('[role="status"]');
        // A bird's receipt has the bird in it, and the price of its button.
        const bird = { name: "Ziggy", price: "$1.93", image: "/ziggy.webp" };
        draw({ purchase: { automatic: true, bird }, birdStatus: "Later" });
        const birdPill = status().querySelector("button");
        expect(status().hasAttribute("data-receipt")).toBe(true);
        expect(birdPill.querySelector(".copy > span").textContent).toBe(
            "Ziggy"
        );
        expect(birdPill.querySelector("small").textContent).toBe("6.98$ left");
        expect(birdPill.querySelector(".charge").textContent).toBe("−$1.93");
        expect(
            birdPill.querySelector("[data-portrait] img").getAttribute("src")
        ).toBe("/ziggy.webp");
        expect(birdPill.getAttribute("aria-label")).toBe(
            "Ziggy collected · $1.93. Auto-pay, 6.98$ left. Manage wallet"
        );
        // One followed since a reload has no price, and a new one no picture.
        draw({ paused: true, purchase: { bird: { name: "Pearl" } } });
        expect(status().querySelector(".charge").textContent).toBe("Collected");
        expect(status().querySelector("img")).toBeNull();
        expect(
            status().querySelector("button").getAttribute("aria-label")
        ).toBe("Pearl collected. Manage wallet");
        draw({ birdStatus: "Confirming Ziggy…" });
        expect(status().textContent).toBe("Confirming Ziggy…");
        // News is read before a bird that is still on its way.
        draw({ birdStatus: "Confirming Ziggy…", notice: "Updated" });
        expect(status().textContent).toBe("Updated");
    } finally {
        act(() => root.unmount());
        host.remove();
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = before;
    }
});
