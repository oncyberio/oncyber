/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { BranchCheckout } from "./BranchCheckout";
import { openCheckout } from "./checkoutChannel";
import { holdGamePause } from "../../contract/gamePause";
import origins from "./origins.json";

jest.mock("./checkoutChannel", () => ({ openCheckout: jest.fn() }));

const launch = openCheckout as jest.MockedFunction<typeof openCheckout>;
const popup = { close: jest.fn(), focus: jest.fn() };
const busy = jest.fn();
const container = document.createElement("div");
const game = document.createElement("iframe");
const frame = { current: game };
const prior = Object.getOwnPropertyDescriptor(navigator, "userActivation");
const previousAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    launch.mockReturnValue(popup);
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    Object.defineProperty(navigator, "userActivation", {
        configurable: true,
        value: { isActive: true },
    });
    document.body.append(game, container);
    game.focus();
    root = createRoot(container);
    act(() =>
        root.render(
            <BranchCheckout
                frame={frame}
                host={origins.preview}
                onBusyChange={busy}
            />
        )
    );
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
    game.remove();
    if (prior) Object.defineProperty(navigator, "userActivation", prior);
    else Reflect.deleteProperty(navigator, "userActivation");
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = previousAct;
    jest.useRealTimers();
});

const request = "01234567-1234-4567-8abc-012345678901";
function buy(override: object = {}) {
    return send({
        type: "oncyber:game:purchase",
        request,
        product: "lemonade",
        cents: 2,
        ...override,
    });
}

function send(data: object) {
    const port = {
        postMessage: jest.fn(),
        close: jest.fn(),
        onmessage: null as MessagePort["onmessage"],
    };
    act(() => {
        window.dispatchEvent(
            new MessageEvent("message", {
                data,
                origin: "null",
                source: game.contentWindow,
                ports: [port as unknown as MessagePort],
            })
        );
    });
    return port;
}

function click(label: string) {
    const node = Array.from(document.querySelectorAll("button")).find(
        (button) =>
            (button.getAttribute("aria-label") || button.textContent) === label
    );
    act(() => node.click());
}

test("launches immediately, keeps the order alive, and returns just one verified result", () => {
    const port = buy();
    expect(launch).toHaveBeenCalledWith(origins.preview, expect.any(Function));
    expect(game.hasAttribute("inert")).toBe(true);
    expect(busy).toHaveBeenCalledWith(true);
    act(() => jest.advanceTimersByTime(60000));
    expect(port.postMessage).toHaveBeenCalledTimes(2);
    expect(port.postMessage).toHaveBeenLastCalledWith(
        expect.objectContaining({ pending: true })
    );
    click("Return to checkout");
    expect(launch).toHaveBeenCalledTimes(1);
    expect(popup.focus).toHaveBeenCalledTimes(1);
    const finish = launch.mock.calls[0][1];
    act(() => {
        finish(true);
        finish(false);
    });
    expect(port.postMessage).toHaveBeenLastCalledWith({
        type: "oncyber:game:purchase-result",
        request,
        bought: true,
        order: request,
    });
    expect(port.close).toHaveBeenCalledTimes(1);
    expect(busy).toHaveBeenLastCalledWith(false);
    expect(game.hasAttribute("inert")).toBe(false);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
});

test("a blocked popup waits for an explicit click and can never grant a drink on failure", () => {
    launch.mockReturnValueOnce(null);
    const port = buy();
    expect(document.activeElement?.textContent).toBe("Continue");
    click("Continue");
    expect(launch).toHaveBeenCalledTimes(2);
    act(() => launch.mock.calls[1][1](false));
    expect(port.postMessage).toHaveBeenLastCalledWith(
        expect.objectContaining({ bought: false })
    );
    expect(document.activeElement).toBe(game);
});

test.each(["cancel", "sdk", "reload", "pagehide", "unmount"])(
    "%s aborts the popup and ignores late receipts",
    (reason) => {
        const port = buy();
        if (reason === "cancel") click("Cancel checkout");
        else
            act(() => {
                if (reason === "sdk")
                    port.onmessage.call(
                        port,
                        new MessageEvent("message", {
                            data: { request, cancel: true },
                        })
                    );
                if (reason === "reload") game.dispatchEvent(new Event("load"));
                if (reason === "pagehide")
                    window.dispatchEvent(new Event("pagehide"));
                if (reason === "unmount") root.render(null);
            });
        expect(popup.close).toHaveBeenCalledTimes(1);
        act(() => {
            launch.mock.calls[0][1](true);
            jest.advanceTimersByTime(180000);
        });
        expect(port.postMessage).toHaveBeenCalledTimes(2);
        expect(port.postMessage).toHaveBeenLastCalledWith(
            expect.objectContaining({ bought: false, reason: "cancelled" })
        );
        expect(game.hasAttribute("inert")).toBe(false);
    }
);

test("times out a blocked window without making a second attempt", () => {
    launch.mockReturnValue(null);
    const port = buy();
    act(() => jest.advanceTimersByTime(120000));
    expect(port.close).toHaveBeenCalledTimes(1);
    expect(launch).toHaveBeenCalledTimes(1);
    expect(game.hasAttribute("inert")).toBe(false);
});

test("never launches for inactive games, changed terms, or other actions", () => {
    const resume = holdGamePause();
    try {
        buy();
    } finally {
        resume();
    }
    buy({ cents: 3 });
    const action = send({
        type: "oncyber:game:social-request",
        request,
        action: "consume",
        product: "lemonade",
    });
    expect(action.postMessage).toHaveBeenLastCalledWith(
        expect.objectContaining({ ok: false, reason: "unavailable" })
    );
    buy({ product: "ticket" });
    expect(launch).not.toHaveBeenCalled();
    expect(busy).not.toHaveBeenCalled();
});
