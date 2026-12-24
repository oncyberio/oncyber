/** @jest-environment node */
import {
    listenForCheckout,
    openCheckout,
    previewOrigin,
} from "./checkoutChannel";
import origins from "./origins.json";

const branch = "https://oncyber-git-dev-oncyber.vercel.app";
const signer = origins.preview;
const previous = new Map<string, PropertyDescriptor>();
function set(key: string, value: unknown) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true });
}
let site: any;
let popup: any;
let port: any;
const id = "f913dec9-5dcd-45d1-8ae2-cdfff3fb0b40";
beforeEach(() => {
    jest.useFakeTimers();
    popup = {
        close: jest.fn(),
        postMessage: jest.fn(),
        focus: jest.fn(),
        closed: false,
    };
    site = Object.assign(new EventTarget(), {
        open: jest.fn(() => popup),
        top: undefined,
        opener: popup,
    });
    site.top = site;
    set("window", site);
    set("location", { origin: branch, hash: "#" + id });
    set("crypto", { randomUUID: () => id });
    set("history", { replaceState: jest.fn() });
    port = { postMessage: jest.fn(), close: jest.fn() };
    set(
        "MessageChannel",
        class {
            port1 = port;
            port2 = {};
        }
    );
});
afterEach(() => {
    jest.useRealTimers();
    for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
    }
    previous.clear();
});
function message(
    origin: string,
    data: string,
    ports: unknown[],
    source = popup
) {
    site.dispatchEvent(
        Object.assign(new Event("message"), { origin, data, ports, source })
    );
}

test("only known deployment families can open a pinned signer", () => {
    expect(previewOrigin(branch)).toBe(true);
    expect(previewOrigin("https://oncyber-abc123abc-oncyber.vercel.app")).toBe(
        true
    );
    for (const origin of [
        "null",
        branch + ".example",
        branch.replace("https", "http"),
        branch + ":8080",
        signer + ".bad",
        "https://oncyber-git-dev-other.vercel.app",
    ]) {
        expect(previewOrigin(origin)).toBe(false);
        expect(openCheckout(origin, jest.fn())).toBeNull();
    }
    expect(site.open).not.toHaveBeenCalled();
    site.open.mockReturnValueOnce(null);
    expect(openCheckout(signer, jest.fn())).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
});

test("result requires the selected popup, origin and one-use channel", () => {
    const result = jest.fn();
    const session = openCheckout(signer, result);
    expect(site.open).toHaveBeenCalledWith(
        signer + "/games/luna-luna-1987/checkout#" + id,
        "_blank",
        expect.any(String)
    );
    jest.advanceTimersByTime(410);
    const ready = "oncyber:lemonade:ready:" + id;
    expect(popup.postMessage).toHaveBeenCalledWith(
        "oncyber:lemonade:open:" + id,
        signer
    );
    message(signer, ready, [port], {});
    message(branch, ready, [port]);
    message(signer, ready + "x", [port]);
    message(signer, ready, [port, port]);
    expect(port.onmessage).toBeUndefined();
    message(signer, ready, [port]);
    port.onmessage({ data: true });
    port.onmessage({ data: false });
    session.close();
    expect(result.mock.calls).toEqual([[true]]);
    expect(jest.getTimerCount()).toBe(0);
    expect(port.close).toHaveBeenCalledTimes(1);
});

test("a timeout or malformed reply cannot report a purchase", () => {
    const result = jest.fn();
    openCheckout(signer, result);
    message(signer, "oncyber:lemonade:ready:" + id, [port]);
    port.onmessage({ data: { paid: true } });
    openCheckout(signer, result);
    jest.advanceTimersByTime(301000);
    expect(result.mock.calls).toEqual([[false], [false]]);
    expect(jest.getTimerCount()).toBe(0);
});

test("the trusted page disconnects its opener and replies with a single boolean", () => {
    Object.assign(location, { origin: signer });
    const start = jest.fn();
    const cleanup = listenForCheckout(signer, start, jest.fn());
    const hello = "oncyber:lemonade:open:" + id;
    message(branch, hello, [], {});
    message(branch + ".bad", hello, []);
    message(branch, hello + "x", []);
    message(branch, hello, [port]);
    expect(start).not.toHaveBeenCalled();
    message(branch, hello, []);
    message(branch, hello, []);
    expect(site.opener).toBeNull();
    expect(start).toHaveBeenCalledTimes(1);
    const [offer] = start.mock.calls[0];
    expect(offer).toMatchObject({
        action: "buy",
        product: "lemonade",
        request: id,
    });
    expect(popup.postMessage).toHaveBeenCalledWith(
        "oncyber:lemonade:ready:" + id,
        branch,
        [{}]
    );
    offer.finish({ ok: true, wallet: "must stay local" });
    offer.finish({ ok: false });
    cleanup();
    expect(port.postMessage.mock.calls).toEqual([[true]]);
});
