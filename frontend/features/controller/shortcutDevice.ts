import { useSyncExternalStore } from "react";
import {
    activePad,
    connectedPads,
    currentFamily,
    lastDevice,
    type PadFamily,
} from "../../../games/runtime/src/pad";

/**
 * What a shortcut's label is for right now: the keyboard, the controller in
 * the visitor's hands (its family), or null on a screen that is only touched.
 */
export type ShortcutDevice = "keyboard" | PadFamily | null;

const finePointer = () =>
    typeof window.matchMedia !== "function" ||
    window.matchMedia("(hover: hover) and (pointer: fine)").matches;

/** The device in use, for code that isn't drawing. */
export function shortcutDevice(): ShortcutDevice {
    const device = lastDevice();
    // A controller that was unplugged is in nobody's hands.
    if (device === "gamepad" && connectedPads().length) return currentFamily();
    // A laptop whose screen is touched still has its keys in front of it. A
    // phone has none, until one is pressed.
    return device === "keyboard" || device === "mouse" || finePointer()
        ? "keyboard"
        : null;
}

const listeners = new Set<() => void>();
let stop: (() => void) | undefined;

/** Tells the labels when the device changes. One watch for the whole page. */
function watch() {
    let last = shortcutDevice();
    const tell = () => {
        const next = shortcutDevice();
        if (next === last) return;
        last = next;
        [...listeners].forEach((listener) => listener());
    };
    // Keys and fingers come as events. A controller says nothing by itself:
    // it is looked at every frame, and only while there is one.
    let frame = 0;
    const look = () => {
        activePad();
        tell();
        frame = requestAnimationFrame(look);
    };
    const pads = () => {
        cancelAnimationFrame(frame);
        if (connectedPads().length) look();
        else tell();
    };
    const early = { capture: true, passive: true } as const;
    window.addEventListener("keydown", tell, early);
    window.addEventListener("pointerdown", tell, early);
    window.addEventListener("gamepadconnected", pads);
    window.addEventListener("gamepaddisconnected", pads);
    pads();
    return () => {
        cancelAnimationFrame(frame);
        window.removeEventListener("keydown", tell, early);
        window.removeEventListener("pointerdown", tell, early);
        window.removeEventListener("gamepadconnected", pads);
        window.removeEventListener("gamepaddisconnected", pads);
    };
}

export function subscribeShortcutDevice(listener: () => void) {
    listeners.add(listener);
    stop ??= watch();
    return () => {
        listeners.delete(listener);
        if (listeners.size) return;
        stop?.();
        stop = undefined;
    };
}

/**
 * The device a label is for, live. Null on the server too, so a phone never
 * sees a key flash by.
 */
export function useShortcutDevice(): ShortcutDevice {
    return useSyncExternalStore(
        subscribeShortcutDevice,
        shortcutDevice,
        () => null
    );
}
