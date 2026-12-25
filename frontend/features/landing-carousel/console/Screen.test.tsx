/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { drawScreen } from "./display";
import { createLedWall } from "./ledWall";
import Screen from "./Screen";
import { retryFailedThumbnail } from "../coverSources";

jest.mock("./display", () => ({
    ...jest.requireActual("./display"),
    drawScreen: jest.fn(() => true),
}));
jest.mock("./ledWall", () => ({ createLedWall: jest.fn() }));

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
function select(id: string) {
    act(() =>
        root.render(
            <Screen
                src={"/tile/" + id}
                screenImageUrl={"https://cyber.mypinata.cloud/ipfs/" + id}
            />
        )
    );
    const tile = requests[requests.length - 1];
    finish(tile);
    return tile;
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
    act(() => root.render(<Screen src={thumbnail} luna />));
    expect(
        Array.from(host.querySelectorAll(".poster img"), (img) =>
            img.getAttribute("src")
        )
    ).toEqual([thumbnail, thumbnail]);
    expect(host.querySelector("source")).toBeNull();
    const poster = host.querySelector<HTMLImageElement>(".poster img");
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
        true,
        768,
        false
    );
});

it("upgrades only the settled selection and ignores late responses", () => {
    select("a");
    select("b");
    expect(requests).toHaveLength(2);
    jest.advanceTimersByTime(500);
    expect(requests).toHaveLength(3);
    const previous = requests[2];
    expect(previous.src).toContain("/ipfs/b?img-width=1600");
    const tile = select("c");
    finish(previous, 1600);
    expect(drawScreen).toHaveBeenLastCalledWith(
        expect.anything(),
        tile,
        false,
        768,
        false
    );
    jest.advanceTimersByTime(500);
    const wide = requests[4];
    finish(wide, 1600);
    expect(drawScreen).toHaveBeenLastCalledWith(
        expect.anything(),
        wide,
        false,
        768,
        false
    );
    expect(host.querySelector(".poster img").getAttribute("src")).toBe(
        "/tile/c"
    );
});

it("loads the full-size file for a selected local gallery on a large display", () => {
    const base = "/landing-build/gallery-previews/white-cube-gpt";
    act(() => root.render(<Screen src={base + "-1280.webp"} />));
    finish(requests[0], 1280);
    jest.advanceTimersByTime(500);
    expect(requests[1].getAttribute("src")).toBe(base + ".webp");
});

it("retains the tile on failure and skips upgrades on data saver", () => {
    select("d");
    jest.advanceTimersByTime(500);
    const canvas = host.querySelector("canvas");
    requests[1].dispatchEvent(new Event("error"));
    expect(host.querySelector("canvas")).toBe(canvas);
    Object.defineProperty(navigator, "connection", {
        configurable: true,
        value: { saveData: true },
    });
    select("e");
    jest.advanceTimersByTime(500);
    expect(requests).toHaveLength(3);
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
        false,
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

describe("with lamps", () => {
    const lamps = { show: jest.fn(() => true), dispose: jest.fn() };
    beforeEach(() => {
        environment.WebGL2RenderingContext = class {};
        lamps.show.mockReturnValue(true);
        jest.mocked(createLedWall).mockReturnValue(lamps);
        window.matchMedia = jest.fn(
            () => ({ matches: false } as MediaQueryList)
        );
    });
    afterEach(() => delete environment.WebGL2RenderingContext);

    it("shows every cover on one wall, and leaves the frame open over it", () => {
        select("a");
        expect(lamps.show).toHaveBeenLastCalledWith(
            requests[0],
            expect.objectContaining({ w: 1366, h: 768, ratio: 1 }),
            true
        );
        select("b");
        expect(createLedWall).toHaveBeenCalledTimes(1);
        expect(lamps.show).toHaveBeenCalledTimes(2);
        expect(drawScreen).toHaveBeenLastCalledWith(
            expect.anything(),
            requests[1],
            false,
            768,
            true
        );
        expect(host.querySelectorAll("[data-lamps] canvas")).toHaveLength(1);
        act(() => root.render(<></>));
        expect(lamps.dispose).toHaveBeenCalledTimes(1);
    });

    it("asks for more detail only when it is another picture", () => {
        const url = "https://cyber.mypinata.cloud/ipfs/a?img-width=1280";
        act(() => root.render(<Screen src={url} />));
        finish(requests[0], 1280);
        jest.advanceTimersByTime(500);
        expect(requests).toHaveLength(1);
        select("b");
        jest.advanceTimersByTime(500);
        expect(requests[2].src).toContain("/ipfs/b?img-width=1280");
        expect(requests[2].crossOrigin).toBe("anonymous");
    });

    it("paints a cover flat when its site doesn't share the pixels", () => {
        const url = "https://example.com/cover.jpg";
        act(() => root.render(<Screen src={url} />));
        expect(requests[0].crossOrigin).toBe("anonymous");
        requests[0].dispatchEvent(new Event("error"));
        expect(requests[1].src).toBe(url);
        expect(requests[1].hasAttribute("crossorigin")).toBe(false);
        lamps.show.mockReturnValue(false);
        finish(requests[1]);
        expect(drawScreen).toHaveBeenLastCalledWith(
            expect.anything(),
            requests[1],
            false,
            768,
            false
        );
    });

    it("doesn't try again in a browser without WebGL", () => {
        jest.mocked(createLedWall).mockReturnValue(null);
        select("a");
        select("b");
        expect(createLedWall).toHaveBeenCalledTimes(1);
        expect(host.querySelector("[data-lamps] canvas")).toBeNull();
    });
});
