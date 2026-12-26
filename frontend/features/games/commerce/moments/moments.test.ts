/** @jest-environment jsdom */
import { mountMomentPreview, readMoment, previewSite } from "./bridge";
import { exampleVisitor, routeMoment } from "./routing";
const valid = {
    type: "oncyber:game:moment",
    kind: "gallery",
    score: 731,
    cans: 13,
};

test("only the commerce alias and loopback can simulate a mint", () => {
    const site = "https://oncyber-git-dev-commerce-oncyber.vercel.app";
    expect(previewSite(site)).toBe(true);
    expect(previewSite("http://127.0.0.1:58939")).toBe(true);
    for (const origin of [
        site.replace("-commerce", ""),
        site + ".example.org",
        "http://localhost.example.org",
        "https://oncyber.io",
        "null",
    ]) {
        expect(previewSite(origin)).toBe(false);
    }
});

test("only the awarded data crosses from the frame", () => {
    expect(readMoment(valid)).toEqual({ score: 731, cans: 13 });
    for (const bad of [
        { wallet: "replace" },
        { url: "image" },
        { calldata: "0x" },
        { kind: "other" },
        { score: -1 },
        { score: Infinity },
        { score: 0.2 },
        { cans: 10000 },
        { cans: "4" },
    ])
        expect(readMoment({ ...valid, ...bad })).toBeNull();
});

test("the same example Privy mint has two ownership outcomes on Sepolia", () => {
    const google = routeMoment(exampleVisitor(false));
    const linked = routeMoment(exampleVisitor(true));
    expect(google.chainId).toBe(11155111);
    expect(google.recipient).toBe(google.mintTo);
    expect(google.forward).toBe(false);
    expect(linked.mintTo).toBe(google.mintTo);
    expect(linked.recipient).not.toBe(linked.mintTo);
    expect(linked.forward).toBe(true);
    const self = exampleVisitor(true);
    self.verifiedEthereumParents![0].address = google.mintTo;
    expect(routeMoment(self).forward).toBe(false);
});

test("missing, mixed and ambiguous identities fail closed", () => {
    const v = exampleVisitor(true);
    const parent = v.verifiedEthereumParents![0];
    for (const bad of [
        { account: "other" },
        { privySubject: "other" },
        { verifiedEthereumParents: null },
        { embedded: [] },
        { embedded: [...v.embedded, ...v.embedded] },
        { verifiedEthereumParents: [parent, parent] },
        {
            verifiedEthereumParents: [
                { ...parent, address: "0x" + "0".repeat(40) },
            ],
        },
        { verifiedEthereumParents: [{ ...parent, address: "bad" }] },
    ])
        expect(() => routeMoment({ ...v, ...bad })).toThrow();
});

class Frame {
    width = 1000;
    height = 800;
    close = jest.fn();
}
function setup(cover?: string, more: object = {}) {
    const frame = document.createElement("iframe");
    document.body.append(frame);
    frame.focus();
    const activation = { isActive: true };
    Object.defineProperty(navigator, "userActivation", {
        configurable: true,
        value: activation,
    });
    Object.defineProperty(window, "ImageBitmap", {
        configurable: true,
        value: Frame,
    });
    const proto = Object.getPrototypeOf(document.createElement("dialog"));
    proto.showModal = jest.fn();
    proto.close = jest.fn();
    const resume = jest.fn(),
        pause = jest.fn(() => resume);
    const stop = mountMomentPreview({
        frame,
        cover,
        busy: () => false,
        pause,
        ...more,
    });
    const send = (origin = "null", source = frame.contentWindow) => {
        const port = {
            postMessage: jest.fn(),
            close: jest.fn(),
            onmessage: null as any,
        };
        const event = new MessageEvent("message", {
            data: valid,
            origin,
            source,
        });
        Object.defineProperty(event, "ports", { value: [port] });
        window.dispatchEvent(event);
        return port;
    };
    return {
        activation,
        frame,
        send,
        pause,
        resume,
        stop() {
            stop();
            frame.remove();
            delete proto.showModal;
            delete proto.close;
        },
    };
}
afterEach(() => jest.restoreAllMocks());

test("wrong origin/window, idle and unfocused requests cannot open UI", () => {
    const h = setup();
    expect(h.send("https://wrong.invalid").postMessage).not.toHaveBeenCalled();
    expect(h.send("null", window).postMessage).not.toHaveBeenCalled();
    h.activation.isActive = false;
    expect(h.send().postMessage).toHaveBeenCalledWith("unavailable");
    h.activation.isActive = true;
    h.frame.blur();
    expect(h.send().postMessage).toHaveBeenCalledWith("unavailable");
    h.stop();
});

test("reject other image sizes and release the transferred bitmap", () => {
    const h = setup();
    const port = h.send();
    const data = new Frame();
    data.width = 4000;
    port.onmessage({ data });
    expect(data.close).toHaveBeenCalledTimes(1);
    expect(h.pause).not.toHaveBeenCalled();
    expect(port.postMessage).toHaveBeenCalledWith("failed");
    h.stop();
});

test("a finished print goes through the existing one-shot review", () => {
    const h = setup();
    try {
        const data = new Frame();
        data.width = data.height = 1064;
        h.send().onmessage({ data });
        expect(data.close).toHaveBeenCalledTimes(1);
        expect(h.pause).toHaveBeenCalledTimes(1);
        expect(document.querySelector("dialog")?.textContent).toContain(
            "731 pts"
        );
    } finally {
        h.stop();
    }
});

test("preview draws the reported score, simulates both outcomes and releases the game", () => {
    const h = setup();
    const port = h.send();
    expect(port.postMessage).toHaveBeenCalledWith("capture");
    expect(h.send().postMessage).toHaveBeenCalledWith("unavailable");
    const data = new Frame();
    port.onmessage({ data });
    expect(data.close).toHaveBeenCalledTimes(1);
    const dialog = document.querySelector("dialog")!;
    expect(dialog.querySelector("canvas, img")).toBeNull();
    expect(dialog.textContent).toContain("731 pts");
    expect(dialog.textContent).not.toContain("Save PNG");
    expect(dialog.textContent).toContain("Keep in Privy");
    const linked = dialog.querySelector<HTMLInputElement>(
        'input[value="linked"]'
    )!;
    expect(dialog.querySelector("input:checked + span")?.textContent).toBe(
        "Google"
    );
    linked.click();
    expect(dialog.textContent).toContain("Then send to parent");
    const action = dialog.querySelector<HTMLButtonElement>(".primary")!;
    action.click();
    expect(dialog.textContent).toContain("parent wallet would own");
    expect(port.postMessage.mock.calls).toEqual([["capture"]]);
    action.click();
    expect(port.postMessage.mock.calls).toEqual([["capture"], ["closed"]]);
    expect(document.querySelector("dialog")).toBeNull();
    expect(h.resume).toHaveBeenCalledTimes(1);
    h.stop();
});

describe("a photo for sale", () => {
    const location = Object.getOwnPropertyDescriptor(window, "location")!;
    const ready = "oncyber:game:moments-ready";
    let post: jest.SpyInstance;
    beforeEach(() => {
        // Jest 27 lacks per-file jsdom URL options.
        Object.defineProperty(window, "location", {
            configurable: true,
            value: new URL(
                "https://oncyber-git-dev-commerce-oncyber.vercel.app/games/x"
            ),
        });
    });
    afterEach(() => Object.defineProperty(window, "location", location));
    const sell = (present: jest.Mock, more: object = {}) => {
        const h = setup("cover.webp", { present, cents: 200, ...more });
        post = jest
            .spyOn(h.frame.contentWindow!, "postMessage")
            .mockImplementation(() => {});
        return h;
    };

    test("comes with its price, which only the page can say", () => {
        const frame = document.createElement("iframe");
        document.body.append(frame);
        post = jest
            .spyOn(frame.contentWindow!, "postMessage")
            .mockImplementation(() => {});
        const host = {
            frame,
            present: jest.fn(),
            busy: () => false,
            pause: () => () => {},
        };
        const detach = mountMomentPreview({ ...host, cents: 200 });
        const trial = mountMomentPreview(host);
        expect(post.mock.calls).toEqual([
            [
                {
                    type: ready,
                    mode: "ethereum",
                    cents: 200,
                    printedCard: true,
                },
                "*",
            ],
            [{ type: ready, mode: "sepolia", printedCard: true }, "*"],
        ]);
        detach();
        expect(post).toHaveBeenCalledTimes(2);
        trial();
        expect(post).toHaveBeenLastCalledWith(
            { type: ready, mode: "off" },
            "*"
        );
        // And nowhere but on the address that sells.
        Object.defineProperty(window, "location", {
            configurable: true,
            value: new URL("https://example.org/"),
        });
        post.mockClear();
        mountMomentPreview({ ...host, cents: 200 })();
        expect(post).not.toHaveBeenCalled();
        frame.remove();
    });

    test("retiring the preview leaves the new photo price and only one receiver", () => {
        const h = setup();
        const messages = jest
            .spyOn(h.frame.contentWindow!, "postMessage")
            .mockImplementation(() => {});
        const present = jest.fn();
        const close = mountMomentPreview({
            frame: h.frame,
            cents: 200,
            present,
            busy: () => false,
            pause: () => () => {},
        });
        const offer = h.send();
        expect(offer.postMessage).toHaveBeenCalledTimes(1);
        offer.onmessage({ data: new Frame() });
        expect(present).toHaveBeenCalledTimes(1);
        h.stop();
        expect(messages).toHaveBeenLastCalledWith(
            { type: ready, mode: "ethereum", cents: 200, printedCard: true },
            "*"
        );
        close();
        close();
        expect(messages).toHaveBeenCalledTimes(2);
        expect(messages).toHaveBeenLastCalledWith(
            { type: ready, mode: "off" },
            "*"
        );
    });

    test("tells the game when it was bought, and only then", () => {
        const present = jest.fn();
        const h = sell(present);
        for (const [result, told] of [
            ["collected", "collected"],
            [undefined, "closed"],
            // A button hands over its own event.
            [new MouseEvent("click"), "closed"],
        ]) {
            const away = jest.fn();
            present.mockReturnValueOnce(away);
            const port = h.send();
            port.onmessage({ data: new Frame() });
            const [, round, close, cover] =
                present.mock.calls[present.mock.calls.length - 1];
            expect(round).toEqual({ score: 731, cans: 13 });
            expect(cover).toBe("cover.webp");
            expect(port.postMessage.mock.calls).toEqual([["capture"]]);
            close(result);
            expect(port.postMessage).toHaveBeenLastCalledWith(told);
            expect(port.close).toHaveBeenCalledTimes(1);
            expect(away).toHaveBeenCalledTimes(1);
            // It is over, whatever else is pressed.
            close("collected");
            expect(port.postMessage).toHaveBeenCalledTimes(2);
            h.frame.focus();
            jest.spyOn(performance, "now").mockReturnValue(
                performance.now() + 2000
            );
        }
        h.stop();
    });

    test("whose sheet can't open lets the game go on", () => {
        const present = jest.fn(() => {
            throw Error("busy");
        });
        const h = sell(present as any);
        const port = h.send();
        const data = new Frame();
        port.onmessage({ data });
        expect(port.postMessage).toHaveBeenLastCalledWith("failed");
        expect(data.close).toHaveBeenCalledTimes(1);
        expect(h.pause).toHaveBeenCalledTimes(1);
        expect(h.resume).toHaveBeenCalledTimes(1);
        h.stop();
    });
});

test("navigation cancels the preview and releases pause", () => {
    const h = setup();
    const port = h.send();
    port.onmessage({ data: new Frame() });
    h.frame.dispatchEvent(new Event("load"));
    expect(h.resume).toHaveBeenCalledTimes(1);
    expect(document.querySelector("dialog")).toBeNull();
    h.stop();
});

test("Collect uses the host cover and the same sidebar controls as checkout", () => {
    const path = "/game-builds/luna-luna-1987/gate.webp";
    const h = setup(path);
    try {
        h.send().onmessage({ data: new Frame() });
        const dialog = document.querySelector("dialog")!;
        expect(dialog.querySelector("header h2")?.textContent).toBe(
            "Collect your Moment"
        );
        expect(
            dialog.querySelector(".body img.cover")?.getAttribute("src")
        ).toBe(path);
        expect(dialog.querySelector("canvas")).toBeNull();
        expect(dialog.querySelectorAll("input[type=radio]")).toHaveLength(2);
        expect(dialog.querySelector("footer")?.textContent).toContain(
            "Sepolia simulation"
        );
        dialog.querySelector<HTMLButtonElement>("footer .primary")!.click();
        expect(dialog.querySelector('[role="status"]')?.textContent).toContain(
            "Privy wallet would own"
        );
        dialog.querySelector<HTMLButtonElement>("header button")!.click();
        expect(h.resume).toHaveBeenCalledTimes(1);
    } finally {
        h.stop();
    }
});

test("an external cover cannot turn the Moment dialog into an outgoing request", () => {
    const h = setup("https://example.invalid/cover.webp");
    try {
        h.send().onmessage({ data: new Frame() });
        expect(document.querySelector("dialog img")).toBeNull();
    } finally {
        h.stop();
    }
});
