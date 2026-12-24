/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { lobbyTokens as lobby } from "@styles/tokens";
import { Panel } from "./checkoutStyles";
import { Sheet } from "./mainnet/checkoutStyle";
import { commerceSidebar } from "./commerceSidebar";

test.each([
    ["game", Sheet],
    ["social", Panel],
] as const)(
    "%s checkout stays below the profile only in a world",
    (_, Dialog) => {
        const host = document.createElement("div");
        document.body.append(host);
        const root = createRoot(host);
        const wasAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
        const shell = document.createElement("div");
        shell.setAttribute("data-experience-chrome", "");
        try {
            act(() =>
                root.render(<Dialog open data-game-overlay="purchase" />)
            );
            const dialog = host.querySelector("dialog");
            const top = `${lobby.header.experienceHeight}px`;
            expect(getComputedStyle(dialog).paddingTop).not.toBe(top);
            document.body.append(shell);
            const style = getComputedStyle(dialog);
            expect(style.paddingTop).toBe(top);
            expect(style.paddingRight).toBe(
                `${lobby.header.experienceGutter}px`
            );
            expect(style.position).toBe("fixed");
            expect(style.inset).toBe("0");
            // jsdom exposes media rules but does not evaluate their queries.
            const media = Array.from(document.styleSheets)
                .flatMap((sheet) => Array.from(sheet.cssRules))
                .map((rule) => rule.cssText)
                .filter((text) => text.includes("[data-experience-chrome]"));
            const phone = media.find((text) => /max-width:\s*372px/.test(text));
            expect(phone).toContain("border-radius:");
            expect(phone).toContain("padding-bottom: 10px");
            const short = media.find((text) =>
                /max-height:\s*440px/.test(text)
            );
            expect(short).toContain("overflow-y: auto");
        } finally {
            act(() => root.unmount());
            shell.remove();
            host.remove();
            (globalThis as any).IS_REACT_ACT_ENVIRONMENT = wasAct;
        }
    }
);

test("the standalone postcard aligns with the same game profile", () => {
    const host = document.createElement("div");
    host.setAttribute("data-experience-chrome", "");
    const style = document.createElement("style");
    style.textContent = commerceSidebar("dialog.oc-moment");
    const dialog = document.createElement("dialog");
    dialog.className = "oc-moment";
    host.append(style, dialog);
    document.body.append(host);
    try {
        const css = getComputedStyle(dialog);
        expect(css.getPropertyValue("--top-gap")).toBe(
            `${lobby.header.experienceHeight}px`
        );
        expect(css.getPropertyValue("--right-gap")).toBe(
            `${lobby.header.experienceGutter}px`
        );
    } finally {
        host.remove();
    }
});
