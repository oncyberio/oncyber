/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { drawScreen } from "./display";
import { createCoverWall } from "./coverWall";
import Screen from "./Screen";
import { retryFailedThumbnail } from "../coverSources";

jest.mock("./display", () => ({
    ...jest.requireActual("./display"),
    drawScreen: jest.fn(() => true),
}));
jest.mock("./coverWall", () => ({ createCoverWall: jest.fn() }));

const host = document.createElement("div");
const environment = globalThis as any;
const wasAct = environment.IS_REACT_ACT_ENVIRONMENT;
const match = window.matchMedia;
const connection = Object.getOwnPropertyDescriptor(navigator, "connection");
const requests: HTMLImageElement[] = [];
let root: ReturnType<typeof createRoot>;
let viewportWidth: number;

beforeEach(() => {
    requests.length = 0;
    root = createRoot(host);
    document.body.appendChild(host);
    environment.IS_REACT_ACT_ENVIRONMENT = true;
    jest.useFakeTimers();
    viewportWidth = 1366;
    jest.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(
        () => viewportWidth
    );
    jest.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(
        768
    );
    jest.spyOn(window, "Image").mockImplementation(() => {
        const img = document.createElement("img");
        requests.push(img);
        return img;
    });
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
    environment.IS_REACT_ACT_ENVIRONMENT = wasAct;
    window.matchMedia = match;
    if (connection) Object.defineProperty(navigator, "connection", connection);
    else Reflect.deleteProperty(navigator, "connection");
    jest.useRealTimers();
    jest.restoreAllMocks();
    jest.clearAllMocks();
});
function finish(img: HTMLImageElement, width = 800) {
    Object.defineProperty(img, "naturalWidth", { value: width });
    img.dispatchEvent(new Event("load"));
    jest.advanceTimersByTime(24);
}
const wide = (id: string) => "https://cyber.mypinata.cloud/ipfs/" + id;
function choose(id: string, ahead?: string[]) {
    act(() =>
        root.render(
            <Screen
                src={wide(id)}
                fallbackSrc={"/tile/" + id}
                ahead={ahead?.map(wide)}
            />
        )
    );
    return requests[requests.length - 1];
}
function select(id: string, ahead?: string[]) {
    const cover = choose(id, ahead);
    finish(cover);
    return cover;
}

it("recovers a failed responsive poster on hydration without replacing a working image", () => {
    const img = document.createElement("img");
    img.src = "/thumbnail.jpg";
    img.srcset = "/optimized.webp 828w";
    Object.defineProperty(img, "complete", { value: true });
    const width = jest.spyOn(img, "naturalWidth", "get").mockReturnValue(393);
    retryFailedThumbnail(img);
    expect(img.srcset).toBe("/optimized.webp 828w");
    width.mockReturnValue(0);
    retryFailedThumbnail(img);
    expect(img.srcset).toBe("");
    expect(img.getAttribute("src")).toBe("/thumbnail.jpg");
});

it("uses the published Luna thumbnail for the poster, reflection and wall across rotation", () => {
    const thumbnail =
        "/api/games/releases/luna-luna-1987/abc123abc123abc1/thumbnail.jpg";
    window.matchMedia = jest.fn(() => ({ matches: true } as MediaQueryList));
    viewportWidth = 393;
    const focus = [0.5, 0.36] as const;
    act(() => root.render(<Screen src={thumbnail} focus={focus} />));
    expect(
        Array.from(host.querySelectorAll(".poster img"), (img) =>
            img.getAttribute("src")
        )
    ).toEqual([thumbnail, thumbnail]);
    expect(host.querySelector("source")).toBeNull();
    const poster = host.querySelector<HTMLImageElement>(".poster img");
    // Around the same point as the wall that takes its place.
    expect(poster.parentElement.style.getPropertyValue("--focus-y")).toBe(
        "0.36"
    );
    expect(poster.srcset).toContain(encodeURIComponent(thumbnail));
    expect(requests[0].srcset).toBe(poster.srcset);
    expect(requests[0].sizes).toBe(poster.sizes);
    requests[0].dispatchEvent(new Event("error"));
    expect(requests[0].srcset).toBe("");
    expect(requests[0].getAttribute("src")).toBe(thumbnail);
    finish(requests[0], 1280);
    expect(host.querySelector("canvas").width).toBe(393);
    viewportWidth = 1366;
    window.dispatchEvent(new Event("resize"));
    jest.advanceTimersByTime(500);
    expect(host.querySelector("canvas").width).toBe(1366);
    expect(requests.map((img) => img.getAttribute("src"))).toEqual([thumbnail]);
    expect(drawScreen).toHaveBeenLastCalledWith(
        host.querySelector("canvas"),
        requests[0],
        focus,
        768,
        false
    );
});

it("shows one picture per cover, and not its tile on the way", () => {
    const first = choose("a");
    expect(host.querySelector(".poster img").getAttribute("src")).toBe(
        wide("a")
    );
    const second = select("b");
    finish(first, 1024);
    jest.advanceTimersByTime(2000);
    expect(requests.map((img) => img.getAttribute("src"))).toEqual([
        wide("a"),
        wide("b"),
    ]);
    expect(drawScreen).toHaveBeenCalledTimes(1);
    expect(drawScreen).toHaveBeenCalledWith(
        expect.anything(),
        second,
        undefined,
        768,
        false
    );
});

it("falls back to the tile when the wide picture is unavailable", () => {
    const missing = choose("a");
    missing.dispatchEvent(new Event("error"));
    expect(requests[1].getAttribute("src")).toBe("/tile/a");
    finish(requests[1]);
    expect(drawScreen).toHaveBeenLastCalledWith(
        expect.anything(),
        requests[1],
        undefined,
        768,
        false
    );
});

it("has the covers one press away ready once the selection settles", () => {
    select("a", ["b", "c"]);
    expect(requests).toHaveLength(1);
    jest.advanceTimersByTime(500);
    expect(requests.map((img) => img.getAttribute("src"))).toEqual(
        ["a", "b", "c"].map(wide)
    );
    const [, ready] = requests;
    Object.defineProperty(ready, "complete", { value: true });
    finish(ready, 1024);
    expect(drawScreen).toHaveBeenCalledTimes(1);
    choose("b", ["c", "a"]);
    jest.advanceTimersByTime(24);
    expect(drawScreen).toHaveBeenLastCalledWith(
        expect.anything(),
        ready,
        undefined,
        768,
        false
    );
    // Nothing is asked for twice, the way back included.
    jest.advanceTimersByTime(500);
    expect(requests).toHaveLength(3);
});

it("loads nothing ahead for a visitor who saves data", () => {
    Object.defineProperty(navigator, "connection", {
        configurable: true,
        value: { saveData: true },
    });
    select("a", ["b", "c"]);
    jest.advanceTimersByTime(500);
    expect(requests).toHaveLength(1);
});

it("turns the lights down while a cover is late, never over an empty stage", () => {
    const room = () => host.querySelector("[data-console-wall]");
    const slow = choose("a");
    jest.advanceTimersByTime(1000);
    expect(room().hasAttribute("data-waiting")).toBe(false);
    finish(slow);
    const late = choose("b");
    jest.advanceTimersByTime(200);
    expect(room().hasAttribute("data-waiting")).toBe(false);
    jest.advanceTimersByTime(200);
    expect(room().hasAttribute("data-waiting")).toBe(true);
    finish(late);
    expect(room().hasAttribute("data-waiting")).toBe(false);
});

it("ignores out-of-order covers and recovers from unavailable images and canvas", () => {
    act(() => root.render(<Screen src="/one" />));
    const first = requests[0];
    expect(host.querySelector(".poster img")?.getAttribute("src")).toBe("/one");
    act(() => root.render(<Screen src="/two" fallbackSrc="/backup" />));
    requests[1].dispatchEvent(new Event("error"));
    expect(requests[2].getAttribute("src")).toBe("/backup");
    finish(requests[2]);
    finish(first);
    expect(drawScreen).toHaveBeenCalledTimes(1);
    expect(drawScreen).toHaveBeenCalledWith(
        host.querySelector("canvas"),
        requests[2],
        undefined,
        768,
        false
    );
    expect(host.querySelector("canvas").width).toBe(1366);
    jest.mocked(drawScreen).mockReturnValueOnce(false);
    act(() => root.render(<Screen src="/three" />));
    finish(requests[3]);
    expect(host.querySelector(".poster img")?.getAttribute("src")).toBe(
        "/three"
    );
    expect(host.querySelector("canvas")).toBeNull();
    act(() => root.render(<Screen />));
    expect(host.querySelector("img")).toBeNull();
});

describe("with a wall of its own", () => {
    const wall = { show: jest.fn(() => true), dispose: jest.fn() };
    beforeEach(() => {
        environment.WebGL2RenderingContext = class {};
        wall.show.mockReturnValue(true);
        jest.mocked(createCoverWall).mockReturnValue(wall);
        window.matchMedia = jest.fn(
            () => ({ matches: false } as MediaQueryList)
        );
    });
    afterEach(() => delete environment.WebGL2RenderingContext);

    it("shows every cover on one wall, and leaves the frame open over it", () => {
        select("a");
        expect(wall.show).toHaveBeenLastCalledWith(
            requests[0],
            expect.objectContaining({
                w: 1366,
                h: 768,
                ratio: 1,
                pixelated: false,
            }),
            true
        );
        select("b");
        expect(createCoverWall).toHaveBeenCalledTimes(1);
        expect(wall.show).toHaveBeenCalledTimes(2);
        expect(drawScreen).toHaveBeenLastCalledWith(
            expect.anything(),
            requests[1],
            undefined,
            768,
            true
        );
        expect(host.querySelectorAll("[data-picture] canvas")).toHaveLength(1);
        act(() => root.render(<></>));
        expect(wall.dispose).toHaveBeenCalledTimes(1);
    });

    it("shows a cover as pixels only when asked to", () => {
        act(() => root.render(<Screen src="/gallery.jpg" pixelated />));
        finish(requests[0]);
        expect(wall.show).toHaveBeenLastCalledWith(
            requests[0],
            expect.objectContaining({ pixelated: true }),
            true
        );
    });

    it("fades a flat cover off the wall instead of animating behind it", () => {
        wall.show.mockReturnValue(false);
        select("a");
        const flat = host.querySelector("[data-projection] canvas");
        const animate = jest.fn();
        flat.animate = animate;
        HTMLCanvasElement.prototype.animate = jest.fn();
        wall.show.mockReturnValue(true);
        select("b");
        expect(wall.show).toHaveBeenLastCalledWith(
            requests.at(-1),
            expect.anything(),
            false
        );
        expect(animate).toHaveBeenCalledWith(
            [{ opacity: 1 }, { opacity: 0 }],
            expect.anything()
        );
        delete HTMLCanvasElement.prototype.animate;
        select("c");
        expect(wall.show).toHaveBeenLastCalledWith(
            requests.at(-1),
            expect.anything(),
            true
        );
    });

    it("asks for covers whose pixels it can read", () => {
        select("a");
        expect(requests[0].crossOrigin).toBe("anonymous");
        act(() => root.render(<Screen src="/ours.jpg" />));
        expect(requests[1].hasAttribute("crossorigin")).toBe(false);
    });

    it("paints a cover flat when its site doesn't share the pixels", () => {
        const url = "https://example.com/cover.jpg";
        act(() => root.render(<Screen src={url} />));
        expect(requests[0].crossOrigin).toBe("anonymous");
        requests[0].dispatchEvent(new Event("error"));
        expect(requests[1].src).toBe(url);
        expect(requests[1].hasAttribute("crossorigin")).toBe(false);
        wall.show.mockReturnValue(false);
        finish(requests[1]);
        expect(drawScreen).toHaveBeenLastCalledWith(
            expect.anything(),
            requests[1],
            undefined,
            768,
            false
        );
    });

    it("doesn't try again in a browser without WebGL", () => {
        jest.mocked(createCoverWall).mockReturnValue(null);
        select("a");
        select("b");
        expect(createCoverWall).toHaveBeenCalledTimes(1);
        expect(host.querySelector("[data-picture] canvas")).toBeNull();
    });
});
