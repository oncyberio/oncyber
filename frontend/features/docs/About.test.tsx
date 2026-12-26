/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import About from "../../pages/about";

jest.mock("@utils/analytics", () => ({
    amplitude_logAnalyticsEvent: jest.fn(),
}));

test("What’s New expands beside Explore worlds without leaving About", () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const page = document.body.appendChild(document.createElement("div"));
    const root = createRoot(page);
    try {
        act(() => root.render(<About lead="Oncyber" faq={[]} />));
        const button = page.querySelector<HTMLButtonElement>(
            "button[aria-controls='whats-new']"
        );
        expect(button.textContent).toBe("What’s New");
        expect(button.previousElementSibling.textContent).toBe(
            "Explore worlds"
        );
        expect(button.querySelector("img").alt).toBe("");
        const log = document.getElementById(
            button.getAttribute("aria-controls")
        );
        expect(log.hidden).toBe(true);
        expect(button.getAttribute("aria-expanded")).toBe("false");
        button.focus();
        act(() => button.click());
        expect(document.activeElement).toBe(button);
        expect(button.getAttribute("aria-expanded")).toBe("true");
        expect(log.hidden).toBe(false);
        expect(log.getAttribute("aria-labelledby")).toBe(button.id);
        const dates = Array.from(
            log.querySelectorAll("time"),
            (time) => time.dateTime
        );
        expect(dates).toEqual([...dates].sort().reverse());
        expect(dates).toContain("2026-12-26");
        expect(log.textContent).toContain("Compact Faces");
        expect(log.textContent).toContain("Make leader");
        act(() => {
            button.dispatchEvent(
                new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
            );
        });
        expect(log.hidden).toBe(true);
        expect(document.activeElement).toBe(button);
        act(() => button.click());
        act(() => button.click());
        expect(log.hidden).toBe(true);
    } finally {
        act(() => root.unmount());
        page.remove();
    }
});
