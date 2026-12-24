/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { drawScreen } from "./display";
import Screen from "./Screen";
import { LUNA_PHONE, LUNA_SCREEN, PHONE_COVER } from "./catalog";

jest.mock("./display", () => ({
    ...jest.requireActual("./display"),
    drawScreen: jest.fn(() => true),
}));

const host = document.createElement("div");
const environment = globalThis as any;
const wasAct = environment.IS_REACT_ACT_ENVIRONMENT;
const match = window.matchMedia;
const connection = Object.getOwnPropertyDescriptor(navigator, "connection");
const requests: HTMLImageElement[] = [];
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
    requests.length = 0;
    root = createRoot(host);
    document.body.appendChild(host);
    environment.IS_REACT_ACT_ENVIRONMENT = true;
    jest.useFakeTimers();
    jest.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(
        1366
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

it("projects the same Luna image as the HTML, including after rotation", () => {
    const media = Object.assign(new EventTarget(), { matches: true });
    window.matchMedia = jest.fn(() => media as unknown as MediaQueryList);
    act(() => root.render(<Screen src={LUNA_SCREEN} luna />));
    const source = host.querySelector("picture source");
    expect(source?.getAttribute("media")).toBe(PHONE_COVER);
    expect(source?.getAttribute("srcset")).toBe(LUNA_PHONE);
    expect(requests.map((img) => img.getAttribute("src"))).toEqual([
        LUNA_PHONE,
    ]);
    media.matches = false;
    act(() => {
        media.dispatchEvent(new Event("change"));
    });
    expect(requests[0].onload).toBeNull();
    expect(requests[1].getAttribute("src")).toBe(LUNA_SCREEN);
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
        768
    );
    jest.advanceTimersByTime(500);
    const wide = requests[4];
    finish(wide, 1600);
    expect(drawScreen).toHaveBeenLastCalledWith(
        expect.anything(),
        wide,
        false,
        768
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
        768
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
