/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { drawScreen } from "./display";
import Screen from "./Screen";
import { LUNA_PHONE, LUNA_SCREEN, PHONE_COVER } from "./catalog";

it("projects the same Luna image as the HTML, including after rotation", () => {
    const media = Object.assign(new EventTarget(), { matches: true });
    const match = window.matchMedia;
    window.matchMedia = jest.fn(() => media as unknown as MediaQueryList);
    const requests: HTMLImageElement[] = [];
    jest.spyOn(window, "Image").mockImplementation(() => {
        const img = document.createElement("img");
        requests.push(img);
        return img;
    });
    const host = document.createElement("div");
    const root = createRoot(host);
    const environment = globalThis as any;
    const wasAct = environment.IS_REACT_ACT_ENVIRONMENT;
    environment.IS_REACT_ACT_ENVIRONMENT = true;
    try {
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
    } finally {
        act(() => root.unmount());
        environment.IS_REACT_ACT_ENVIRONMENT = wasAct;
        window.matchMedia = match;
        jest.restoreAllMocks();
    }
});

jest.mock("./display", () => ({
    ...jest.requireActual("./display"),
    drawScreen: jest.fn(() => true),
}));

it("ignores out-of-order covers and recovers from unavailable images and canvas", () => {
    const host = document.createElement("div");
    const root = createRoot(host);
    const requests: HTMLImageElement[] = [];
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
    const environment = globalThis as any;
    const wasAct = environment.IS_REACT_ACT_ENVIRONMENT;
    environment.IS_REACT_ACT_ENVIRONMENT = true;
    document.body.appendChild(host);
    jest.useFakeTimers();
    try {
        const finish = (img: HTMLImageElement) => {
            img.dispatchEvent(new Event("load"));
            jest.advanceTimersByTime(24);
        };
        act(() => root.render(<Screen src="/one" />));
        const first = requests[0];
        expect(host.querySelector(".poster img")?.getAttribute("src")).toBe(
            "/one"
        );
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
    } finally {
        act(() => root.unmount());
        host.remove();
        environment.IS_REACT_ACT_ENVIRONMENT = wasAct;
        jest.useRealTimers();
        jest.restoreAllMocks();
    }
});
