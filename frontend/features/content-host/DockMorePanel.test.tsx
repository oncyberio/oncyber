/** @jest-environment jsdom */
import "./menuVisitor.testSetup";
import React, { act } from "react";
import NativeVisitorPanel from "./NativeVisitorPanel";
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

test.each(["world", "lobby"])(
    "More follows the height of the %s until it closes",
    (where) => {
        const dockClass = "experience-dock";
        const host =
            where === "world"
                ? { "data-experience-chrome": "" }
                : { id: "lobby-controls" };
        const original = window.ResizeObserver;
        const observe = jest.fn();
        const disconnect = jest.fn();
        let resize: (height: number) => void;
        window.ResizeObserver = class {
            constructor(callback: ResizeObserverCallback) {
                resize = (height) =>
                    callback(
                        [{ contentRect: { height } } as ResizeObserverEntry],
                        this
                    );
            }
            observe = observe;
            unobserve = jest.fn();
            disconnect = disconnect;
        };
        try {
            act(() =>
                root.render(
                    <>
                        <div className={dockClass} />
                        <section>
                            <DockMoreClose onClose={close} />
                        </section>
                    </>
                )
            );
            expect(observe).toHaveBeenCalledWith(container.firstElementChild);
            const panel = container.querySelector("section");
            for (const height of [40, 50, 42.5]) {
                resize(height);
                expect(panel.style.getPropertyValue("--more-dock-height")).toBe(
                    `${height}px`
                );
            }
            // Settings in games has an extra display:contents wrapper.
            act(() =>
                root.render(
                    <div {...host}>
                        <div className={dockClass} />
                        <div style={{ display: "contents" }}>
                            <NativeVisitorPanel
                                title="Settings"
                                onClose={close}
                            >
                                Graphics
                            </NativeVisitorPanel>
                        </div>
                    </div>
                )
            );
            expect(disconnect).toHaveBeenCalledTimes(1);
            expect(observe).toHaveBeenLastCalledWith(
                container.querySelector(`.${dockClass}`)
            );
            resize(45.5);
            expect(
                container
                    .querySelector("section")
                    .style.getPropertyValue("--more-dock-height")
            ).toBe("45.5px");
            act(() => root.render(null));
            expect(disconnect).toHaveBeenCalledTimes(2);
        } finally {
            window.ResizeObserver = original;
        }
    }
);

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

test.each([true, false])(
    "setup is available before connecting a pad (fine pointer %s)",
    (fine) => {
        (navigator as any).getGamepads = () => [null];
        window.matchMedia = jest.fn(() => ({ matches: fine })) as any;
        render();
        expect(labels()).toEqual(["Controller", "Settings", "Map"]);
        delete (navigator as any).getGamepads;
        delete (window as any).matchMedia;
    }
);

test("a count after a name stands apart from it", () => {
    act(() =>
        root.render(<DockMoreAction label="People · 12" onClick={jest.fn()} />)
    );
    const button = container.querySelector("button");
    expect(button.getAttribute("aria-label")).toBe("People · 12");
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
