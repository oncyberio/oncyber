/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { guestPanel } from "./GuestPanel";
import { takePrint, keepPrint } from "./handoff";
const mockGoogle = jest.fn(),
    mockWallet = jest.fn();
jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({ isAnonymous: false }),
}));
jest.mock("@components/modals/SignupProvider/ProviderButtonsWrapper", () => ({
    ProviderButtonsWrapper: ({ authCallback, children }) =>
        require("react").cloneElement(children, {
            authWeb2AfterConnect: (provider) => {
                mockGoogle(provider);
                authCallback({ account: "signed", token: "not-saved" });
            },
            onConnectClick: mockWallet,
        }),
}));
jest.mock("@ui/components/WalletButtons", () => ({
    WalletButtons: ({ onConnectClick }) => (
        <button onClick={() => onConnectClick("metamask")}>MetaMask</button>
    ),
}));
const offer = { score: 260, cans: 12 };
const png = "data:image/png;base64,iVBORw0KGgoAAA==";
const canvas = document.createElement("canvas");
canvas.toDataURL = () => png;
afterEach(() => {
    sessionStorage.clear();
    jest.restoreAllMocks();
});
test("guest sees the same print, Google and Ethereum options with no payment or upload", () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const root = createRoot(document.createElement("div"));
    const controller = new AbortController();
    try {
        act(() =>
            root.render(
                guestPanel({
                    canvas,
                    offer,
                    close: jest.fn(),
                    signal: controller.signal,
                })
            )
        );
        const panel = document.querySelector("dialog");
        expect(panel.querySelector("canvas")).toBe(canvas);
        expect(panel.textContent).toContain("260 pts");
        expect(panel.textContent).not.toMatch(
            /Simulate mint|Pay & mint|Publish photo|Save PNG/
        );
        const click = (title: string) =>
            act(() =>
                Array.from(panel.querySelectorAll("button"))
                    .find((x) => x.textContent === title)
                    .click()
            );
        click("MetaMask");
        expect(mockWallet).toHaveBeenCalledWith("metamask");
        click("Continue with Google");
        expect(mockGoogle).toHaveBeenCalledWith("google");
        expect(JSON.stringify(sessionStorage)).not.toContain("not-saved");
        expect(takePrint("signed")).toEqual({ offer, png });
        expect(takePrint("signed")).toBeUndefined();
    } finally {
        act(() => root.unmount());
    }
});
test("discard an expired, mismatched or malformed print", () => {
    keepPrint("signed", canvas, offer);
    expect(takePrint("other")).toBeUndefined();
    keepPrint("signed", canvas, offer);
    jest.spyOn(Date, "now").mockReturnValue(Date.now() + 301000);
    expect(takePrint("signed")).toBeUndefined();
    keepPrint("signed", canvas, { ...offer, score: -1 });
    expect(takePrint("signed")).toBeUndefined();
});
