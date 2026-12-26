/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { balanceChanged } from "../accountWallet";
import { recordPhoto } from "../mainnet/history";
import { PHOTO_PRICE, RECIPIENT } from "../mainnet/terms";
import { mountMomentPreview } from "../moments/bridge";
import { decodePrint } from "../moments/handoff";
import { followPhoto, orderPhoto, photoStand, tendPhotos } from "./client";
import type { PhotoStand } from "./photo";
import { PhotoCheckout } from "./PhotoCheckout";

jest.mock("../moments/bridge", () => ({ mountMomentPreview: jest.fn() }));
jest.mock("./client", () => ({
    photoStand: jest.fn(),
    tendPhotos: jest.fn(),
    orderPhoto: jest.fn(),
    followPhoto: jest.fn(),
}));
jest.mock("../../../../../games/runtime/src/momentPrint", () => ({
    // The card's pixels stand for themselves here.
    printTicket: (canvas: any, bitmap: any) => (canvas.pixels = bitmap.pixels),
}));
jest.mock("../accountWallet", () => ({
    balanceChanged: jest.fn(),
    useAccountWallet: jest.fn(() => ({ mainnet: true, amount: "$4.18" })),
}));
jest.mock("../mainnet/history", () => ({ recordPhoto: jest.fn() }));
jest.mock("../moments/handoff", () => ({
    ...jest.requireActual("../moments/handoff"),
    decodePrint: jest.fn(),
}));
let mockSignedIn: (account: string) => void;
jest.mock("../CommerceSignIn", () => ({ onAccount }) => {
    mockSignedIn = onAccount;
    return <button>Continue with Google</button>;
});
let mockConfirmed: () => void;
jest.mock("next/dynamic", () => () => ({ onConfirmed }) => {
    mockConfirmed = onConfirmed;
    return <button>Confirm with Google</button>;
});
jest.mock("../../birdwatch/BirdFundingSheet", () => ({
    BirdFundingSheet: ({ source, brand, back }) => (
        <div data-funds={source.owner}>
            {brand}
            <button onClick={() => back(false, 3_000_000n)}>Funded</button>
        </div>
    ),
}));

const mocked = {
    stand: jest.mocked(photoStand),
    tend: jest.mocked(tendPhotos),
    order: jest.mocked(orderPhoto),
    follow: jest.mocked(followPhoto),
    mount: jest.mocked(mountMomentPreview),
};
const owner = "0x" + "11".repeat(20);
const collection = "0x" + "34".repeat(20);
const hash = (byte: string) => "0x" + byte.repeat(32);
const round = { score: 1240, cans: 12 };
const card = (name: string) =>
    ({ pixels: "iVBORw0KGgo" + name, close: jest.fn() } as any);
const image = (name: string) =>
    "data:image/png;base64,iVBORw0KGgo" + name + "=";
const open: PhotoStand = {
    ready: true,
    cents: 200,
    minter: owner,
    collection,
    waiting: false,
};

const dialog = HTMLDialogElement.prototype;
const canvas = HTMLCanvasElement.prototype;
const native = {
    show: dialog.show,
    showModal: dialog.showModal,
    close: dialog.close,
    getContext: canvas.getContext,
    toDataURL: canvas.toDataURL,
};
let root: ReturnType<typeof createRoot>;
let frame: HTMLIFrameElement;
const host = document.createElement("div");
beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers("modern");
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    Object.assign(dialog, {
        show: jest.fn(),
        showModal: jest.fn(),
        close: jest.fn(),
    });
    Object.assign(canvas, {
        getContext: () => ({
            drawImage(this: any, source: any) {
                this.pixels = source.pixels;
            },
        }),
        toDataURL(this: any) {
            // A canvas that was let go of has nothing left to give.
            return this.width
                ? `data:image/png;base64,${this.pixels ?? "small"}=`
                : "data:,";
        },
    });
    frame = document.createElement("iframe");
    document.body.append(host, frame);
    root = createRoot(host);
    let made = 0;
    mocked.stand.mockResolvedValue(open);
    mocked.tend.mockResolvedValue(undefined);
    mocked.mount.mockReturnValue(jest.fn());
    mocked.order.mockImplementation(async () => ({
        order: hash("a" + ++made),
        state: "open",
        expires: Date.now() / 1000 + 900,
    }));
    mocked.follow.mockImplementation(async (order) => ({
        order,
        state: "paid",
        expires: 0,
    }));
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
    frame.remove();
    sessionStorage.clear();
    Object.assign(dialog, native);
    Object.assign(canvas, {
        getContext: native.getContext,
        toDataURL: native.toDataURL,
    });
    jest.useRealTimers();
});
const settle = () =>
    act(async () => {
        for (let i = 0; i < 40; i++) await Promise.resolve();
    });
const pass = async (ms: number) => {
    for (let left = ms; left > 0; left -= 1000) {
        act(() => {
            jest.advanceTimersByTime(Math.min(left, 1000));
        });
        await settle();
    }
};

function park(balance = 4_180_000n) {
    const header = {
        current: jest.fn(),
        status: jest.fn(),
        tell: jest.fn(),
        end: jest.fn(),
    };
    const payment = {
        address: owner,
        transaction: hash("b1"),
        expires: Date.now() / 1000 + 30,
    };
    const wallet = {
        address: owner,
        photo: jest.fn(async (_order, _signal, before, _allow) => {
            before(payment);
            return { ...payment, receipt: { status: "success" } };
        }),
    };
    const client = {
        wallet,
        balance: jest.fn(async () => balance),
        photoPaid: jest.fn(async () => true),
    };
    const review = {
        connect: jest.fn(async () => client),
        current: jest.fn((w) => w === wallet),
        release: jest.fn(),
        funding: jest.fn(() => ({
            readBalance: async () => balance,
            addEmbeddedFunds: jest.fn(),
        })),
    };
    const visit = {
        openBirdReview: jest.fn(() => review),
        followBird: jest.fn(() => header),
    };
    return { header, payment, wallet, client, review, visit };
}
type Park = ReturnType<typeof park>;

async function mount(
    { visit }: Park,
    account: string | undefined = "player",
    more: object = {}
) {
    const props = {
        busy: jest.fn(() => false),
        onBusyChange: jest.fn(),
        onShop: jest.fn(),
    };
    const render = (account?: string) =>
        act(() =>
            root.render(
                <PhotoCheckout
                    frame={{ current: frame }}
                    generation={1}
                    account={account}
                    birdVisit={{ current: visit } as any}
                    {...props}
                    {...more}
                />
            )
        );
    render(account || undefined);
    await settle();
    return {
        ...props,
        render,
        /** What the game's Mint button does, through the bridge. */
        press(name = "one") {
            const calls = mocked.mount.mock.calls;
            const [host] = calls[calls.length - 1];
            const closed = jest.fn();
            let destroy: () => void;
            let resume: () => void;
            const close = (result?: "collected") => {
                closed(result);
                destroy();
                resume();
            };
            act(() => {
                resume = host.pause();
                destroy = host.present(card(name), round, close) as any;
            });
            return { closed, close };
        },
    };
}
const sheet = () => document.querySelector("dialog");
const main = () =>
    sheet().querySelector<HTMLButtonElement>("[data-main-action]");
const click = (button: HTMLElement) =>
    act(async () => {
        button.click();
    });

test("shows the card and its price, and one press pays for it and mints it", async () => {
    const p = park();
    const shop = await mount(p);
    expect(mocked.mount.mock.calls[0][0]).toMatchObject({
        frame,
        cents: 200,
    });
    expect(shop.onShop).toHaveBeenCalled();
    const { closed } = shop.press();
    // Everything it needs is there from the first moment.
    expect(sheet().querySelector<HTMLImageElement>(".hero img").src).toBe(
        image("one")
    );
    expect(sheet().textContent).toContain("Your photo");
    expect(sheet().textContent).toContain("$4.18");
    expect(main().textContent).toBe("Pay $2.00");
    expect(main().disabled).toBe(false);
    expect(frame.inert).toBe(true);
    expect(shop.onBusyChange).toHaveBeenLastCalledWith(true);
    await settle();
    expect(mocked.order.mock.calls[0].slice(0, 2)).toEqual([
        image("one"),
        round,
    ]);
    expect(p.wallet.photo).not.toHaveBeenCalled();
    // Names only what matters here, and the rest behind Price.
    const text = (sheet().textContent as string).replace(
        sheet().querySelector("details").textContent,
        ""
    );
    expect(text).not.toMatch(/OUSD|Tempo|Privy|Relay|0x/);
    expect(sheet().querySelector("details code").textContent).toBe(RECIPIENT);

    await click(main());
    await settle();
    expect(p.wallet.photo).toHaveBeenCalledTimes(1);
    expect(p.wallet.photo.mock.calls[0][0]).toBe(hash("a1"));
    expect(sheet().textContent).toContain("It’s yours");
    expect(sheet().textContent).toContain("On its way to your wallet.");
    expect(balanceChanged).toHaveBeenCalledTimes(1);
    expect(recordPhoto).toHaveBeenCalledWith("player", p.payment);

    mocked.follow.mockImplementation(async (order) => ({
        order,
        state: "minted",
        expires: 0,
        collection,
        token: "7",
    }));
    await pass(4000);
    expect(sheet().textContent).toContain("In your wallet.");
    expect(sheet().querySelector("a").href).toBe(
        `https://opensea.io/item/ethereum/${collection}/7`
    );
    expect(main().textContent).toBe("Done");
    await click(main());
    expect(closed).toHaveBeenCalledWith("collected");
    expect(sheet()).toBeNull();
    expect(frame.inert).toBeFalsy();
    expect(p.review.release).toHaveBeenCalledTimes(1);
    expect(shop.onBusyChange).toHaveBeenLastCalledWith(false);
    // They saw it on the sheet, so the header has nothing to add.
    expect(p.header.tell).not.toHaveBeenCalled();
    expect(p.header.end).toHaveBeenCalledTimes(1);
});

test("somebody who walks on is told in the header, and can't pay for the same card twice", async () => {
    const p = park();
    const shop = await mount(p);
    const first = shop.press();
    await settle();
    await click(main());
    await settle();
    await click(main());
    expect(first.closed).toHaveBeenCalledWith("collected");
    expect(p.header.status).toHaveBeenLastCalledWith("Minting your photo…");
    // The same card, from the game that offers it again.
    shop.press();
    expect(sheet().textContent).toContain("It’s yours");
    expect(p.header.status).toHaveBeenLastCalledWith(undefined);
    await settle();
    await click(main());
    expect(mocked.order).toHaveBeenCalledTimes(1);
    expect(p.wallet.photo).toHaveBeenCalledTimes(1);

    mocked.follow.mockImplementation(async (order) => ({
        order,
        state: "minted",
        expires: 0,
        collection,
        token: "7",
    }));
    await pass(8000);
    expect(p.header.tell.mock.calls).toEqual([
        [{ name: "Photo", price: "$2.00", image: expect.any(String) }],
    ]);
    // Another card is another photo.
    shop.press("two");
    await settle();
    expect(sheet().textContent).toContain("Your photo");
    expect(mocked.order.mock.calls[1][0]).toBe(image("two"));
});

test("a payment that never went through is said to have cost nothing", async () => {
    const p = park();
    const shop = await mount(p);
    p.client.photoPaid.mockRejectedValueOnce(Error("lapsed"));
    shop.press();
    await settle();
    await click(main());
    await settle();
    expect(sheet().querySelector("[role=alert]").textContent).toBe(
        "The payment didn’t go through. Nothing was charged."
    );
    expect(recordPhoto).not.toHaveBeenCalled();
    // The same button pays again, with an order of its own.
    expect(main().textContent).toBe("Pay $2.00");
    await click(main());
    await settle();
    expect(p.wallet.photo.mock.calls.map(([order]) => order)).toEqual([
        hash("a1"),
        hash("a2"),
    ]);
    expect(sheet().textContent).toContain("It’s yours");
});

test("and so it is when the sheet was closed before anybody could tell", async () => {
    const p = park();
    const shop = await mount(p);
    let answer: (error: Error) => void;
    p.client.photoPaid.mockReturnValueOnce(
        new Promise((_, reject) => (answer = reject))
    );
    const { closed } = shop.press();
    await settle();
    await click(main());
    await settle();
    expect(main().textContent).toBe("Paying…");
    act(() => sheet().querySelector<HTMLElement>("[aria-label=Close]").click());
    // It isn't theirs yet as far as anybody knows.
    expect(closed).toHaveBeenCalledWith(undefined);
    expect(p.header.status).toHaveBeenLastCalledWith("Paying for your photo…");
    answer(Error("lapsed"));
    await settle();
    expect(p.header.tell).toHaveBeenCalledWith(
        "Your photo wasn’t minted. Nothing was charged."
    );
});

test("a balance that is too low leads to adding funds, and back to the photo", async () => {
    const p = park(1_000_000n);
    const shop = await mount(p);
    shop.press();
    await settle();
    expect(main().textContent).toBe("Add funds");
    await click(main());
    await settle();
    const funds = document.querySelector("[data-funds]");
    expect(funds.getAttribute("data-funds")).toBe(owner);
    expect(funds.innerHTML).toContain("Oncyber");
    p.client.balance.mockResolvedValue(4_000_000n);
    await click(funds.querySelector("button"));
    await settle();
    expect(sheet().textContent).toContain("+$3.00 received");
    expect(main().textContent).toBe("Pay $2.00");
    expect(p.wallet.photo).not.toHaveBeenCalled();
    expect(mocked.order).toHaveBeenCalledTimes(1);
    expect(PHOTO_PRICE).toBe(2_000_000n);
});

test.each([
    [
        "closed",
        "Photos can’t be minted right now. Try again later.",
        "Try again",
    ],
    ["limit", "That’s all the photos for today. Come back tomorrow.", "Close"],
    [
        "print",
        "This browser keeps pages from reading pictures, so your photo can’t be minted here.",
        "Close",
    ],
    ["TypeError: x", "That didn’t work. Nothing was charged.", "Try again"],
])("says it when the counter answers %s", async (code, words, action) => {
    const p = park();
    const shop = await mount(p);
    mocked.order.mockRejectedValueOnce(Error(code));
    shop.press();
    await settle();
    expect(sheet().querySelector("[role=alert]").textContent).toBe(words);
    expect(main().textContent).toBe(action);
    await click(main());
    await settle();
    if (action === "Close") expect(sheet()).toBeNull();
    else expect(main().textContent).toBe("Pay $2.00");
    expect(p.wallet.photo).not.toHaveBeenCalled();
});

test("somebody whose sign-in is older confirms it's them, and stays with the photo", async () => {
    const p = park();
    const shop = await mount(p);
    p.review.connect.mockRejectedValueOnce(Error("preview-login"));
    shop.press();
    await settle();
    expect(main()).toBeNull();
    expect(sheet().textContent).toContain("Confirm with Google");
    await act(async () => mockConfirmed());
    await settle();
    expect(main().textContent).toBe("Pay $2.00");
    expect(mocked.order).toHaveBeenCalledTimes(1);
});

test("the lemonade stand is asked for the wallet, and refuses while it is busy", async () => {
    const p = park();
    const shop = await mount(p);
    p.visit.openBirdReview.mockReturnValueOnce(undefined);
    expect(() => shop.press()).toThrow("busy");
    expect(sheet()).toBeNull();
    expect(frame.inert).toBeFalsy();
});

test("closing before a payment is sent calls it off", async () => {
    const p = park();
    const shop = await mount(p);
    let allow: () => boolean, signal: AbortSignal;
    p.wallet.photo.mockImplementationOnce(
        (_order, theirs, _before, allowed) => {
            signal = theirs;
            allow = allowed;
            return new Promise(() => {});
        }
    );
    const { closed } = shop.press();
    await settle();
    await click(main());
    expect(allow()).toBe(true);
    const escape = new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
    });
    act(() => {
        sheet().querySelector("h2").dispatchEvent(escape);
    });
    expect(signal.aborted).toBe(true);
    expect(allow()).toBe(false);
    expect(closed).toHaveBeenCalledWith(undefined);
    expect(sheet()).toBeNull();
    await settle();
    expect(p.header.tell).not.toHaveBeenCalled();
    expect(recordPhoto).not.toHaveBeenCalled();
});

describe("the shop", () => {
    test("offers nothing while it is closed, and looks again", async () => {
        mocked.stand.mockResolvedValue({ ...open, ready: false });
        const shop = await mount(park());
        expect(mocked.mount).not.toHaveBeenCalled();
        // The simulator goes away all the same: photos are really sold here.
        expect(shop.onShop).toHaveBeenCalled();
        mocked.stand.mockResolvedValue(open);
        await pass(120_000);
        expect(mocked.mount).toHaveBeenCalledTimes(1);
    });

    test("isn't there before there is a collection, and helps to make it", async () => {
        const { collection: _, ...none } = open;
        mocked.stand.mockResolvedValue({
            ...none,
            ready: false,
            waiting: true,
        });
        const shop = await mount(park());
        expect(shop.onShop).not.toHaveBeenCalled();
        expect(mocked.tend).toHaveBeenCalledTimes(1);
        await pass(20_000);
        expect(mocked.tend).toHaveBeenCalledTimes(2);
    });

    test("doesn't take an open sheet away, and closes behind it", async () => {
        const detach = jest.fn();
        mocked.mount.mockReturnValue(detach);
        const shop = await mount(park());
        const { close } = shop.press();
        mocked.stand.mockResolvedValue({ ...open, ready: false });
        await pass(300_000);
        expect(sheet()).not.toBeNull();
        expect(detach).not.toHaveBeenCalled();
        act(() => close());
        expect(detach).toHaveBeenCalledTimes(1);
    });

    test("keeps its last answer when the next one doesn't come", async () => {
        await mount(park());
        mocked.stand.mockRejectedValue(Error("network"));
        await pass(300_000);
        expect(mocked.stand).toHaveBeenCalledTimes(2);
        expect(mocked.mount).toHaveBeenCalledTimes(1);
    });
});

describe("a guest", () => {
    test("signs in beside the photo, and finds it again", async () => {
        const p = park();
        const shop = await mount(p, "");
        const { closed } = shop.press();
        expect(sheet().textContent).toContain("Sign in to mint it for $2.00.");
        expect(main()).toBeNull();
        expect(p.visit.openBirdReview).not.toHaveBeenCalled();
        expect(mocked.order).not.toHaveBeenCalled();
        mocked.mount.mockReturnValue(jest.fn());
        jest.mocked(decodePrint).mockImplementation(async (png) => {
            const back = document.createElement("canvas");
            Object.assign(back, {
                pixels: png.slice(png.indexOf(",") + 1, -1),
            });
            return back;
        });
        // The page hears of the account before the sign-in is done telling.
        shop.render("player");
        // The stand is still opening, and lends nothing yet.
        p.visit.openBirdReview.mockReturnValueOnce(undefined);
        await settle();
        await pass(1000);
        expect(p.visit.openBirdReview).toHaveBeenCalledTimes(2);
        expect(closed).not.toHaveBeenCalled();
        expect(sheet().querySelector<HTMLImageElement>(".hero img").src).toBe(
            image("one")
        );
        expect(main().textContent).toBe("Pay $2.00");
        expect(mocked.order).toHaveBeenCalledTimes(1);
        act(() =>
            sheet().querySelector<HTMLElement>("[aria-label=Close]").click()
        );
        expect(sheet()).toBeNull();
        expect(p.review.release).toHaveBeenCalledTimes(1);
        expect(shop.onBusyChange).toHaveBeenLastCalledWith(false);
    });

    test("whose page reloads finds it kept for that account only", async () => {
        const shop = await mount(park(), "");
        shop.press();
        act(() => mockSignedIn("player"));
        const saved = JSON.parse(sessionStorage.getItem(sessionStorage.key(0)));
        expect(saved).toMatchObject({
            account: "player",
            png: image("one"),
            ...round,
        });
    });

    test("who closes it isn't shown it again later", async () => {
        const p = park();
        const shop = await mount(p, "");
        shop.press();
        act(() =>
            sheet().querySelector<HTMLElement>("[aria-label=Close]").click()
        );
        shop.render("player");
        await settle();
        await pass(2000);
        expect(p.visit.openBirdReview).not.toHaveBeenCalled();
        expect(sheet()).toBeNull();
    });
});

test("leaving the park lets go of everything", async () => {
    const p = park();
    const detach = jest.fn();
    mocked.mount.mockReturnValue(detach);
    const shop = await mount(p);
    shop.press();
    await settle();
    await click(main());
    await settle();
    const asked = mocked.follow.mock.calls.length;
    act(() => root.render(null));
    expect(detach).toHaveBeenCalledTimes(1);
    await pass(60_000);
    expect(mocked.follow).toHaveBeenCalledTimes(asked);
});
