/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { baseTokens as base, lobbyTokens as lobby } from "@styles/tokens";
import { Panel } from "./checkoutStyles";
import { Sheet } from "./mainnet/checkoutStyle";
import { commerceSidebar } from "./commerceSidebar";

function world() {
    const shell = document.createElement("div");
    shell.setAttribute("data-experience-chrome", "");
    const header = document.createElement("header");
    header.setAttribute("data-immersive", "");
    shell.append(header);
    return shell;
}

test.each([
    ["game", Sheet],
    ["social", Panel],
] as const)(
    "%s checkout frames the live profile and keeps Close on the left only in a world",
    (_, Dialog) => {
        const host = document.createElement("div");
        document.body.append(host);
        const root = createRoot(host);
        const wasAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
        const shell = world();
        try {
            act(() =>
                root.render(
                    <Dialog open data-game-overlay="purchase" data-guest>
                        <aside>
                            <header>
                                <button className="link">Back</button>
                                <button aria-label="Close" />
                            </header>
                        </aside>
                    </Dialog>
                )
            );
            const dialog = host.querySelector("dialog");
            const close = host.querySelector('[aria-label="Close"]');
            const back = host.querySelector(".link");
            expect(getComputedStyle(close).gridArea).not.toBe("1 / 1");
            document.body.append(shell);
            expect(getComputedStyle(dialog).position).toBe("fixed");
            expect(Number(getComputedStyle(dialog).zIndex)).toBeGreaterThan(
                10010
            );
            expect(getComputedStyle(close).gridArea).toBe("1 / 1");
            expect(getComputedStyle(back).gridArea).not.toBe("1 / 1");
            expect(getComputedStyle(back).display).not.toBe("none");
            const body = getComputedStyle(document.body);
            expect(body.getPropertyValue("--checkout-edge")).toBe(
                `${base.radius.inset}px`
            );
            expect(body.getPropertyValue("--checkout-row")).toContain(
                `${lobby.header.experienceHeight}px`
            );
            // jsdom exposes media queries and pseudo-elements as rules.
            const rules = Array.from(document.styleSheets)
                .flatMap((sheet) => Array.from(sheet.cssRules))
                .map((rule) => rule.cssText);
            expect(
                rules.some(
                    (rule) =>
                        rule.includes(".account-actions::before") &&
                        rule.includes("background: var(--oc-panel)")
                )
            ).toBe(true);
            expect(
                rules.some((rule) => rule.includes("--checkout-width: 100vw"))
            ).toBe(true);
            dialog.open = false;
            expect(
                getComputedStyle(document.body).getPropertyValue(
                    "--checkout-edge"
                )
            ).toBe("");
        } finally {
            act(() => root.unmount());
            shell.remove();
            host.remove();
            (globalThis as any).IS_REACT_ACT_ENVIRONMENT = wasAct;
        }
    }
);

test("the postcard keeps its heading below the profile and its close button at top left", () => {
    const host = world();
    const style = document.createElement("style");
    style.textContent = commerceSidebar("dialog.oc-moment");
    const dialog = document.createElement("dialog");
    dialog.className = "oc-moment";
    dialog.open = true;
    const row = document.createElement("header");
    const close = document.createElement("button");
    row.append(document.createElement("h2"), close);
    dialog.append(row);
    host.append(style, dialog);
    document.body.append(host);
    try {
        const css = getComputedStyle(dialog);
        expect(css.getPropertyValue("--top-gap")).toBe("var(--checkout-edge)");
        expect(css.getPropertyValue("--right-gap")).toBe(
            "var(--checkout-edge)"
        );
        expect(getComputedStyle(close).gridArea).toBe("1 / 1");
        expect(getComputedStyle(row).display).toBe("grid");
    } finally {
        host.remove();
    }
});
