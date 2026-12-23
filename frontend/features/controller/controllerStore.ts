import {
    hapticsEnabled,
    setHapticsEnabled,
} from "../../../games/runtime/src/rumble";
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
export { hapticsEnabled as controllerVibration };
