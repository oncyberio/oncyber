/** @jest-environment jsdom */
import "./menuVisitor.testSetup";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import ControllerHost from "@features/controller/ControllerHost";
import { pressStart } from "@features/controller/pagePad";
import { menuPlace } from "@features/oncyber-menu/menuPlace";
import {
    FramedWorldContext,
    worldDocument,
} from "@features/worlds/worldDocument";
import TourPanel from "@components/_3DExhibit-v2/ui/ControlPanel/Modes/Tour";
import VisitorMenu from "./VisitorMenu";

jest.mock("@features/worlds/worldDocument", () => ({
    ...jest.requireActual("@features/worlds/worldDocument"),
    worldDocument: jest.fn(() => null),
}));
jest.mock("@features/landing-carousel/components/Header", () => () => null);
jest.mock("@features/oncyber-menu/StartPlaces", () => () => null);
jest.mock("@features/party/partyLine", () => ({
    usePartyLine: () => null,
    returnWithParty: jest.fn(),
}));
const mockPush = jest.fn();
jest.mock("next/router", () => ({
    __esModule: true,
    default: jest.requireActual("next/router").default,
    useRouter: () => ({ push: mockPush }),
}));
jest.mock(
    "@components/_3DExhibit-v2/ui/ControlPanel/context/PanelProvider",
    () => ({
        usePanel: () => ({ currentTab: "", isModeMenuOpen: false }),
    })
);
jest.mock("@components/_3DExhibit-v2/three/constants", () => ({
    IS_MOBILE: false,
    APP_STATES: { EXPOSITION: "EXPOSITION" },
    CURRENT_STATE: "EXPOSITION",
}));
const mockStep = jest.fn();
jest.mock("@components/_3DExhibit-v2/hooks/useWorld", () => ({
    useWorld: () => ({ current: { setState: mockStep } }),
}));
jest.mock(
    "@components/_3DExhibit-v2/ui/ControlPanel/Modes/shared/ScreenshotBtn",
    () => () => null
);
jest.mock(
    "@components/_3DExhibit-v2/ui/ControlPanel/Modes/shared/ExtraBtn",
    () => () => null
);
jest.mock(
    "@components/_3DExhibit-v2/ui/ControlPanel/Modes/shared/ProfileBtn",
    () => () => null
);
jest.mock(
    "@components/_3DExhibit-v2/ui/ControlPanel/Modes/shared/styles",
    () => ({
        ControlPanelIcon: ({ children }) => children,
        PanelContainer: ({ children }) => children,
    })
);
jest.mock("@ui/components/IconButton", () => ({ IconButton: () => null }));
const exhibit = { id: "show1", info: { headline: "The exhibition" } };
const start = () =>
    document.querySelector<HTMLButtonElement>("[data-dock-action=menu]");
const next = () =>
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "ArrowRight" }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
    jest.useFakeTimers();
    const element = document.createElement("div");
    document.body.append(element);
    root = createRoot(element);
});
afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = "";
    jest.useRealTimers();
    jest.clearAllMocks();
});
test("an unsupported hangout can still open Start and go home without a world or tools", async () => {
    await act(async () =>
        root.render(
            <>
                <ControllerHost />
                <VisitorMenu
                    exhibit={{
                        ...exhibit,
                        info: { ...exhibit.info, room: "loft" },
                    }}
                    unavailable
                />
            </>
        )
    );
    expect(menuPlace()).toMatchObject({
        id: "show1",
        kind: "hangout",
        line: "3D unavailable",
        sound: false,
        tools: [],
    });
    expect(menuPlace().about).toBeUndefined();
    act(() => pressStart(document, 1100));
    const leave = document.querySelector<HTMLButtonElement>(
        "[data-menu-row=leave]"
    );
    act(() => leave.click());
    expect(mockPush).toHaveBeenCalledWith("/");
});
test("Start over a guided tour holds the current work while navigating, then continues", async () => {
    await act(async () =>
        root.render(
            <>
                <ControllerHost />
                <VisitorMenu exhibit={exhibit} />
                <TourPanel />
            </>
        )
    );
    expect(menuPlace()).toMatchObject({
        id: "show1",
        kind: "gallery",
        line: "Guided tour",
    });
    act(() => jest.advanceTimersByTime(5000));
    expect(mockStep).toHaveBeenCalledTimes(1);
    act(() => start().click());
    expect(document.querySelector("[data-oncyber-menu]")).not.toBeNull();
    act(() => {
        next();
        jest.advanceTimersByTime(5000);
    });
    expect(mockStep).toHaveBeenCalledTimes(1);
    act(() =>
        document
            .querySelector<HTMLButtonElement>("[data-menu-row=resume]")
            .click()
    );
    act(() => jest.advanceTimersByTime(5000));
    expect(mockStep).toHaveBeenCalledTimes(2);
    act(() => {
        next();
    });
    expect(mockStep).toHaveBeenCalledTimes(3);
    expect(mockStep).toHaveBeenLastCalledWith("EXPOSITION", { next: true });
});
test("a tour inside a frame leaves Start to its outer page", async () => {
    await act(async () =>
        root.render(
            <FramedWorldContext.Provider value={true}>
                <VisitorMenu exhibit={exhibit} />
            </FramedWorldContext.Provider>
        )
    );
    expect(start()).toBeNull();
    expect(menuPlace()).toBeNull();
});

test("the parent can hold a framed tour at the current work too", () => {
    let report: (kind: string, data: { open: boolean }) => void;
    const stop = jest.fn();
    (worldDocument as jest.Mock).mockReturnValueOnce({
        listen: (listener) => {
            report = listener;
            return stop;
        },
    });
    act(() => root.render(<TourPanel />));
    act(() => {
        report("menu-open", { open: true });
        next();
        jest.advanceTimersByTime(5000);
    });
    expect(mockStep).not.toHaveBeenCalled();
    act(() => {
        report("menu-open", { open: false });
        jest.advanceTimersByTime(5000);
    });
    expect(mockStep).toHaveBeenCalledTimes(1);
    act(() => root.render(null));
    expect(stop).toHaveBeenCalledTimes(1);
});
