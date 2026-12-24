/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { drawScreen } from "./display";
import Screen from "./Screen";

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
