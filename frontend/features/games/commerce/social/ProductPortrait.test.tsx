/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { ProductPortrait } from "./ProductPortrait";
import { SocialCheckout } from "./SocialCheckout";
import { SocialRoom } from "./bridge";
import { catalogFor, parkProducts, PARK_ID, type Products } from "./catalog";
import { callHost, type Site } from "./client";
import type { Visit } from "./visit";

jest.mock("./client", () => ({ callHost: jest.fn() }));

const shop = { game: "market", release: "a".repeat(16), branch: false };
const park = { ...shop, game: PARK_ID };
const base = (site: Site) =>
    `/api/games/releases/${site.game}/${site.release}/`;
const products = {
    ticket: { name: "Day pass", cents: 7, image: "art/pass.png" },
};
const prior = {
    fetch: global.fetch,
    create: URL.createObjectURL,
    revoke: URL.revokeObjectURL,
    act: (global as any).IS_REACT_ACT_ENVIRONMENT,
};
const fetchArt = jest.fn();
const response = {
    ok: true,
    redirected: false,
    blob: async () => new Blob(["png"], { type: "image/png" }),
};
const container = document.createElement("div");
const portrait = () =>
    container.querySelector(".preview img")?.getAttribute("src");
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
    (global as any).IS_REACT_ACT_ENVIRONMENT = true;
    global.fetch = fetchArt.mockReset().mockResolvedValue(response);
    URL.createObjectURL = jest.fn(() => "blob:portrait");
    URL.revokeObjectURL = jest.fn();
    document.body.append(container);
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
    global.fetch = prior.fetch;
    URL.createObjectURL = prior.create;
    URL.revokeObjectURL = prior.revoke;
    (global as any).IS_REACT_ACT_ENVIRONMENT = prior.act;
});

async function render(
    catalog: Products,
    site: Site = shop,
    frameSrc = base(site) + "index.html",
    id = "ticket"
) {
    await act(async () => {
        root.render(
            <ProductPortrait
                products={catalog}
                site={site}
                frameSrc={frameSrc}
                id={id}
            />
        );
    });
}

test("the product review keeps release art separate from the quote and releases it on close", async () => {
    const dialog = HTMLDialogElement.prototype;
    const { showModal, close } = dialog;
    dialog.showModal = dialog.close = jest.fn();
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const controls = { current: null as Visit | null };
    (callHost as jest.Mock).mockResolvedValue({
        state: { balance: 100, funded: true, inventory: {}, remaining: 0 },
        ticket: "quote",
        expires: Date.now() + 10000,
    });
    try {
        act(() => {
            root.render(
                <SocialCheckout
                    site={shop}
                    frameSrc={base(shop) + "index.html"}
                    products={products}
                    title="Market"
                    account="Alice"
                    frame={{ current: frame }}
                    controls={controls}
                    room={new SocialRoom()}
                    onBusyChange={jest.fn()}
                />
            );
        });
        await act(async () => {
            controls.current.suggest({
                action: "buy",
                product: "ticket",
                request: "offer",
                finish: jest.fn(),
            });
        });
        expect(container.querySelector(".item").textContent).toBe(
            "Day passMarket7¢"
        );
        expect(portrait()).toBe("blob:portrait");
        expect(fetchArt).toHaveBeenCalledWith(base(shop) + "art/pass.png", {
            mode: "same-origin",
            credentials: "omit",
            referrerPolicy: "no-referrer",
            redirect: "error",
            signal: expect.any(AbortSignal),
        });
        expect(callHost).toHaveBeenLastCalledWith(
            shop,
            {
                stage: "quote",
                input: { action: "buy", product: "ticket", cents: 7 },
                proof: undefined,
            },
            expect.any(AbortSignal)
        );
        act(() => controls.current.close());
        expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:portrait");
    } finally {
        frame.remove();
        dialog.showModal = showModal;
        dialog.close = close;
    }
});

test("only the park's own fallback catalog uses the site's house art", async () => {
    for (const id of ["lemonade", "ticket", "souvenir", "fireworks"]) {
        await render(catalogFor(PARK_ID), park, undefined, id);
        expect(portrait()).toBe("/game-media/" + id + ".webp");
    }
    await render(parkProducts, shop);
    expect(portrait()).toBeUndefined();
    expect(fetchArt).not.toHaveBeenCalled();
    await render(catalogFor(PARK_ID, { ...parkProducts }), park);
    expect(fetchArt.mock.calls[0][0]).toBe(
        base(park) + "game-media/ticket.webp"
    );
    expect(portrait()).toBe("blob:portrait");
});

test("legacy, remote, active, traversing and mismatched art cannot trigger a request", async () => {
    for (const image of [
        undefined,
        "/game-media/ticket.webp",
        "//example.org/art.png",
        "https://example.org/art.png",
        "data:image/png,art.png",
        "art/../ticket.jpg",
        "art/%2e%2e/ticket.jpg",
        "art\\ticket.jpg",
        "art/ticket.svg",
        "art/ticket.jpg?x=.png",
    ])
        await render({ ticket: { ...products.ticket, image } });
    await render(products, { ...shop, branch: true });
    await render(products, { ...shop, release: "../other" });
    await render(products, { ...shop, game: "../market" });
    await render(products, shop, base(park) + "index.html");
    await render(
        products,
        shop,
        "https://example.org" + base(shop) + "index.html"
    );
    expect(fetchArt).not.toHaveBeenCalled();
    expect(container.children).toHaveLength(0);
});

test("a late response cannot replace the next item, and redirects and non-images are ignored", async () => {
    let finish: (value: typeof response) => void;
    fetchArt.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await render(products);
    await render(parkProducts, park);
    expect(fetchArt.mock.calls[0][1].signal.aborted).toBe(true);
    await act(async () => finish(response));
    expect(portrait()).toBe("/game-media/ticket.webp");
    fetchArt.mockResolvedValueOnce({ ...response, redirected: true });
    await render(products);
    expect(portrait()).toBeUndefined();
    fetchArt.mockResolvedValueOnce({
        ...response,
        blob: async () => new Blob(["<svg/>"], { type: "image/svg+xml" }),
    });
    await render(products, park);
    expect(portrait()).toBeUndefined();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
});
