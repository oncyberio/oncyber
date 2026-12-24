/** @jest-environment jsdom */
import { watchPolymarket } from "./host";
import { readMarket } from "./markets";
import { tradeBlocker } from "./TradePanel";

const market = readMarket(
    {
        id: "7",
        question: "Will it rain?",
        outcomes: '["Yes","No"]',
        outcomePrices: '["0.6","0.4"]',
        clobTokenIds: '["1","2"]',
    },
    {},
    "Sports"
)!;

function setup() {
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const sent: any[] = [];
    jest.spyOn(frame.contentWindow!, "postMessage").mockImplementation(
        (m: any) => void sent.push(m)
    );
    const open = jest.fn(() => () => {});
    const bridge = watchPolymarket(frame, () => [market], open);
    const post = (data: any, ports: MessagePort[] = []) =>
        window.dispatchEvent(
            Object.assign(
                new MessageEvent("message", {
                    data,
                    origin: "null",
                    source: frame.contentWindow,
                    ports,
                }),
                {}
            )
        );
    return { frame, sent, open, bridge, post };
}

describe("polymarket host bridge", () => {
    it("answers a request with public rows only", () => {
        const { sent, post, bridge } = setup();
        // jsdom marks dispatched events untrusted; the bridge refuses those.
        post({ type: "oncyber:game:polymarket-request" });
        expect(sent).toEqual([]);
        bridge.announce();
        expect(sent[0].markets[0]).toMatchObject({
            id: "7",
            prices: [0.6, 0.4],
        });
        expect(sent[0].markets[0]).not.toHaveProperty("tokens");
        bridge.dispose();
    });

    it("explains why trading is off", () => {
        expect(
            tradeBlocker(
                { trade: false, country: "US", reason: "close-only" },
                true,
                true
            )
        ).toMatch(/close positions/);
        expect(
            tradeBlocker({ trade: true, country: "MA" }, false, true)
        ).toMatch(/opens soon/);
        expect(
            tradeBlocker({ trade: true, country: "MA" }, true, false)
        ).toMatch(/Sign in/);
        expect(
            tradeBlocker({ trade: true, country: "MA" }, true, true)
        ).toBeNull();
    });
});
