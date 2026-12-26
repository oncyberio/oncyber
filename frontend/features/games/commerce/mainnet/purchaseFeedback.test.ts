/** @jest-environment jsdom */
import {
    SOUND_STORAGE_KEY,
    soundStore,
} from "@features/games/contract/gameAudio";
import { playSound } from "@features/world-scripts/sounds";
import { purchaseFeedback } from "./purchaseFeedback";

jest.mock("@features/world-scripts/sounds", () => ({ playSound: jest.fn() }));

const vibrate = jest.fn();
const activation = { isActive: true };
beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(document, "hasFocus").mockReturnValue(true);
    activation.isActive = true;
    Object.defineProperties(navigator, {
        vibrate: { configurable: true, value: vibrate },
        userActivation: { configurable: true, value: activation },
    });
    soundStore().set({ muted: true, volume: 0.5 });
    soundStore().set({ muted: false });
});
afterEach(() => {
    jest.restoreAllMocks();
    localStorage.clear();
    Reflect.deleteProperty(navigator, "vibrate");
    Reflect.deleteProperty(navigator, "userActivation");
    Reflect.deleteProperty(window, "matchMedia");
});

test("a verified purchase uses the shared volume and one gentle pulse", () => {
    purchaseFeedback();
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledWith(12);
    expect(playSound).toHaveBeenCalledTimes(1);
    expect(playSound).toHaveBeenCalledWith("coin", 0.05);
});

test("the game mute and zero volume take effect immediately", () => {
    soundStore().set({ muted: true });
    purchaseFeedback();
    soundStore().set({ muted: false, volume: 0 });
    purchaseFeedback();
    expect(playSound).not.toHaveBeenCalled();
});

test("no sound for missing, malformed or stale preferences", () => {
    soundStore().set({ muted: false, volume: 1 });
    localStorage.clear();
    purchaseFeedback();
    for (const value of [
        "{",
        "{}",
        '{"muted":true,"volume":1}',
        '{"muted":false,"volume":0.25}',
    ]) {
        localStorage.setItem(SOUND_STORAGE_KEY, value);
        purchaseFeedback();
    }
    expect(playSound).not.toHaveBeenCalled();
});

test("never emits feedback for a background page or expired gesture", () => {
    activation.isActive = false;
    purchaseFeedback();
    activation.isActive = true;
    jest.spyOn(document, "hasFocus").mockReturnValue(false);
    purchaseFeedback();
    jest.spyOn(document, "hasFocus").mockReturnValue(true);
    jest.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    purchaseFeedback();
    expect(vibrate).not.toHaveBeenCalled();
    expect(playSound).not.toHaveBeenCalled();
});

test("reduced motion suppresses vibration", () => {
    Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: () => ({ matches: true }),
    });
    purchaseFeedback();
    expect(vibrate).not.toHaveBeenCalled();
    expect(playSound).toHaveBeenCalledTimes(1);
});

test("feedback cannot fail the purchase when hardware or storage is unavailable", () => {
    vibrate.mockImplementationOnce(() => {
        throw Error("unsupported");
    });
    jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
        throw Error("blocked");
    });
    expect(purchaseFeedback).not.toThrow();
    expect(playSound).not.toHaveBeenCalled();
});
