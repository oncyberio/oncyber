import type {
    PadEffects,
    TriggerFeel,
} from "../../../games/runtime/src/padEffects";

/**
 * The PlayStation 5 pad's output report: trigger feel and light bar. Pure
 * bytes, no browser. The motors are left out on purpose (their flags stay
 * 0), so the standard Gamepad rumble keeps working beside this.
 */
export const DUALSENSE_FILTERS = [
    { vendorId: 0x054c, productId: 0x0ce6, usagePage: 1, usage: 5 },
    { vendorId: 0x054c, productId: 0x0df2, usagePage: 1, usage: 5 },
];

const ZONES = 10;
const zone = (value: number) => Math.round(value * (ZONES - 1));
/** 1..8 as the three bits the pad takes. */
const force = (value: number) => Math.max(0, Math.round(value * 8) - 1);

/** One trigger's 11 bytes. */
export function triggerBytes(feel: TriggerFeel): Uint8Array {
    const bytes = new Uint8Array(11);
    if (feel.kind === "off" || !(feel.strength ?? 1)) {
        bytes[0] = 0x05;
        return bytes;
    }
    if (feel.kind === "click") {
        const from = Math.min(7, Math.max(2, zone(feel.from ?? 0.3)));
        const to = Math.min(8, Math.max(from + 1, zone(feel.to ?? 0.6)));
        const zones = (1 << from) | (1 << to);
        bytes.set([0x25, zones & 255, zones >> 8, force(feel.strength ?? 0.7)]);
        return bytes;
    }
    let active = 0,
        forces = 0;
    for (let i = zone(feel.from ?? 0); i < ZONES; i++) {
        active |= 1 << i;
        forces |= force(feel.strength ?? 0.5) << (3 * i);
    }
    bytes[0] = feel.kind === "resist" ? 0x21 : 0x26;
    bytes[1] = active & 255;
    bytes[2] = active >> 8;
    for (let i = 0; i < 4; i++) bytes[3 + i] = (forces >>> (8 * i)) & 255;
    if (feel.kind === "shake") bytes[9] = feel.hz ?? 30;
    return bytes;
}

function crc32(bytes: Iterable<number>) {
    let crc = 0xffffffff;
    for (const byte of bytes) {
        crc ^= byte;
        for (let i = 0; i < 8; i++)
            crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
}

/** The report to send for these effects, by cable or Bluetooth. */
export function dualsenseReport(effects: PadEffects, bluetooth: boolean) {
    const body = new Uint8Array(47);
    if (effects.right) {
        body[0] |= 0x04;
        body.set(triggerBytes(effects.right), 10);
    }
    if (effects.left) {
        body[0] |= 0x08;
        body.set(triggerBytes(effects.left), 21);
    }
    if (effects.light) {
        body[1] |= 0x04;
        // Takes the light over from the pad's own start-up fade.
        body[38] |= 0x02;
        body[41] = 0x02;
        const color = parseInt(effects.light.slice(1), 16);
        body.set([color >> 16, (color >> 8) & 255, color & 255], 44);
    }
    if (!bluetooth) return { id: 0x02, data: body };
    const data = new Uint8Array(77);
    data[0] = 0x02;
    data.set(body, 1);
    const crc = crc32([0xa2, 0x31, ...data.subarray(0, 73)]);
    for (let i = 0; i < 4; i++) data[73 + i] = (crc >>> (8 * i)) & 255;
    return { id: 0x31, data };
}
