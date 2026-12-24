/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import {
    DockMoreAction,
    DockMoreBar,
    DockMoreBody,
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
                <DockMoreBar onClose={close} />
                <DockMoreBody>
                    <DockMoreTop
                        close={close}
                        items={[
                            {
                                icon: "settings",
                                label: "Settings",
                                onClick: jest.fn(),
                            },
                        ]}
                    />
                    <DockMoreGroup name="In this game" tone="main">
                        <DockMoreAction
                            icon="map"
                            label="Map"
                            onClick={jest.fn()}
                        />
                    </DockMoreGroup>
                    <DockMoreGroup name="Nothing">{false}</DockMoreGroup>
                </DockMoreBody>
            </>
        )
    );
const labels = () =>
    [...container.querySelectorAll(".more-actions button")].map((button) =>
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

test("the bar names the menu and closes it", () => {
    render();
    expect(container.querySelector("h2").textContent).toBe("Menu");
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

test("a controller that is plugged in comes first, drawn", () => {
    render();
    expect(labels()).toEqual(["Settings", "Map"]);
    expect(container.querySelector(".more-pad")).toBeNull();
    mockConnected = true;
    render();
    expect(labels()).toEqual(["Controller", "Settings", "Map"]);
    expect(container.querySelector(".more-pad svg")).not.toBeNull();
});
