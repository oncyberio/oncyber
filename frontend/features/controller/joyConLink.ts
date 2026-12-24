import type { PadMotion } from "../../../games/runtime/src/padMotion";
import {
    createMotion,
    JOY_CON_FILTERS,
    joyConHand,
    MOTION_REPORT,
    MOTION_SUBCOMMANDS,
    motionSample,
    subcommandReport,
    type Hand,
} from "./joyCon";

/**
 * The Joy-Cons' motion, over WebHID (Chrome and Edge on a computer). The
 * visitor allows each one once, in the browser's own prompt; later visits
 * open them again without asking. Owned by the page: a game asks for it
 * (padMotion.ts).
 */
interface HidDevice extends EventTarget {
    opened: boolean;
    vendorId: number;
    productId: number;
    open(): Promise<void>;
    sendReport(id: number, data: BufferSource): Promise<void>;
}
interface Held {
    device: HidDevice;
    stop(): void;
}

const hid = () =>
    typeof navigator === "undefined" ? undefined : (navigator as any).hid;
const held = new Map<Hand, Held>();
/** A new object each time the hands change, for React. */
let hands: readonly Hand[] = [];
let motion: PadMotion = {};
const changes = new Set<() => void>();
const readers = new Set<(motion: PadMotion) => void>();

function tell() {
    hands = [...held.keys()].sort();
    changes.forEach((listener) => listener());
}
function drop(device: unknown) {
    for (const [hand, one] of held)
        if (one.device === device) {
            one.stop();
            held.delete(hand);
            delete motion[hand];
            tell();
        }
}

async function use(device?: HidDevice) {
    const hand = device && joyConHand(device);
    if (!hand) return false;
    if (held.get(hand)?.device === device) return true;
    try {
        if (!device.opened) await device.open();
        let packet = 0;
        for (const command of MOTION_SUBCOMMANDS)
            await device.sendReport(1, subcommandReport(packet++, command));
    } catch {
        return false;
    }
    const hold = createMotion();
    let last = 0;
    const report = (event: any) => {
        if (event.reportId !== MOTION_REPORT || !readers.size) return;
        const sample = motionSample(event.data, hand);
        if (!sample) return;
        const now = event.timeStamp / 1000;
        motion = { ...motion, [hand]: hold.add(sample, now - last) };
        last = now;
        readers.forEach((reader) => reader(motion));
    };
    held.get(hand)?.stop();
    device.addEventListener("inputreport", report);
    held.set(hand, {
        device,
        stop: () => device.removeEventListener("inputreport", report),
    });
    tell();
    return true;
}

let watching = false;
function watch() {
    if (watching || !hid()) return;
    watching = true;
    hid().addEventListener("disconnect", (event: any) => drop(event.device));
    // One that slept and woke up again.
    hid().addEventListener("connect", () => void joyConLink.reopen());
}

export const joyConLink = {
    supported: () => !!hid(),
    /** Whose motion the page can read. */
    hands: () => hands,
    subscribe(listener: () => void) {
        changes.add(listener);
        return () => void changes.delete(listener);
    },
    /** Those allowed on an earlier visit, with no prompt. */
    async reopen() {
        if (!hid()) return;
        watch();
        try {
            const devices: HidDevice[] = await hid().getDevices();
            for (const device of devices) await use(device);
        } catch {
            // Not allowed here.
        }
    },
    /** The browser's prompt, for one of them. Call from a click. */
    async connect() {
        if (!hid()) return false;
        watch();
        try {
            const missing = JOY_CON_FILTERS.filter(
                (one) => !held.has(joyConHand(one)!)
            );
            const devices: HidDevice[] = await hid().requestDevice({
                filters: missing.length ? missing : JOY_CON_FILTERS,
            });
            return await use(devices[0]);
        } catch {
            return false;
        }
    },
    /** Each new reading, until the returned function is called. */
    read(reader: (motion: PadMotion) => void) {
        readers.add(reader);
        return () => void readers.delete(reader);
    },
};
