/** @jest-environment jsdom */
import { randomUUID } from "crypto";
import { holdGamePause } from "../../contract/gamePause";
import { connectFrame, parseOffer, type Offer } from "./bridge";
import { parkProducts } from "./catalog";

const request = randomUUID();
const purchase = {
    type: "oncyber:game:purchase",
    request,
    product: "lemonade",
    cents: 2,
};
const social = { type: "oncyber:game:social-request", request };
const gift = {
    ...social,
    action: "gift",
    product: "lemonade",
    playerId: "visit-2",
};

test.each([
    { ...purchase, cents: 1 },
    { ...purchase, recipient: "someone" },
    { ...purchase, limit: 100 },
    { ...purchase, image: "art/drink.png" },
    { ...purchase, product: "souvenir", cents: 5 },
    { ...purchase, product: "fireworks", cents: 5 },
    { ...gift, request: "malformed" },
    { ...gift, product: "constructor" },
    { ...gift, product: "souvenir" },
    { ...gift, playerId: "0x" + "a".repeat(40) },
    { ...gift, proof: "fake" },
    { ...gift, image: "//example.org/gift.png" },
    { ...gift, cents: 2 },
    { ...social, action: "inventory", account: "someone" },
    { ...social, action: "consume", product: "ticket" },
    { ...social, action: "collect", product: "lemonade" },
    { ...social, action: "contribute", product: "lemonade" },
    { ...social, action: "send", playerId: "visit-2", cents: 2 },
])("rejects undeclared or privileged fields in %j", (packet) => {
    expect(parseOffer(packet, parkProducts)).toBeNull();
});

test("only a focused and activated game can request a gift, and only the host can confirm it", () => {
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const prior = Object.getOwnPropertyDescriptor(navigator, "userActivation");
    const activation = { isActive: false };
    Object.defineProperty(navigator, "userActivation", {
        configurable: true,
        value: activation,
    });
    const open = jest.fn<void, [Offer]>(),
        cancel = jest.fn(),
        reset = jest.fn();
    const advertise = jest.spyOn(frame.contentWindow, "postMessage");
    const disconnect = connectFrame(frame, parkProducts, open, cancel, reset);
    const attempt = (origin = "null", source = frame.contentWindow) => {
        const port = {
            postMessage: jest.fn(),
            close: jest.fn(),
            onmessage: null as MessagePort["onmessage"],
        };
        window.dispatchEvent(
            new MessageEvent("message", {
                data: gift,
                origin,
                source,
                ports: [port as unknown as MessagePort],
            })
        );
        return port;
    };
    try {
        expect(advertise).toHaveBeenCalledWith(
            {
                type: "oncyber:game:commerce-ready",
                prices: { lemonade: 2, ticket: 25, souvenir: 5, fireworks: 5 },
            },
            "*"
        );
        const unavailable = expect.objectContaining({
            ok: false,
            reason: "unavailable",
        });
        expect(
            attempt("https://example.org").postMessage
        ).not.toHaveBeenCalled();
        expect(attempt("null", window).postMessage).not.toHaveBeenCalled();
        activation.isActive = true;
        expect(attempt().postMessage).toHaveBeenCalledWith(unavailable);
        frame.focus();
        activation.isActive = false;
        expect(attempt().postMessage).toHaveBeenCalledWith(unavailable);
        activation.isActive = true;
        const resume = holdGamePause();
        try {
            expect(attempt().postMessage).toHaveBeenCalledWith(unavailable);
        } finally {
            resume();
        }
        expect(open).not.toHaveBeenCalled();

        const port = attempt();
        const type = "oncyber:game:social-result";
        expect(port.postMessage).toHaveBeenCalledWith({
            type,
            request,
            pending: true,
        });
        expect(open).toHaveBeenCalledTimes(1);
        const offer = open.mock.calls[0][0];
        expect(offer).toMatchObject({
            action: "gift",
            product: "lemonade",
            playerId: "visit-2",
        });
        const message = (data: unknown) =>
            port.onmessage.call(
                port as unknown as MessagePort,
                new MessageEvent("message", { data })
            );
        message({ request, ok: true });
        message({ request: randomUUID(), cancel: true });
        expect(cancel).not.toHaveBeenCalled();
        expect(port.postMessage).toHaveBeenCalledTimes(1);
        message({ request, cancel: true });
        expect(cancel).toHaveBeenCalledWith(request);
        offer.finish({ ok: false, reason: "cancelled" });
        offer.finish({ ok: true });
        expect(port.postMessage).toHaveBeenLastCalledWith({
            type,
            request,
            ok: false,
            reason: "cancelled",
        });
        expect(port.postMessage).toHaveBeenCalledTimes(2);
        expect(port.close).toHaveBeenCalledTimes(1);
        expect(attempt().postMessage).toHaveBeenCalledWith(unavailable);
        expect(open).toHaveBeenCalledTimes(1);
    } finally {
        disconnect();
        advertise.mockRestore();
        frame.remove();
        if (prior) Object.defineProperty(navigator, "userActivation", prior);
        else Reflect.deleteProperty(navigator, "userActivation");
    }
    expect(reset).toHaveBeenCalledTimes(1);
});

describe("a game's own purchase", () => {
    let frame: HTMLIFrameElement;
    let disconnect: () => void;
    const activation = { isActive: true };
    const prior = Object.getOwnPropertyDescriptor(navigator, "userActivation");
    const open = jest.fn<void, [Offer]>(),
        nearby = jest.fn();
    beforeEach(() => {
        frame = document.createElement("iframe");
        document.body.append(frame);
        frame.focus();
        Object.defineProperty(navigator, "userActivation", {
            configurable: true,
            value: activation,
        });
        disconnect = connectFrame(
            frame,
            parkProducts,
            open,
            jest.fn(),
            jest.fn(),
            nearby
        );
    });
    afterEach(() => {
        disconnect();
        frame.remove();
        jest.clearAllMocks();
        if (prior) Object.defineProperty(navigator, "userActivation", prior);
        else Reflect.deleteProperty(navigator, "userActivation");
    });
    function send(
        data: unknown,
        source: MessageEventSource = frame.contentWindow,
        ports = [] as unknown[]
    ) {
        window.dispatchEvent(
            new MessageEvent("message", {
                data,
                origin: "null",
                source,
                ports: ports as MessagePort[],
            })
        );
    }

    test("hears that it is being paid for, until it has its result", () => {
        const port = { postMessage: jest.fn(), close: jest.fn() };
        send(purchase, undefined, [port]);
        const [[offer]] = open.mock.calls;
        const about = { type: "oncyber:game:purchase-result", request };
        offer.keepOpen();
        offer.paying();
        offer.finish({ ok: true });
        offer.paying();
        expect(port.postMessage.mock.calls).toEqual([
            [{ ...about, pending: true }],
            [{ ...about, pending: true }],
            [{ ...about, pending: true, paying: true }],
            [{ ...about, bought: true, order: request }],
        ]);
        expect(nearby).not.toHaveBeenCalled();
    });

    test("can say that someone is at the counter, which opens nothing", () => {
        const type = "oncyber:game:commerce-prepare";
        activation.isActive = false;
        try {
            send({ type, product: "lemonade" });
            expect(nearby).toHaveBeenCalledTimes(1);
            send({ type, product: "constructor" });
            send({ type });
            send({ type, product: "lemonade" }, window);
            const resume = holdGamePause();
            try {
                send({ type, product: "lemonade" });
            } finally {
                resume();
            }
        } finally {
            activation.isActive = true;
        }
        expect(nearby).toHaveBeenCalledTimes(1);
        expect(open).not.toHaveBeenCalled();
    });
});
