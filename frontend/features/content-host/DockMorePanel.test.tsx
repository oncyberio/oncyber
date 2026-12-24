/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import {
    DockMoreAction,
    DockMoreBody,
    DockMoreCard,
    DockMoreClose,
    DockMoreGroup,
    DockMoreTop,
} from "./DockMorePanel";

let mockConnected = false;
jest.mock("@features/controller/usePadConnected", () => ({
    usePadConnected: () => mockConnected,
}));

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const close = jest.fn();
const render = () =>
    act(() =>
        root.render(
            <>
                <DockMoreClose onClose={close} />
                <DockMoreBody>
                    <DockMoreTop
                        close={close}
                        items={[
                            {
                                label: "Settings",
                                onClick: jest.fn(),
                            },
                        ]}
                    />
                    <DockMoreGroup name="In this game" tone="main">
                        <DockMoreAction label="Map" onClick={jest.fn()} />
                    </DockMoreGroup>
                    <DockMoreGroup name="Nothing">{false}</DockMoreGroup>
                </DockMoreBody>
            </>
        )
    );
const labels = () =>
    [...container.querySelectorAll(".more-panel-body button")].map((button) =>
        button.getAttribute("aria-label")
    );

beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    mockConnected = false;
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.clearAllMocks();
});

test("the cross closes the menu", () => {
    render();
    act(() =>
        container
            .querySelector<HTMLButtonElement>('[aria-label="Close options"]')
            .click()
    );
    expect(close).toHaveBeenCalledTimes(1);
});

test("a compartment carries its name, and an empty one is not drawn", () => {
    render();
    const groups = [...container.querySelectorAll('[role="group"]')];
    expect(groups).toHaveLength(1);
    expect(
        document.getElementById(groups[0].getAttribute("aria-labelledby"))
            .textContent
    ).toBe("In this game");
});

test("the controller and settings come before what a world adds", () => {
    render();
    expect(labels()).toEqual(["Settings", "Map"]);
    mockConnected = true;
    render();
    expect(labels()).toEqual(["Controller", "Settings", "Map"]);
});

test("a computer is offered the controller before one is plugged in", () => {
    (navigator as any).getGamepads = () => [null];
    window.matchMedia = jest.fn(() => ({ matches: true })) as any;
    render();
    expect(labels()).toEqual(["Controller", "Settings", "Map"]);
    delete (navigator as any).getGamepads;
    delete (window as any).matchMedia;
});

test("a count after a name stands apart from it", () => {
    act(() =>
        root.render(
            <DockMoreAction label="Users list · 12" onClick={jest.fn()} />
        )
    );
    const button = container.querySelector("button");
    expect(button.getAttribute("aria-label")).toBe("Users list · 12");
    expect(button.querySelector("small").textContent).toBe("12");
});

test("an item with a picture is a card that does the same", () => {
    const drawImage = jest.fn();
    jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
        drawImage,
    } as any);
    const image = { width: 64, height: 36 } as ImageBitmap;
    const onClick = jest.fn();
    act(() =>
        root.render(
            <DockMoreCard
                label="Park map"
                note="18 places"
                image={image}
                onClick={onClick}
            />
        )
    );
    const card = container.querySelector("button");
    expect(card.getAttribute("aria-label")).toBe("Park map");
    expect(card.textContent).toContain("18 places");
    expect(card.querySelector("canvas").width).toBe(64);
    expect(drawImage).toHaveBeenCalledWith(image, 0, 0);
    act(() => card.click());
    expect(onClick).toHaveBeenCalledTimes(1);
});
