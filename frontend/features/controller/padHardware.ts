import {
    leaseTriggers,
    type PadEffects,
    type ShakeLease,
} from "../../../games/runtime/src/padEffects";
import {
    hapticsActive,
    hapticsEnabled,
} from "../../../games/runtime/src/rumble";
import { DUALSENSE_FILTERS, dualsenseReport } from "./dualsense";

/**
 * The PlayStation 5 pad over WebHID (Chrome and Edge on a computer). The
 * visitor picks it once in the browser's own prompt; the browser remembers
 * that, and later visits open it again without asking. Owned by the page:
 * games ask through it (padEffects.ts).
 */
type HidDevice = {
    opened: boolean;
    vendorId: number;
    productId: number;
    collections: Array<{ outputReports?: Array<{ reportId?: number }> }>;
    open(): Promise<void>;
    sendReport(id: number, data: BufferSource): Promise<void>;
};

const OFF: PadEffects = { left: { kind: "off" }, right: { kind: "off" } };
const hid = () =>
    typeof navigator === "undefined" ? undefined : (navigator as any).hid;
const isDualsense = (device: HidDevice) =>
    DUALSENSE_FILTERS.some(
        (one) =>
            one.vendorId === device.vendorId &&
            one.productId === device.productId
    );

let device: HidDevice | undefined;
/** Trigger shakes end by themselves (leaseTriggers): their timers. */
let lease: ShakeLease = {};
const shakeTimers: Partial<
    Record<"left" | "right", ReturnType<typeof setTimeout>>
> = {};
function watchShakes() {
    for (const side of ["left", "right"] as const) {
        if (shakeTimers[side]) clearTimeout(shakeTimers[side]);
        shakeTimers[side] = undefined;
        const held = lease[side];
        if (!held) continue;
        const endsAt = held.endsAt;
        shakeTimers[side] = setTimeout(() => {
            shakeTimers[side] = undefined;
            if (lease[side]?.endsAt === endsAt)
                void send({ [side]: { kind: "off" } });
        }, Math.max(0, endsAt - Date.now()));
    }
}
let sending: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

async function use(next?: HidDevice) {
    if (!next) return false;
    try {
        if (!next.opened) await next.open();
        device = next;
        changed();
        return true;
    } catch {
        return false;
    }
}

let watching = false;
function watch() {
    if (watching || !hid()) return;
    watching = true;
    hid().addEventListener("disconnect", (event: any) => {
        if (event.device !== device) return;
        device = undefined;
        lease = {};
        watchShakes();
        changed();
    });
    hid().addEventListener("connect", () => void padHardware.reopen());
}

export const padHardware = {
    supported: () => !!hid(),
    connected: () => !!device,
    subscribe(listener: () => void) {
        listeners.add(listener);
        return () => void listeners.delete(listener);
    },
    /** A pad allowed on an earlier visit, with no prompt. */
    async reopen() {
        if (!hid()) return false;
        watch();
        if (device) return true;
        try {
            const devices: HidDevice[] = await hid().getDevices();
            return await use(devices.find(isDualsense));
        } catch {
            return false;
        }
    },
    /** The browser's prompt. Call from a click or a pad press on a button. */
    async connect() {
        if (!hid()) return false;
        watch();
        try {
            const devices: HidDevice[] = await hid().requestDevice({
                filters: DUALSENSE_FILTERS,
            });
            return await use(devices.find(isDualsense));
        } catch {
            return false;
        }
    },
    play(effects: PadEffects) {
        if (!device || !Object.keys(effects).length) return Promise.resolve();
        if (
            !hapticsActive() &&
            (effects.left?.kind === "shake" || effects.right?.kind === "shake")
        )
            return Promise.resolve();
        const leased = leaseTriggers(lease, effects, Date.now());
        lease = leased.lease;
        watchShakes();
        return send(leased.effects);
    },
    reset() {
        return padHardware.play(OFF);
    },
};

function send(effects: PadEffects) {
    const pad = device;
    if (!pad) return Promise.resolve();
    // Vibration off means still triggers too; the light may stay.
    const allowed = hapticsEnabled()
        ? effects
        : { ...OFF, ...(effects.light ? { light: effects.light } : {}) };
    const bluetooth = !pad.collections.some((collection) =>
        collection.outputReports?.some((report) => report.reportId === 0x02)
    );
    const { id, data } = dualsenseReport(allowed, bluetooth);
    sending = sending
        .then(() => pad.sendReport(id, data))
        .catch(() => undefined);
    return sending;
}

/** Ends what trembles; a steady trigger feel stays as the game set it. */
function stopShakes() {
    const still: PadEffects = {};
    for (const side of ["left", "right"] as const)
        if (lease[side]) still[side] = { kind: "off" };
    void padHardware.play(still);
}

// Leaving the page lets go of the triggers, hiding it ends their shakes.
if (typeof window !== "undefined" && typeof document !== "undefined") {
    window.addEventListener("pagehide", () => void padHardware.reset());
    window.addEventListener("blur", stopShakes);
    window.addEventListener("gamepaddisconnected", stopShakes);
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") stopShakes();
    });
}
