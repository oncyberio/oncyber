import { test } from "node:test";
import assert from "node:assert/strict";
import { connectMoments } from "../src/moments.ts";

const offer = { kind: "gallery", score: 824, cans: 12 };
function fixture(onOffer) {
    const parent = { postMessage: onOffer };
    const location = {
        origin: "http://127.0.0.1:2345",
        hostname: "127.0.0.1",
        hash: "",
    };
    let listener;
    const sdk = connectMoments({
        location,
        parent,
        addEventListener(_, callback) {
            listener = callback;
        },
        removeEventListener() {
            listener = null;
        },
    });
    const hello = (
        source = parent,
        origin = location.origin,
        mode,
        printedCard,
        cents
    ) =>
        listener?.({
            source,
            origin,
            data: {
                type: "oncyber:game:moments-ready",
                mode,
                printedCard,
                cents,
            },
        });
    return { sdk, hello };
}

test("no support in standalone, a wrong window or a wrong origin", async () => {
    const { sdk, hello } = fixture(assert.fail);
    hello({});
    hello(undefined, "https://wrong.invalid");
    assert.equal(await sdk.open(offer, assert.fail), "unavailable");
    hello();
    assert.equal(sdk.available, true);
    assert.equal(sdk.canMint, false);
    hello({}, undefined, "sepolia");
    assert.equal(sdk.canMint, false);
    hello(undefined, undefined, "sepolia");
    assert.equal(sdk.canMint, true);
    hello(undefined, undefined, "off");
    assert.equal(sdk.available, false);
    assert.equal(sdk.canMint, false);
    sdk.dispose();
    assert.equal(sdk.available, false);
    assert.equal(await sdk.open(offer, assert.fail), "unavailable");
});

test("only a supporting parent can request the finished print", () => {
    const { sdk, hello } = fixture(assert.fail);
    hello();
    assert.equal(sdk.acceptsPrint, false);
    hello({}, undefined, "sepolia", true);
    assert.equal(sdk.acceptsPrint, false);
    hello(undefined, undefined, "sepolia", true);
    assert.equal(sdk.acceptsPrint, true);
    hello(undefined, undefined, "off");
    assert.equal(sdk.acceptsPrint, false);
    sdk.dispose();
});

test("a page that sells says the price, and the game shows it", () => {
    const { sdk, hello } = fixture(assert.fail);
    const sell = (cents) =>
        hello(undefined, undefined, "ethereum", true, cents);
    hello({}, undefined, "ethereum", true, 200);
    assert.equal(sdk.available, false);
    for (const [cents, price] of [
        [200, "$2"],
        [250, "$2.50"],
        [1_205, "$12.05"],
        [50, "50¢"],
    ]) {
        sell(cents);
        assert.equal(sdk.available && sdk.canMint && sdk.acceptsPrint, true);
        assert.equal(sdk.price, price);
    }
    // Nothing is offered for sale without a price.
    for (const cents of [undefined, 0, -1, 0.5, "200", NaN, Infinity]) {
        sell(cents);
        assert.equal(sdk.available || sdk.canMint, false);
        assert.equal(sdk.price, undefined);
    }
    // A trial has none.
    hello(undefined, undefined, "sepolia", true, 200);
    assert.equal(sdk.canMint, true);
    assert.equal(sdk.price, undefined);
    sell(200);
    sdk.dispose();
    assert.equal(sdk.price, undefined);
});

test("one that they bought comes back as collected", async () => {
    const { sdk, hello } = fixture((_, __, [port]) => {
        port.postMessage("collected");
        port.close();
    });
    hello(undefined, undefined, "ethereum", true, 200);
    assert.equal(await sdk.open(offer, assert.fail), "collected");
    sdk.dispose();
});

test("one bounded request, private reply, one capture and no account data", async () => {
    let count = 0;
    let request;
    const { sdk, hello } = fixture((data, origin, [port]) => {
        request = { data, origin };
        port.postMessage("capture");
        port.postMessage("capture");
        port.onmessage = ({ data }) => {
            data.close();
            port.postMessage("closed");
            port.close();
        };
    });
    hello();
    const pending = sdk.open(
        { ...offer, wallet: "ignored", amount: 1 },
        async () => {
            count++;
            // Transferable stand-in for ImageBitmap with a close method.
            const { port1, port2 } = new MessageChannel();
            port1.close();
            return port2;
        }
    );
    assert.equal(await sdk.open(offer, assert.fail), "busy");
    assert.equal(await pending, "closed");
    assert.deepEqual(request, {
        data: { type: "oncyber:game:moment", ...offer },
        origin: "http://127.0.0.1:2345",
    });
    assert.equal(count, 1);
    sdk.dispose();
});

test("disposal during capture releases a late frame without posting it", async () => {
    let start,
        finish,
        closed = false;
    const started = new Promise((resolve) => (start = resolve));
    const { sdk, hello } = fixture((_, __, [port]) => {
        port.postMessage("capture");
        port.onmessage = (e) => {
            assert.equal(e.data, "cancel");
            port.close();
        };
    });
    hello();
    const pending = sdk.open(
        offer,
        () =>
            new Promise((resolve) => {
                finish = resolve;
                start();
            })
    );
    await started;
    sdk.dispose();
    finish({
        close() {
            closed = true;
        },
    });
    assert.equal(await pending, "closed");
    assert.equal(closed, true);
});

test("host refusal never triggers a photograph", async () => {
    const { sdk, hello } = fixture((_, __, [port]) => {
        port.postMessage("unavailable");
        port.close();
    });
    hello();
    assert.equal(await sdk.open(offer, assert.fail), "unavailable");
    sdk.dispose();
});
