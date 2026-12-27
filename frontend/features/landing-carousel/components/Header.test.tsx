/** @jest-environment jsdom */
import React from "react";
import { createRoot } from "react-dom/client";
import { Simulate } from "react-dom/test-utils";
import { UserContext } from "@components/context/UserContext";
import I18nProvider from "@components/context/I18nContext";
import {
    adoptGuestId,
    guestId,
    guestName,
    resetGuestIdentity,
} from "@utils/guestIdentity";
import { showError, showModal } from "@components/Dialogs";
import Header from "./Header";
import { nodeEnv } from "@env";
import { lobbyTokens } from "@styles/tokens";
import { walletActivity } from "@features/games/commerce/mainnet/WalletActivity";
import { CheckoutProfile } from "@features/games/commerce/mainnet/CheckoutProfile";
import {
    balanceChanged,
    registerCounter,
} from "@features/games/commerce/accountWallet";
const mockRead = jest.fn();
jest.mock("@features/games/commerce/tempo", () => ({
    readWalletPreview: (...args) => mockRead(...args),
}));
jest.mock("@features/games/commerce/mainnet/terms", () => ({
    ...jest.requireActual("@features/games/commerce/mainnet/terms"),
    ORIGIN: globalThis.location.origin,
}));

const mockModalProps: any[] = [];
jest.mock("next/router", () => ({ useRouter: () => ({ asPath: "/" }) }));
const act = (React as any).act;
(global as any).IS_REACT_ACT_ENVIRONMENT = true;
jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({}),
}));
jest.mock("@components/InAppLink", () => ({
    __esModule: true,
    default: require("react").forwardRef(({ children, ...props }, ref) => (
        <a {...props} ref={ref}>
            {children}
        </a>
    )),
}));
jest.mock("next/dynamic", () => () => (props) => {
    mockModalProps.push(props);
    return <div data-testid="account-modal" />;
});
jest.mock("./CyberloopMark", () => () => <span />);
jest.mock("@components/Dialogs", () => ({
    showError: jest.fn(),
    showModal: jest.fn(),
}));
jest.mock("@utils/analytics", () => ({
    amplitude_logAnalyticsEvent: jest.fn(),
}));

let root: ReturnType<typeof createRoot>, container: HTMLDivElement;
const logout = jest.fn();
const account = {
    user: { id: "0x1234567890123456789012345678901234567890" },
    userData: { username: "@rayan", avatar: "/avatar.jpg" },
    authenticated: true,
    isAnonymous: false,
    logout,
};
beforeEach(() => {
    jest.clearAllMocks();
    mockModalProps.length = 0;
    logout.mockResolvedValue(undefined);
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
        configurable: true,
        value() {
            this.setAttribute("open", "");
        },
    });
    Object.defineProperty(HTMLDialogElement.prototype, "close", {
        configurable: true,
        value() {
            this.removeAttribute("open");
        },
    });
    window.matchMedia = jest.fn(() => ({ matches: true })) as any;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.useRealTimers();
});
function render(value: any = account, props = {}) {
    act(() =>
        root.render(
            <UserContext.Provider value={value}>
                <Header
                    menu={<button>Feeds</button>}
                    search={null}
                    {...props}
                />
                <button id="outside">Outside</button>
            </UserContext.Provider>
        )
    );
}
function trigger() {
    return container.querySelector<HTMLButtonElement>(".account-profile");
}
function items() {
    return Array.from(
        document.querySelectorAll<HTMLElement>("[data-account-item]")
    );
}
function closeButton() {
    return document.querySelector<HTMLButtonElement>(
        'dialog header button[aria-label="Close sidebar"]'
    );
}
function key(element: HTMLElement, key: string) {
    const event = new KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
    });
    act(() => element.dispatchEvent(event));
    return event;
}
function open() {
    act(() => {
        trigger().focus();
        Simulate.click(trigger());
    });
}

it("keeps the account identity and exposes separate spaces and destinations links", () => {
    render();
    expect(trigger().textContent).toContain("@rayan");
    expect(trigger().textContent).toContain("0x1234…7890");
    expect(trigger().querySelector("img").getAttribute("src")).toBe(
        "/avatar.jpg"
    );
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    open();
    expect(
        items().map(
            (item) =>
                item.querySelector("strong")?.textContent || item.textContent
        )
    ).toEqual([
        "My spaces",
        "My destinations",
        "Friends",
        "Edit profile",
        "Linked accounts",
        "Sign out",
    ]);
    // My spaces opens your worlds on the main page; there is no profile page.
    expect(items()[0].getAttribute("href")).toBe("/?create=gallery&spaces=all");
    expect(document.body.textContent).not.toContain("View profile");
    expect(items()[1].getAttribute("href")).toBe("/destinations");
    expect(document.activeElement).toBe(items()[0]);
    act(() => Simulate.click(items()[1]));
    expect(items()).toHaveLength(0);
    expect(document.activeElement).toBe(trigger());
});

it("contains keyboard focus, supports Escape, and returns focus to the account trigger", () => {
    render();
    act(() => trigger().focus());
    key(trigger(), "ArrowUp");
    expect(document.activeElement).toBe(items()[5]);
    // The sidebar skips controls with no layout box. jsdom lays out none.
    const controls = document.querySelectorAll<HTMLElement>(
        "dialog button, dialog a"
    );
    controls.forEach((el) =>
        jest
            .spyOn(el, "getClientRects")
            .mockReturnValue([
                el.getBoundingClientRect(),
            ] as unknown as DOMRectList)
    );
    const close = closeButton();
    key(document.activeElement as HTMLElement, "Tab");
    expect(document.activeElement).toBe(close);
    const back = new KeyboardEvent("keydown", {
        key: "Tab",
        shiftKey: true,
        bubbles: true,
        cancelable: true,
    });
    act(() => close.dispatchEvent(back));
    expect(document.activeElement).toBe(items()[5]);
    const escape = key(document.activeElement as HTMLElement, "Escape");
    expect(escape.defaultPrevented).toBe(true);
    expect(items()).toHaveLength(0);
    expect(document.activeElement).toBe(trigger());
    key(trigger(), "ArrowDown");
    expect(document.activeElement).toBe(items()[0]);
});

it("opens above the page, dismisses on the backdrop, and restores page scrolling", () => {
    render();
    document.body.style.overflow = "clip";
    open();
    const dialog = document.querySelector("dialog");
    expect(dialog.parentElement).toBe(document.body);
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.hasAttribute("open")).toBe(true);
    expect(document.body.style.overflow).toBe("hidden");
    act(() => Simulate.pointerDown(dialog));
    expect(document.querySelector("dialog")).toBeNull();
    expect(document.body.style.overflow).toBe("clip");
    expect(document.activeElement).toBe(trigger());
    document.body.style.overflow = "";
});

it("unmounting during the exit animation cancels its timer and removes the panel", () => {
    jest.useFakeTimers();
    window.matchMedia = jest.fn(() => ({ matches: false })) as any;
    render();
    open();
    key(document.activeElement as HTMLElement, "Escape");
    expect(document.querySelector("dialog").getAttribute("data-closing")).toBe(
        "true"
    );
    render({ ...account, authenticated: false });
    expect(document.querySelector("dialog")).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
    expect(document.body.style.overflow).toBe("");
});

it("linked accounts uses the existing connections form after closing the sidebar", () => {
    render();
    open();
    act(() => Simulate.click(items()[4]));
    expect(document.querySelector("dialog")).toBeNull();
    expect(showModal).toHaveBeenCalledWith(
        expect.objectContaining({ props: { defaultStep: "connections" } })
    );
});

it("opens the existing profile settings and signs out through UserContext", async () => {
    render();
    open();
    act(() => Simulate.click(items()[3]));
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(items()).toHaveLength(0);
    open();
    await act(async () => Simulate.click(items()[5]));
    expect(logout).toHaveBeenCalledTimes(1);
    expect(items()).toHaveLength(0);
    expect(showError).not.toHaveBeenCalled();
});

it("retains sign in for signed-out and anonymous users", () => {
    render({ ...account, authenticated: false });
    expect(trigger()).toBeNull();
    expect(container.querySelector(".sign-in").textContent).toContain(
        "Sign in"
    );
    act(() => Simulate.click(container.querySelector(".sign-in")));
    expect(
        container.querySelector('[data-testid="account-modal"]')
    ).not.toBeNull();
    expect(
        mockModalProps[mockModalProps.length - 1].skipRedirectToAccount
    ).toBe(false);
    render({ ...account, isAnonymous: true });
    expect(trigger()).toBeNull();
});

it("opens sign-in beside the page on the console, from the glass sign-in button", () => {
    const asked = () => mockModalProps[mockModalProps.length - 1];
    render({ ...account, authenticated: false });
    act(() => Simulate.click(container.querySelector(".sign-in")));
    expect(asked()).toMatchObject({ open: true, sidebar: false });
    act(() => asked().toggle());

    render(
        { ...account, authenticated: false },
        { consolePortrait: "/me.webp" }
    );
    const portrait = container.querySelector(".sign-in");
    expect(portrait.getAttribute("aria-expanded")).toBe("false");
    act(() => Simulate.click(portrait));
    expect(portrait.getAttribute("aria-expanded")).toBe("true");
    expect(asked()).toMatchObject({
        open: true,
        sidebar: true,
        photo: "/me.webp",
    });
});

describe("Home account and sign-in labels", () => {
    const home = { consolePortrait: "/me.webp" };
    const member = { ...account, isSignedIn: true };
    const guest = { ...account, authenticated: false, isSignedIn: false };
    const identity = () =>
        container
            .querySelector<HTMLElement>(".sign-in, .account-profile")
            .getAttribute("aria-label")
            .split(" — ")[0];
    beforeEach(() => {
        resetGuestIdentity();
        localStorage.setItem("oncyber:guest-number", "2048");
    });
    afterEach(() => {
        resetGuestIdentity();
        localStorage.removeItem("oncyber:guest-number");
        localStorage.removeItem("i18n");
    });

    it("keeps the lobby's number across reloads and uses the current page's guest in a frame", () => {
        render(guest, home);
        expect(guestName(guestId())).toBe("Guest #2048");
        expect(identity()).toBe("Guest#2048");
        const button = container.querySelector(".sign-in");
        expect(button.textContent).toBe("Sign in");
        expect(button.querySelector(".sign-in-glass")).not.toBeNull();
        expect(button.querySelector("svg")).not.toBeNull();
        expect(button.querySelector(".account-avatar")).toBeNull();
        expect(button.getAttribute("aria-label")).toContain("Sign in");
        act(() => root.render(null));
        resetGuestIdentity();
        render({ ...account, isAnonymous: true }, home);
        expect(identity()).toBe("Guest#2048");
        act(() => root.render(null));
        adoptGuestId("Anon-42-shared");
        render(guest, home);
        expect(identity()).toBe("Guest#42");
        expect(localStorage.getItem("oncyber:guest-number")).toBe("2048");
    });

    it("translates the guest name and sign-in action in Spanish", () => {
        localStorage.setItem("i18n", "es");
        act(() =>
            root.render(
                <I18nProvider>
                    <UserContext.Provider value={guest as any}>
                        <Header menu={null} search={null} {...home} />
                    </UserContext.Provider>
                </I18nProvider>
            )
        );
        expect(identity()).toBe("Invitado#2048");
        expect(container.querySelector(".sign-in").textContent).toBe(
            "Iniciar sesión"
        );
    });

    it("shows just the photo, keeps the name accessible and opens the sidebar", () => {
        render(member, home);
        expect(trigger().querySelector("img").getAttribute("src")).toBe(
            "/avatar.jpg"
        );
        expect(trigger().textContent).toBe("");
        expect(trigger().getAttribute("aria-label")).toBe(
            "rayan — Account menu"
        );
        expect(trigger().querySelector(".account-detail")).toBeNull();
        const username = "a_long_handle_on_a_small_screen";
        render({ ...member, userData: { username } }, home);
        expect(trigger().querySelector("img").getAttribute("src")).toBe(
            home.consolePortrait
        );
        expect(trigger().getAttribute("title")).toBe(username);
        expect(trigger().querySelector(".account-avatar")).not.toBeNull();
        open();
        expect(items().length).toBeGreaterThan(0);
        key(document.activeElement as HTMLElement, "Escape");
        expect(document.activeElement).toBe(trigger());
    });

    it("drops a cached name when the session expires", () => {
        render(member, home);
        expect(identity()).toBe("rayan");
        render({ ...member, isSignedIn: false }, home);
        expect(identity()).toBe("Guest#2048");
    });

    it.each([
        "",
        "Anon-3581-not-a-name",
        "regulatory_tomato",
        "mail@example.com",
        "0x12345678abcdef",
        "my-linked-wallet",
    ])("does not show a private or missing username (%s)", (username) => {
        render(
            {
                ...member,
                userData: {
                    username,
                    walletId: "my-linked-wallet",
                    walletCustomName: "Private",
                },
            },
            home
        );
        expect(trigger().textContent).toBe("");
        expect(trigger().getAttribute("aria-label")).toBe(
            "Guest#2048 — Account menu"
        );
        expect(trigger().innerHTML).not.toMatch(
            /Private|mail@|0x123|linked-wallet|Anon-/
        );
    });
});

it("dismisses stale account navigation when the account changes", () => {
    render();
    open();
    render({ ...account, user: { id: "another-wallet" }, userData: {} });
    expect(items()).toHaveLength(0);
    open();
    expect(items()).toHaveLength(6);
});

it("preserves runtime identity updates after signing in from an experience", async () => {
    const onConnected = jest.fn();
    render({ ...account, authenticated: false }, { onConnected });
    act(() => Simulate.click(container.querySelector(".sign-in")));
    expect(
        mockModalProps[mockModalProps.length - 1].skipRedirectToAccount
    ).toBe(true);
    const profile = { username: "visitor" };
    await act(async () =>
        mockModalProps[mockModalProps.length - 1].callbackAfterAuth(
            "test-token",
            "test-account",
            {},
            { userData: profile }
        )
    );
    expect(onConnected).toHaveBeenCalledWith(
        profile,
        "test-account",
        "test-token"
    );
});

it("opens friends from the account menu and closes it on account change", () => {
    render();
    open();
    act(() => Simulate.click(items()[2]));
    expect(items()).toHaveLength(0);
    expect(mockModalProps[mockModalProps.length - 1].onClose).toEqual(
        expect.any(Function)
    );
    render({ ...account, user: { id: "another-account" } });
    expect(container.querySelector('[data-testid="account-modal"]')).toBeNull();
});

function languageButton() {
    return document.querySelector<HTMLButtonElement>(
        'dialog button[aria-controls$="-languages"]'
    );
}
function languageOptions() {
    return Array.from(
        document.querySelectorAll<HTMLButtonElement>(
            'dialog [role="group"] button[lang]'
        )
    );
}

it("changes the language from the profile sidebar", () => {
    const I18nProvider = require("@components/context/I18nContext").default;
    localStorage.clear();
    act(() =>
        root.render(
            <I18nProvider>
                <UserContext.Provider value={account as any}>
                    <Header menu={null} search={null} />
                </UserContext.Provider>
            </I18nProvider>
        )
    );
    expect(container.querySelector(".language-switch")).toBeNull();
    open();
    const row = languageButton();
    expect(row.textContent).toContain("English");
    act(() => Simulate.click(row));
    expect(languageOptions().map((option) => option.textContent)).toEqual([
        "English",
        "Español",
        "日本語",
        "한국어",
        "中文",
    ]);
    act(() => Simulate.click(languageOptions()[1]));
    expect(languageOptions()[1].getAttribute("aria-pressed")).toBe("true");
    expect(localStorage.getItem("i18n")).toBe("es");
    expect(document.documentElement.lang).toBe("es");
});

it("matches the current route regardless of query order or hash", () => {
    const { sameRoute } = require("./AccountSidebar");
    const href = "/?create=gallery&spaces=all";
    expect(sameRoute("/?spaces=all&create=gallery#top", href)).toBe(true);
    expect(sameRoute("/?create=gallery", href)).toBe(false);
    expect(sameRoute("/", href)).toBe(false);
    expect(sameRoute("/destinations", "/destinations")).toBe(true);
});

it("stores a language picked from the sidebar even when it already shows", () => {
    const I18nProvider = require("@components/context/I18nContext").default;
    localStorage.clear();
    act(() =>
        root.render(
            <I18nProvider>
                <UserContext.Provider value={account as any}>
                    <Header menu={null} search={null} />
                </UserContext.Provider>
            </I18nProvider>
        )
    );
    open();
    act(() => Simulate.click(languageButton()));
    act(() => Simulate.click(languageOptions()[0]));
    expect(localStorage.getItem("i18n")).toBe("en");
});

describe("commerce account controls", () => {
    const visitor = {
        ...account,
        isSignedIn: true,
        userData: { ...account.userData, username: "regulatory_tomato" },
    };
    const payer = { address: visitor.user.id, cents: 0, external: true };
    const prev = nodeEnv.GAME_COMMERCE;
    beforeEach(() => {
        nodeEnv.GAME_COMMERCE = true;
        mockRead.mockReset().mockResolvedValue(payer);
    });
    afterEach(() => {
        nodeEnv.GAME_COMMERCE = prev;
    });
    const settle = async () =>
        act(async () => {
            await Promise.resolve();
        });
    it("the Home trigger never shows a balance, even while wallet details are open", async () => {
        mockRead.mockResolvedValue({ ...payer, cents: 1234 });
        render(
            { ...visitor, userData: account.userData },
            { consolePortrait: "/me.webp" }
        );
        await settle();
        expect(trigger().textContent).toBe("");
        open();
        await settle();
        expect(document.querySelector(".account-wallet").textContent).toContain(
            "$12.34"
        );
        expect(trigger().textContent).toBe("");
        expect(trigger().getAttribute("aria-label")).toBe(
            "rayan — Account menu"
        );
        expect(trigger().hasAttribute("data-wallet")).toBe(false);
    });
    describe("private Tempo mainnet balance", () => {
        const originalMainnet = nodeEnv.TEMPO_MAINNET;
        const originalFetch = globalThis.fetch;
        const request = jest.fn();
        const response = (units: unknown, account = visitor.user.id) => ({
            ok: true,
            json: async () => ({ account, units }),
        });
        const value = () => document.querySelector(".wallet-value").textContent;
        const refresh = () =>
            act(() =>
                Simulate.click(document.querySelector(".refresh-wallet"))
            );
        beforeEach(() => {
            nodeEnv.TEMPO_MAINNET = true;
            globalThis.fetch = request.mockReset();
        });
        afterEach(() => {
            nodeEnv.TEMPO_MAINNET = originalMainnet;
            globalThis.fetch = originalFetch;
            history.replaceState(null, "", "/");
        });
        it("shares a single verified balance between the navbar and the open or closed profile", async () => {
            request.mockResolvedValueOnce(response("0"));
            const manage = jest.fn();
            const clear = registerCounter(visitor.user.id, manage);
            try {
                render({ ...visitor, isAnonymous: true });
                await act(async () => balanceChanged());
                expect(request).not.toHaveBeenCalled();
                render(visitor);
                await settle();
                expect(trigger().textContent).toContain("$0.00");
                expect(
                    trigger().querySelector("[data-mainnet]")
                ).not.toBeNull();
                expect(document.querySelector(".account-wallet")).toBeNull();
                open();
                await settle();
                expect(request).toHaveBeenCalledTimes(1);
                expect(request).toHaveBeenCalledWith("/api/commerce/embedded", {
                    method: "POST",
                    mode: "same-origin",
                    credentials: "same-origin",
                    redirect: "error",
                    cache: "no-store",
                    headers: {
                        "Content-Type": "application/json",
                        "X-OC-Embedded": "1",
                    },
                    body: JSON.stringify({
                        action: "balance",
                        account: visitor.user.id,
                    }),
                    signal: expect.any(AbortSignal),
                });
                const card = document.querySelector(".account-wallet");
                expect(
                    card.querySelector(".wallet-top strong").textContent
                ).toBe("Balance");
                expect(
                    card.querySelector(".wallet-top [data-cyberloop-form]")
                ).not.toBeNull();
                expect(card.textContent).not.toMatch(/Tempo|OUSD/);
                expect(card.querySelector(".wallet-copy")).toBeNull();
                expect(card.querySelector(".refresh-wallet")).toBeNull();
                expect(card.querySelectorAll("button")).toHaveLength(1);
                expect(value()).toBe("$0.00");
                request.mockResolvedValueOnce(response("1"));
                await act(async () => balanceChanged());
                expect(value()).toBe("$0.00");
                request.mockResolvedValueOnce(response("1234567891"));
                await act(async () => balanceChanged());
                expect(value()).toBe("$1,234.57");
                expect(trigger().textContent).toContain("$1,234.57");
                expect(trigger().getAttribute("aria-label")).toContain(
                    "$1,234.57"
                );
                expect(trigger().textContent).not.toContain("Test");
                expect(mockRead).not.toHaveBeenCalled();
                act(() =>
                    Simulate.click(card.querySelector("[data-account-item]"))
                );
                expect(manage).toHaveBeenCalledTimes(1);
                request.mockResolvedValueOnce(response("20000"));
                await act(async () => balanceChanged());
                expect(request).toHaveBeenCalledTimes(4);
                expect(trigger().textContent).toContain("$0.02");
            } finally {
                clear();
            }
        });
        it("does not offer another wallet over an existing wallet sheet", async () => {
            request.mockResolvedValue(response("4182000"));
            act(() =>
                root.render(
                    <UserContext.Provider value={visitor as any}>
                        <div data-experience-chrome>
                            <Header immersive menu={null} search={null} />
                        </div>
                        <dialog open data-game-overlay="purchase">
                            <CheckoutProfile account={visitor.user.id} />
                            <input defaultValue="5" />
                        </dialog>
                    </UserContext.Provider>
                )
            );
            await settle();
            const profile = container.querySelector<HTMLButtonElement>(
                'dialog [aria-haspopup="dialog"]'
            );
            const draft = container.querySelector("input");
            draft.value = "12";
            act(() => {
                profile.focus();
                profile.click();
            });
            const card = document.querySelector(".account-wallet");
            expect(card.textContent).toContain("Balance");
            expect(value()).toBe("$4.18");
            expect(card.querySelector("button")).toBeNull();
            act(() => closeButton().click());
            expect(document.activeElement).toBe(profile);
            expect(container.querySelector("input")).toBe(draft);
            expect(draft.value).toBe("12");
            expect(document.querySelectorAll("dialog")).toHaveLength(1);
            expect(request).toHaveBeenCalledTimes(1);
        });
        it("returns from Pending to the same open checkout and forgets it on close", async () => {
            request.mockResolvedValue(response("4182000"));
            const mount = (account?: string) =>
                act(() =>
                    root.render(
                        <UserContext.Provider value={visitor as any}>
                            <div data-experience-chrome>
                                <Header immersive menu={null} search={null} />
                            </div>
                            {account && (
                                <dialog open data-game-overlay="purchase">
                                    <CheckoutProfile
                                        account={account}
                                        item={{
                                            name: "Cold lemonade",
                                            image: "/game-media/lemonade.webp",
                                        }}
                                    />
                                    <input defaultValue="4" />
                                </dialog>
                            )}
                        </UserContext.Provider>
                    )
                );
            const profile = () =>
                container.querySelector<HTMLButtonElement>(
                    'dialog [aria-haspopup="dialog"]'
                );
            const pending = () =>
                document.querySelector<HTMLButtonElement>(
                    ".account-wallet .pending-checkout"
                );
            mount("other-account");
            await settle();
            expect(profile()).toBeNull();
            mount(visitor.user.id);
            const review = container.querySelector("input");
            review.value = "7";
            const show = () =>
                act(() => {
                    profile().focus();
                    profile().click();
                });
            show();
            expect(pending().textContent).toContain("Cold lemonade");
            expect(
                document.querySelectorAll(".account-wallet button")
            ).toHaveLength(1);
            expect(pending().textContent).toContain("Pending");
            expect(pending().querySelector("img").getAttribute("src")).toBe(
                "/game-media/lemonade.webp"
            );
            act(() => pending().click());
            expect(document.activeElement).toBe(profile());
            expect(container.querySelector("input")).toBe(review);
            expect(review.value).toBe("7");
            show();
            mount();
            expect(pending()).toBeNull();
            expect(
                document.querySelector(".account-wallet").textContent
            ).toContain("Manage wallet");
            expect(request).toHaveBeenCalledTimes(1);
        });
        it("keeps the auto-pay limit and verified wallet balance independently actionable", async () => {
            request.mockResolvedValueOnce(response("4160000"));
            const manage = jest.fn();
            const draw = (remaining: bigint, paid = false) =>
                render(visitor, {
                    immersive: true,
                    walletActivity: walletActivity(
                        {
                            open: false,
                            embedded: true,
                            grant: {
                                address: visitor.user.id,
                                cap: 7000000n,
                                expires: 1900000000,
                                remaining,
                            },
                            purchase: paid
                                ? { automatic: true, fee: 1000n }
                                : undefined,
                        },
                        manage
                    ),
                });
            draw(6979978n);
            await settle();
            const profile = trigger();
            const menu = profile.parentElement;
            const limit = menu.querySelector<HTMLButtonElement>("[data-limit]");
            expect(profile.contains(limit)).toBe(false);
            expect(limit.textContent).toBe("6.98$ left");
            expect(limit.querySelector("svg")).not.toBeNull();
            expect(profile.querySelector(".balance-amount svg")).not.toBeNull();
            expect(profile.querySelector(".balance-amount").textContent).toBe(
                "$4.16"
            );
            expect(document.querySelector('[role="status"]')).toBeNull();
            act(() => limit.click());
            expect(manage).toHaveBeenCalledTimes(1);
            expect(profile.getAttribute("aria-expanded")).toBe("false");
            draw(6958978n, true);
            expect(limit.textContent).toBe("6.96$ left");
            expect(profile.querySelector(".payment-fee").textContent).toBe(
                "−0.1¢ fee"
            );
            expect(
                document.querySelector("[data-receipt]").textContent
            ).toContain("−2¢");
            expect(request).toHaveBeenCalledTimes(1);
            open();
            expect(profile.getAttribute("aria-expanded")).toBe("true");
            expect(manage).toHaveBeenCalledTimes(1);
            render(visitor, { immersive: true });
            expect(menu.querySelector("[data-limit]")).toBeNull();
        });
        it("pairs the fee and receipt with the account and never changes the balance locally", async () => {
            request.mockResolvedValueOnce(response("4923621"));
            const manage = jest.fn();
            const draw = (embedded: boolean, fee?: bigint) =>
                render(visitor, {
                    immersive: true,
                    walletActivity: walletActivity(
                        {
                            open: false,
                            embedded,
                            purchase: { fee },
                        },
                        manage
                    ),
                });
            draw(true, 1000n);
            await settle();
            const row = trigger().closest(".account-actions");
            const receipt = row.querySelector<HTMLElement>(
                '[role="status"] button'
            );
            expect(row.querySelector(".payment-fee").textContent).toBe(
                "−0.1¢ fee"
            );
            expect(row.querySelector(".balance-amount").textContent).toBe(
                "$4.92"
            );
            expect(receipt.textContent).toContain("−2¢");
            expect(receipt.getAttribute("aria-label")).toContain(
                "Lemonade paid · 2¢"
            );
            expect(receipt.querySelector("img").getAttribute("src")).toBe(
                "/game-media/lemonade.webp"
            );
            expect(trigger().contains(receipt)).toBe(false);
            act(() => receipt.click());
            expect(manage).toHaveBeenCalledTimes(1);
            draw(true);
            expect(row.querySelector(".payment-fee")).toBeNull();
            draw(false, 1000n);
            expect(row.querySelector(".payment-fee")).toBeNull();
            expect(row.hasAttribute("data-paid")).toBe(false);
            render(visitor, { immersive: true });
            expect(row.querySelector('[role="status"]')).toBeNull();
        });

        it("labels paused spending separately and restores the balance after setup", async () => {
            request.mockResolvedValueOnce({
                ok: true,
                json: async () => ({
                    account: visitor.user.id,
                    setupRequired: true,
                    spendableUnits: "0",
                }),
            });
            render(visitor);
            await settle();
            expect(trigger().textContent).toContain("$0.00 available");
            open();
            await settle();
            expect(value()).toBe("$0.00 available in game");
            expect(
                document.querySelector(".account-wallet").textContent
            ).toContain("Payments are paused");
            expect(
                document.querySelector(".account-wallet [data-account-item]")
            ).toBeNull();
            request.mockResolvedValueOnce(response("450000"));
            refresh();
            await settle();
            expect(value()).toBe("$0.45");
            expect(document.querySelector(".refresh-wallet")).toBeNull();
            expect(trigger().textContent).toContain("$0.45");
            expect(
                document.querySelector(".account-wallet [data-account-item]")
            ).not.toBeNull();
        });
        it("keeps the published test link on Oncyber auth and never invents a zero balance", async () => {
            history.replaceState(null, "", "/?privyTest=1");
            request
                .mockResolvedValueOnce(response("0", "wrong-account"))
                .mockResolvedValueOnce(response(0))
                .mockResolvedValueOnce(response("0.00"))
                .mockResolvedValueOnce({ ok: false })
                .mockResolvedValueOnce(response("240000"));
            render(visitor);
            open();
            await settle();
            expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({
                action: "balance",
                account: visitor.user.id,
            });
            for (let i = 0; i < 4; i++) {
                expect(value()).toBe("Balance unavailable");
                expect(trigger().textContent).not.toContain("$0");
                refresh();
                await settle();
            }
            expect(value()).toBe("$0.24");
            expect(document.querySelector(".refresh-wallet")).toBeNull();
        });
        it("cancels a pending read when accounts change and ignores its result", async () => {
            let resolve;
            request.mockReturnValueOnce(new Promise((r) => (resolve = r)));
            render(visitor);
            open();
            await settle();
            expect(value()).toBe("Checking balance…");
            const { signal } = request.mock.calls[0][1];
            request.mockResolvedValueOnce(response("20000", "other"));
            render({ ...visitor, user: { id: "other" } });
            expect(signal.aborted).toBe(true);
            expect(request).toHaveBeenCalledTimes(2);
            open();
            await settle();
            await act(async () => resolve(response("100000000")));
            expect(value()).toBe("$0.02");
            expect(trigger().textContent).toContain("$0.02");
            render({ ...visitor, isAnonymous: true });
            expect(document.querySelector(".balance-amount")).toBeNull();
        });
    });
    it("shades the area behind the immersive account without a pill or lettering shadow", async () => {
        render(visitor, { immersive: true });
        await settle();
        const button = trigger();
        expect(button.hasAttribute("data-wallet")).toBe(true);
        expect(getComputedStyle(button).paddingTop).toBe("0px");
        expect(getComputedStyle(button).borderTopWidth).toMatch(/^(0px)?$/);
        const css = Array.from(document.styleSheets)
            .flatMap((sheet) =>
                Array.from(sheet.cssRules, (rule) => rule.cssText)
            )
            .join("");
        const wash = css.match(/\[data-wallet\]::before\s*\{([^}]+)\}/)?.[1];
        expect(wash?.replace(/\s/g, "")).toContain(
            lobbyTokens.chat.scrimMask.replace(/\s/g, "")
        );
        expect(wash).toContain("pointer-events: none");
        expect(css).not.toMatch(
            /\[data-wallet\][^{]*\{[^}]*text-shadow:\s*(?!none)[0-9]/
        );
        expect(css).not.toMatch(/\[data-wallet\]\s*\{[^}]*background/);
    });

    it("shows the same ticket, public test dollars and an inline pencil, then manages without a second dialog", async () => {
        const manage = jest.fn();
        const clear = registerCounter(visitor.user.id, manage);
        try {
            render(visitor);
            await settle();
            const label = trigger().querySelector(".account-name").textContent;
            expect(label).toMatch(/^NoName #\d{4}$/);
            expect(trigger().textContent).toContain("Test $0.00 · 0x1234…7890");
            open();
            await settle();
            expect(document.body.textContent).not.toContain(
                "regulatory_tomato"
            );
            expect(
                document.querySelector("dialog .who strong").textContent
            ).toBe(label);
            let card = document.querySelector(".account-wallet");
            expect(card.nextElementSibling.tagName).toBe("NAV");
            expect(card.textContent).toContain("Tempo testnet");
            expect(card.querySelector(".wallet-copy")).not.toBeNull();
            expect(card.querySelector(".refresh-wallet")).not.toBeNull();
            expect(card.textContent).toContain("$0.00");
            const edit = () =>
                document.querySelector<HTMLButtonElement>(
                    'dialog .intro [aria-label="Edit profile"]'
                );
            act(() => edit().click());
            expect(document.querySelector(".inline-profile")).toBeTruthy();
            expect(document.querySelector(".account-wallet")).toBeNull();
            expect(edit()).toBeNull();
            expect(document.querySelectorAll("dialog")).toHaveLength(1);
            expect(showModal).not.toHaveBeenCalled();
            key(document.querySelector(".inline-profile"), "Escape");
            expect(document.querySelector(".inline-profile")).toBeNull();
            expect(document.activeElement).toBe(edit());
            card = document.querySelector(".account-wallet");
            expect(card).toBeTruthy();
            mockRead.mockResolvedValue({ ...payer, cents: 1234 });
            await act(async () => balanceChanged());
            expect(trigger().textContent).toContain("$12.34");
            expect(card.textContent).toContain("$12.34");
            act(() =>
                Simulate.click(card.querySelector("[data-account-item]"))
            );
            expect(manage).toHaveBeenCalledTimes(1);
            expect(document.querySelector("dialog")).toBeNull();
        } finally {
            clear();
        }
    });
    it("keeps the ticket on return and gives another unnamed visitor their own label", async () => {
        const first = { ...visitor, userData: { username: "" } };
        const label = () =>
            trigger().querySelector(".account-name").textContent;
        render(first);
        await settle();
        const ticket = label();
        render({ ...first, user: { id: "second" } });
        await settle();
        expect(label()).toMatch(/^NoName #\d{4}$/);
        expect(label()).not.toBe(ticket);
        render(visitor);
        await settle();
        expect(label()).toBe(ticket);
        render({ ...first, userData: { username: "custom_name" } });
        await settle();
        expect(label()).toBe("@custom_name");
    });
    it("does not treat a Google id or a failed balance check as zero dollars", async () => {
        mockRead.mockResolvedValue(null);
        render({
            ...visitor,
            user: { id: "google-id" },
            userData: { type: "web2", username: "a_real_name" },
        });
        await settle();
        open();
        await settle();
        expect(mockRead).toHaveBeenCalledWith("google-id", expect.any(Object));
        expect(trigger().textContent).toContain("@a_real_name");
        expect(document.body.textContent).toContain("Set up wallet");
        expect(document.body.textContent).not.toContain("google-id");
        mockRead.mockResolvedValue({ ...payer, cents: null });
        await act(async () => balanceChanged());
        expect(document.body.textContent).toContain("Balance unavailable");
        expect(document.body.textContent).not.toContain("$0.00");
    });
    it("ignores a late response for another account and never reads for guests", async () => {
        let resolve;
        mockRead.mockImplementationOnce(
            () =>
                new Promise((r) => {
                    resolve = r;
                })
        );
        render({ ...visitor, isAnonymous: true });
        await settle();
        expect(mockRead).not.toHaveBeenCalled();
        render(visitor);
        await settle();
        mockRead.mockResolvedValue(null);
        render({
            ...visitor,
            user: { id: "other" },
            userData: { type: "web2", username: "other" },
        });
        await settle();
        await act(async () => resolve({ ...payer, cents: 8000 }));
        expect(trigger().textContent).not.toContain("$80.00");
        expect(trigger().textContent).not.toContain("0x1234");
    });
});

it("opens the profile form directly over the wardrobe and returns there on done", () => {
    const close = jest.fn();
    render(
        { ...account, isSignedIn: true },
        { consolePortrait: "/head.webp", profileEditor: close }
    );
    expect(document.querySelector("dialog[open] .inline-profile")).toBeTruthy();
    expect(document.querySelector("dialog[open] h2").textContent).toBe(
        "Edit profile"
    );
    expect(document.querySelector("dialog .intro")).toBeNull();
    expect(items()).toHaveLength(0);
    expect(document.querySelector('dialog [aria-label="Back"]')).toBeNull();
    act(() => mockModalProps.at(-1).onDone());
    expect(close).toHaveBeenCalledTimes(1);
    expect(showModal).not.toHaveBeenCalled();
});

it("offers guest sign-in beside the wardrobe without navigating away", () => {
    const close = jest.fn();
    render(
        { authenticated: false, isAnonymous: true },
        { consolePortrait: "/head.webp", profileEditor: close }
    );
    const sheet = mockModalProps.at(-1);
    expect(sheet).toMatchObject({ open: true, sidebar: true });
    act(() => sheet.toggle(false));
    expect(close).toHaveBeenCalledTimes(1);
});

it("continues to the profile after sign-in from the wardrobe", () => {
    const close = jest.fn();
    const props = { consolePortrait: "/head.webp", profileEditor: close };
    render({ authenticated: false }, props);
    act(() => mockModalProps.at(-1).toggle());
    expect(close).not.toHaveBeenCalled();
    render({ ...account, isSignedIn: true }, props);
    expect(document.querySelector("dialog[open] .inline-profile")).toBeTruthy();
});
