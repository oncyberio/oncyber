/** @jest-environment jsdom */
import { playArrival } from "./travelHaptics";
import {
    resetRumbleState,
    rumble,
    rumblePattern,
    rumbleState,
} from "../../../games/runtime/src/rumble";

const pad = {
    id: "test",
    index: 0,
    connected: true,
    axes: [] as number[],
    buttons: [],
    vibrationActuator: { playEffect: jest.fn(), reset: jest.fn() },
};
const { playEffect, reset } = pad.vibrationActuator;
const original = Object.getOwnPropertyDescriptor(navigator, "getGamepads");

beforeEach(() => {
    jest.useFakeTimers();
    Object.defineProperty(navigator, "getGamepads", {
        configurable: true,
        value: () => [pad],
    });
    jest.spyOn(document, "hasFocus").mockReturnValue(false);
    jest.clearAllMocks();
});
afterEach(() => {
    resetRumbleState();
    if (original) Object.defineProperty(navigator, "getGamepads", original);
    else Reflect.deleteProperty(navigator, "getGamepads");
    jest.restoreAllMocks();
    jest.useRealTimers();
});

test.each(["blur", "gamepaddisconnected"])(
    "%s stops a running pattern immediately",
    (type) => {
        rumblePattern([{ at: 0, strong: 1, ms: 200 }], { loop: 100 });
        jest.advanceTimersByTime(10);
        expect(playEffect).toHaveBeenCalledTimes(1);
        window.dispatchEvent(Object.assign(new Event(type), { gamepad: pad }));
        expect(reset).toHaveBeenCalled();
        expect(rumbleState({ pad })).toBe("still");
        if (type === "blur") {
            // A background window can still run a game's frame loop.
            void rumble("goal");
            rumblePattern([{ at: 200, strong: 1 }]);
            window.dispatchEvent(new Event("focus"));
        } else void rumble("goal", { pad: { ...pad, connected: false } });
        jest.advanceTimersByTime(1000);
        expect(playEffect).toHaveBeenCalledTimes(1);
        void rumble("tap");
        expect(playEffect).toHaveBeenCalledTimes(2);
    }
);

test("a pulse-only pad receives an explicit stop even without reset", () => {
    const pulse = jest.fn();
    const legacy = {
        ...pad,
        vibrationActuator: undefined,
        hapticActuators: [{ pulse }],
    };
    void rumble("goal", { pad: legacy });
    expect(pulse).toHaveBeenCalledWith(0.9, 320);
    window.dispatchEvent(new Event("blur"));
    expect(pulse).toHaveBeenLastCalledWith(0, 0);
});

test("a disposed game cannot start another arrival pulse", () => {
    const visit = new AbortController();
    playArrival(visit.signal);
    expect(playEffect).toHaveBeenCalledTimes(1);
    visit.abort();
    jest.advanceTimersByTime(1000);
    playArrival(visit.signal);
    expect(playEffect).toHaveBeenCalledTimes(1);
});
