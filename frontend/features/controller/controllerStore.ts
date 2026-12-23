import {
    hapticsEnabled,
    setHapticsEnabled,
} from "../../../games/runtime/src/rumble";
import { lookInverted, setLookInverted } from "../../../games/runtime/src/pad";
import { padHardware } from "./padHardware";

/** The Controller panel's state: whether it is open, and the visitor's choice. */
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
let open = false;

export function subscribeControllerSettings(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
}
export const controllerPanelOpen = () => open;
export function setControllerPanelOpen(next: boolean) {
    if (open === next) return;
    open = next;
    tell();
}
export function setControllerVibration(on: boolean) {
    setHapticsEnabled(on);
    if (!on) void padHardware.reset();
    tell();
}
const INVERT_KEY = "oncyber:look-inverted";
/** Read once the page is up: the server knows no choice. */
export function restoreControllerSettings() {
    try {
        setLookInverted(localStorage.getItem(INVERT_KEY) === "on");
    } catch {
        // Private browsing: the usual way round.
    }
    tell();
}
export function setControllerInvertLook(on: boolean) {
    setLookInverted(on);
    try {
        localStorage.setItem(INVERT_KEY, on ? "on" : "off");
    } catch {
        // Kept for this visit.
    }
    tell();
}
export {
    hapticsEnabled as controllerVibration,
    lookInverted as controllerInvertLook,
};
