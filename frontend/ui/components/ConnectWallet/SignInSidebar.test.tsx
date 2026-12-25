/** @jest-environment jsdom */
// The sign-in sidebar with its real rows, in the real shared sidebar. Only
// the wallets, the account API and the page chrome are stand-ins.
import React from "react";
import { createRoot } from "react-dom/client";
import { UserContext } from "@components/context/UserContext";
import { sendSignInLink } from "@features/auth/providers/password";
import { connectors } from "../../../dApp/connect";
import ConnectWallet from "./index";

const act = (React as any).act;
(global as any).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({}),
    USER_LOGIN: "USER_LOGIN",
}));
jest.mock("../../../dApp/connect", () => ({
    connectors: { metamask: jest.fn(), wallet_connect: jest.fn() },
}));
jest.mock("@api/accounts/_api", () => ({}), { virtual: true });
jest.mock("@features/auth/providers/password", () => ({
    sendSignInLink: jest.fn(),
}));
jest.mock("@components/modals/Modal", () => () => {
    throw new Error("The sidebar is not a modal.");
});
jest.mock("@components/context/ThemeProvider", () => ({
    useCyberTheme: () => ({ isLightTheme: true }),
}));
jest.mock("@components/_3DExhibit-v2/three/constants", () => ({
    IS_MOBILE: false,
}));
jest.mock("@components/Form", () => ({ Button: "button" }));
jest.mock("@ui/components/IconButton", () => ({ IconButton: () => null }));
jest.mock("@ui/components/IconImg", () => () => null);
jest.mock("@components/CloudinaryNextImage", () => ({
    CloudinaryNextImage: () => null,
}));
jest.mock(
    "@features/landing-carousel/components/CyberloopMark",
    () => () => null
);
jest.mock("@utils/analytics", () => ({
    amplitude_logAnalyticsEvent: jest.fn(),
}));
jest.mock("next/router", () => ({ useRouter: () => ({ route: "/" }) }));

const metamask = connectors.metamask as unknown as jest.Mock;
const send = sendSignInLink as jest.Mock;
const authHandler = jest.fn();
const toggle = jest.fn();

let root: ReturnType<typeof createRoot>;
let container: HTMLDivElement;
let opener: HTMLButtonElement;
const render = (open: boolean) =>
    act(async () =>
        root.render(
            <UserContext.Provider
                value={{ authHandler, dispatch: jest.fn() } as any}
            >
                <ConnectWallet
                    open={open}
                    sidebar
                    photo="/me.webp"
                    toggle={toggle}
                />
            </UserContext.Provider>
        )
    );
beforeEach(async () => {
    jest.clearAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => {});
    jest.spyOn(console, "log").mockImplementation(() => {});
    // jsdom lays nothing out; only controls with a box take focus.
    jest.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([
        {},
    ] as any);
    window.matchMedia = jest.fn(() => ({ matches: true })) as any;
    opener = document.createElement("button");
    container = document.createElement("div");
    document.body.append(opener, container);
    opener.focus();
    root = createRoot(container);
    await render(true);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
    opener.remove();
    jest.restoreAllMocks();
});

const sidebar = () => document.querySelector<HTMLElement>("dialog[open]");
const title = () => sidebar().querySelector("h2").textContent;
const row = (key: string) =>
    sidebar().querySelector<HTMLElement>(`[data-option="${key}"]`);
const control = (name: string) =>
    [...sidebar().querySelectorAll<HTMLElement>("button, a")].find(
        (element) =>
            element.textContent.trim() === name ||
            element.getAttribute("aria-label") === name
    );
const press = (element: HTMLElement) =>
    act(async () => {
        element.focus();
        element.click();
    });
const key = (name: string, init = {}) =>
    act(async () => {
        document.activeElement.dispatchEvent(
            new KeyboardEvent("keydown", {
                key: name,
                bubbles: true,
                cancelable: true,
                ...init,
            })
        );
    });
const type = (value: string) =>
    act(async () => {
        const field = sidebar().querySelector("input");
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value"
        ).set.call(field, value);
        field.dispatchEvent(new Event("input", { bubbles: true }));
    });
const submit = () =>
    act(async () => {
        sidebar()
            .querySelector("form")
            .dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true })
            );
    });

test("opens on the ways to sign in, with the rest of the wallets one press away", async () => {
    expect(title()).toBe("Sign in to oncyber");
    expect(sidebar().querySelector("img").getAttribute("src")).toBe("/me.webp");
    const keys = () =>
        [...sidebar().querySelectorAll<HTMLElement>("[data-option]")].map(
            (element) => element.dataset.option
        );
    expect(keys()).toEqual([
        "wallet_connect",
        "metamask",
        "twitter",
        "google",
        "email",
    ]);
    expect(document.activeElement).toBe(row("wallet_connect"));

    await press(control("More wallets"));
    expect(keys().slice(0, 4)).toEqual([
        "wallet_connect",
        "metamask",
        "tezos",
        "solana",
    ]);
    expect(control("More wallets")).toBeUndefined();
    expect(document.activeElement).toBe(row("tezos"));
});

test("a sign-in that fails is said under its row, which keeps focus", async () => {
    let fail: (reason: unknown) => void;
    metamask.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    await press(row("metamask"));
    expect(row("metamask").textContent).toContain("Loading…");

    // One at a time: the other rows wait, without losing their place.
    expect(row("google").getAttribute("aria-disabled")).toBe("true");
    await act(async () => row("google").click());
    expect(authHandler).not.toHaveBeenCalled();

    await act(async () => fail(new Error("Unable to connect")));
    const notice = sidebar().querySelector('[data-beside="metamask"]');
    expect(notice.previousElementSibling).toBe(row("metamask"));
    const alert = notice.querySelector('[role="alert"]');
    expect(alert.getAttribute("data-surface")).toBe("dark");
    expect(document.activeElement).toBe(row("metamask"));
    expect(row("google").hasAttribute("aria-disabled")).toBe(false);

    metamask.mockRejectedValue({ code: 4001, message: "User rejected" });
    await press(control("Retry"));
    expect(sidebar().querySelector('[role="alert"]')).toBeNull();
    expect(
        sidebar().querySelector('[data-beside="metamask"]').textContent
    ).toBe("You closed the wallet request.");
});

test("email is a step of its own, and Escape or Back returns to its row", async () => {
    await press(row("email"));
    expect(title()).toBe("Sign in with email");
    expect(document.activeElement).toBe(sidebar().querySelector("input"));
    await key("Escape");
    expect(title()).toBe("Sign in to oncyber");
    expect(document.activeElement).toBe(row("email"));
    expect(toggle).not.toHaveBeenCalled();

    await press(row("email"));
    send.mockResolvedValueOnce({
        success: false,
        message: "Enter a valid email address.",
    });
    await type("nobody");
    await submit();
    expect(sidebar().querySelector('[data-beside="email"]').textContent).toBe(
        "Enter a valid email address."
    );

    send.mockResolvedValueOnce({ success: true });
    await type("visitor@example.com");
    await submit();
    expect(send).toHaveBeenLastCalledWith("visitor@example.com", undefined);
    expect(title()).toBe("Check your inbox");
    expect(sidebar().textContent).toContain("visitor@example.com");
    expect(document.activeElement).toBe(control("Open Gmail"));

    await press(control("Try again or use another email"));
    expect(title()).toBe("Sign in with email");
    await press(control("Back"));
    expect(document.activeElement).toBe(row("email"));
});

test("arrow keys go through the rows, and Tab stays in the sidebar", async () => {
    await key("ArrowDown");
    expect(document.activeElement).toBe(row("metamask"));
    await key("ArrowUp");
    await key("ArrowUp");
    expect(document.activeElement).toBe(control("Close sidebar"));
    await key("Tab", { shiftKey: true });
    expect(document.activeElement).toBe(row("email"));
    await key("Tab");
    expect(document.activeElement).toBe(control("Close sidebar"));
});

test("Escape, Close and a press beside it close the sidebar, and focus goes back", async () => {
    await key("Escape");
    expect(toggle).toHaveBeenCalledTimes(1);
    await press(control("Close sidebar"));
    expect(toggle).toHaveBeenCalledTimes(2);

    const down = (element: Element) =>
        act(async () => {
            element.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        });
    await down(sidebar().querySelector("aside"));
    expect(toggle).toHaveBeenCalledTimes(2);
    await down(sidebar());
    expect(toggle).toHaveBeenCalledTimes(3);
    expect(toggle).toHaveBeenLastCalledWith(false);

    await render(false);
    expect(sidebar()).toBeNull();
    expect(document.activeElement).toBe(opener);
});
