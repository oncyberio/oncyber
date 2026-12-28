import { PAD_BUTTONS } from "./devices.ts";
import {
    drawnButton,
    onPadLayout,
    padButtonNow,
    padLayout,
    setPadLayout,
} from "./padLayout.ts";
import { padOf, padOwner, setPadPlayers } from "./players.ts";

/**
 * Controllers: what a game (or the Oncyber page) reads from a gamepad each
 * frame, which kind of pad it is, and which device the visitor used last.
 * The pure half (shapeStick, readPadState, padFamily, buttonLabel) needs no
 * DOM; readPad, lastDevice and onDeviceChange use the browser.
 * See docs/games/controllers.md.
 *
 * Button names are game.json's (`button-a`, `right-trigger`, `dpad-up`,
 * ...), in the standard mapping, so "button-a" is Cross on a PlayStation
 * pad and A on an Xbox pad. On Nintendo's, A sits on the right and is
 * still what confirms, so there "button-a" is A and "button-b" is B.
 */

export type PadButtonName = (typeof PAD_BUTTONS)[number];
export type PadFamily =
    | "playstation"
    | "xbox"
    /** A Switch Pro Controller. */
    | "switch"
    /** Two Joy-Cons, one in each hand. */
    | "joy-con"
    /** One Joy-Con, held sideways: one stick, four buttons, SL and SR. */
    | "joy-con-left"
    | "joy-con-right"
    | "generic";
export type InputDevice = "keyboard" | "mouse" | "touch" | "gamepad";

export interface Stick {
    x: number;
    y: number;
}
export interface PadButton {
    pressed: boolean;
    /** 0..1; triggers are analog. */
    value: number;
    /** Pressed since the last read. */
    down: boolean;
    /** Released since the last read. */
    up: boolean;
}
export interface PadReading {
    connected: boolean;
    family: PadFamily;
    /** Sticks read right and up as positive, with a radial dead zone. */
    left: Stick;
    right: Stick;
    /** The same sticks without a dead zone, for reading gestures. */
    leftRaw: Stick;
    rightRaw: Stick;
    leftTrigger: number;
    rightTrigger: number;
    buttons: Record<PadButtonName, PadButton>;
}
/** The part of a browser Gamepad the readers use. */
export interface RawPad {
    id?: string;
    mapping?: string;
    connected?: boolean;
    timestamp?: number;
    axes: ReadonlyArray<number>;
    buttons: ReadonlyArray<{ pressed: boolean; value?: number } | undefined>;
}

export const DEFAULT_DEAD_ZONE = 0.15;
/** Triggers rest a little above 0 on some pads. */
const TRIGGER_DEAD_ZONE = 0.04;

const round = (value: number) => Math.round(value * 1000) / 1000;

/**
 * A stick with a radial dead zone, rescaled so the edge of the dead zone
 * is 0 and full tilt is 1. `y` comes in as the browser reports it (down
 * positive) and goes out up positive.
 */
export function shapeStick(
    x: number,
    y: number,
    deadZone = DEFAULT_DEAD_ZONE
): Stick {
    x = Number.isFinite(x) ? x : 0;
    y = Number.isFinite(y) ? -y : 0;
    const length = Math.hypot(x, y);
    if (!(length > deadZone)) return { x: 0, y: 0 };
    const scale = Math.min(1, (length - deadZone) / (1 - deadZone)) / length;
    return { x: round(x * scale) || 0, y: round(y * scale) || 0 };
}

let invertLook = false;
/** The visitor's "Invert look" setting; the page tells the game. Off at first. */
export function setLookInverted(on: boolean) {
    invertLook = !!on;
}
export const lookInverted = () => invertLook;

/** How far off an axis a push may stray and still count as straight. */
const LOOK_STRAIGHT = 0.18;

/**
 * The right stick as a camera wants it. Takes a stick that reads right and
 * up as positive and returns the same: **up looks up**, so add `y` to the
 * camera's pitch. Small pushes turn slowly and the edge is quick, the same
 * in every direction; a sideways push doesn't drift up or down; and the
 * visitor's "Invert look" setting is applied. Multiply by a rate in
 * radians a second and the frame's seconds.
 */
export function lookStick(
    stick: { x: number; y: number },
    options: { invert?: boolean } = {}
): Stick {
    const x = Number.isFinite(stick.x) ? stick.x : 0;
    const y = Number.isFinite(stick.y) ? stick.y : 0;
    const length = Math.min(1, Math.hypot(x, y));
    if (!length) return { x: 0, y: 0 };
    const straighten = (value: number, other: number) => {
        const size = Math.abs(value),
            most = Math.abs(other);
        if (size >= most) return value;
        return (
            (Math.sign(value) * Math.max(0, size - most * LOOK_STRAIGHT)) /
            (1 - LOOK_STRAIGHT)
        );
    };
    const scale = Math.pow(length, 0.7);
    const up = options.invert ?? invertLook ? -1 : 1;
    return {
        x: round(straighten(x, y) * scale) || 0,
        y: round(straighten(y, x) * scale * up) || 0,
    };
}

const rawStick = (x: number, y: number): Stick => ({
    x: Number.isFinite(x) ? round(Math.max(-1, Math.min(1, x))) : 0,
    y: Number.isFinite(y) ? round(Math.max(-1, Math.min(1, -y))) || 0 : 0,
});

/** Which kind of pad, from the browser's `Gamepad.id`; the one in use without it. */
export function padFamily(
    id = typeof navigator === "undefined" ? "" : activePad()?.id ?? ""
): PadFamily {
    const text = id.toLowerCase();
    // Vendor ids: Sony 054c, Microsoft 045e, Nintendo 057e.
    // Xbox first: over Bluetooth it says "Xbox Wireless Controller", and a
    // PlayStation pad only "Wireless Controller".
    if (/045e|xbox|xinput|microsoft/.test(text)) return "xbox";
    // One Joy-Con is 2006 (left) or 2007 (right); the browser joins two
    // into one controller of its own, 200e.
    if (/057e\D+2006|joy-con \(l\)/.test(text)) return "joy-con-left";
    if (/057e\D+2007|joy-con \(r\)/.test(text)) return "joy-con-right";
    if (/057e\D+200e|joy-?con/.test(text)) return "joy-con";
    if (/057e|nintendo|pro controller/.test(text)) return "switch";
    if (
        /054c|dualsense|dualshock|playstation|sony|wireless controller/.test(
            text
        )
    )
        return "playstation";
    return "generic";
}

/** After `nintendoButtons`: A confirms. X and Y are where they are printed. */
const NINTENDO: Partial<Record<PadButtonName, string>> = {
    "button-a": "A",
    "button-b": "B",
    "button-x": "Y",
    "button-y": "X",
    "left-bumper": "L",
    "right-bumper": "R",
    "left-trigger": "ZL",
    "right-trigger": "ZR",
    "button-select": "−",
    "button-start": "+",
    "left-stick-press": "L stick",
    "right-stick-press": "R stick",
};
/** Held sideways, what is printed on a button is on its side: say where it is. */
const SIDEWAYS: Partial<Record<PadButtonName, string>> = {
    "button-a": "Right button",
    "button-b": "Bottom button",
    "button-x": "Left button",
    "button-y": "Top button",
    "left-bumper": "SL",
    "right-bumper": "SR",
    "left-stick-press": "Stick",
};
const LABELS: Record<PadFamily, Partial<Record<PadButtonName, string>>> = {
    playstation: {
        "button-a": "Cross",
        "button-b": "Circle",
        "button-x": "Square",
        "button-y": "Triangle",
        "left-bumper": "L1",
        "right-bumper": "R1",
        "left-trigger": "L2",
        "right-trigger": "R2",
        "button-select": "Create",
        "button-start": "Options",
        "left-stick-press": "L3",
        "right-stick-press": "R3",
    },
    xbox: {
        "button-a": "A",
        "button-b": "B",
        "button-x": "X",
        "button-y": "Y",
        "left-bumper": "LB",
        "right-bumper": "RB",
        "left-trigger": "LT",
        "right-trigger": "RT",
        "button-select": "View",
        "button-start": "Menu",
        "left-stick-press": "LS",
        "right-stick-press": "RS",
    },
    switch: NINTENDO,
    "joy-con": NINTENDO,
    "joy-con-left": {
        ...NINTENDO,
        ...SIDEWAYS,
        "button-select": "L",
        "button-start": "−",
    },
    "joy-con-right": { ...NINTENDO, ...SIDEWAYS, "button-select": "R" },
    generic: {
        "button-a": "A",
        "button-b": "B",
        "button-x": "X",
        "button-y": "Y",
        "left-bumper": "LB",
        "right-bumper": "RB",
        "left-trigger": "LT",
        "right-trigger": "RT",
        "button-select": "Select",
        "button-start": "Start",
        "left-stick-press": "LS",
        "right-stick-press": "RS",
    },
};
const DPAD: Record<string, string> = {
    "dpad-up": "D-pad up",
    "dpad-down": "D-pad down",
    "dpad-left": "D-pad left",
    "dpad-right": "D-pad right",
};

export interface DrawnButton {
    /** The binding's `group`, in a game that has them. */
    group?: string;
    /** The button itself, not where the player has moved it. */
    exact?: boolean;
}
/**
 * What the button is called on this kind of pad: "Cross", "A", "R2". The
 * name is game.json's; a player who moved it reads the one they press.
 */
export function buttonLabel(
    name: PadButtonName | string,
    family: PadFamily = currentFamily(),
    { group, exact }: DrawnButton = {}
): string {
    if (!exact) name = drawnButton(name, group);
    return LABELS[family][name as PadButtonName] ?? DPAD[name] ?? String(name);
}

const emptyButtons = () =>
    Object.fromEntries(
        PAD_BUTTONS.map((name) => [
            name,
            { pressed: false, value: 0, down: false, up: false },
        ])
    ) as Record<PadButtonName, PadButton>;

export const NO_PAD: Readonly<PadReading> = Object.freeze({
    connected: false,
    family: "generic",
    left: { x: 0, y: 0 },
    right: { x: 0, y: 0 },
    leftRaw: { x: 0, y: 0 },
    rightRaw: { x: 0, y: 0 },
    leftTrigger: 0,
    rightTrigger: 0,
    buttons: emptyButtons(),
}) as PadReading;

const trigger = (value: number) =>
    value > TRIGGER_DEAD_ZONE
        ? round((value - TRIGGER_DEAD_ZONE) / (1 - TRIGGER_DEAD_ZONE))
        : 0;

/**
 * One pad's state. `previous` is the last reading of the same pad, for
 * `down` and `up`; pass undefined on the first read.
 */
export function readPadState(
    pad: RawPad | null | undefined,
    previous?: PadReading,
    deadZone = DEFAULT_DEAD_ZONE
): PadReading {
    if (!pad || pad.connected === false) {
        const buttons = emptyButtons();
        if (previous)
            for (const name of PAD_BUTTONS)
                buttons[name].up = previous.buttons[name].pressed;
        return { ...NO_PAD, buttons };
    }
    const buttons = emptyButtons();
    PAD_BUTTONS.forEach((name, index) => {
        const raw = pad.buttons[index];
        let value = raw ? Number(raw.value ?? (raw.pressed ? 1 : 0)) : 0;
        if (!Number.isFinite(value)) value = 0;
        const pressed = !!raw?.pressed;
        const was = previous?.buttons[name].pressed ?? false;
        buttons[name] = {
            pressed,
            value: round(Math.max(0, Math.min(1, value))),
            down: pressed && !was,
            up: !pressed && was,
        };
    });
    const a = pad.axes;
    return {
        connected: true,
        family: padFamily(pad.id),
        left: shapeStick(a[0] ?? 0, a[1] ?? 0, deadZone),
        right: shapeStick(a[2] ?? 0, a[3] ?? 0, deadZone),
        leftRaw: rawStick(a[0] ?? 0, a[1] ?? 0),
        rightRaw: rawStick(a[2] ?? 0, a[3] ?? 0),
        leftTrigger: trigger(buttons["left-trigger"].value),
        rightTrigger: trigger(buttons["right-trigger"].value),
        buttons,
    };
}

/**
 * A reading by the names the game declared, wherever the player has put
 * them: `right-trigger` is what they shoot with, on whichever button that
 * is now. `readPad` has done this already; use it on `readPad({ exact:
 * true })` for a game whose groups have buttons of their own.
 */
export function remapReading(reading: PadReading, group = ""): PadReading {
    if (!Object.hasOwn(padLayout(), group)) return reading;
    const buttons = Object.fromEntries(
        PAD_BUTTONS.map((name) => [
            name,
            reading.buttons[padButtonNow(name, group) as PadButtonName],
        ])
    ) as Record<PadButtonName, PadButton>;
    return {
        ...reading,
        buttons,
        leftTrigger: trigger(buttons["left-trigger"].value),
        rightTrigger: trigger(buttons["right-trigger"].value),
    };
}

/** True when the pad is being touched: a button or a stick past the dead zone. */
export function padActive(pad: RawPad, deadZone = 0.35): boolean {
    for (const button of pad.buttons)
        if (button?.pressed || (button?.value ?? 0) > 0.2) return true;
    for (let i = 0; i + 1 < pad.axes.length && i < 4; i += 2)
        if (Math.hypot(pad.axes[i], pad.axes[i + 1]) > deadZone) return true;
    return false;
}

// ------------------------------------------------------------- browser

const hasPads = () =>
    typeof navigator !== "undefined" &&
    typeof (navigator as any).getGamepads === "function";

/**
 * On a Nintendo pad A is on the right and B at the bottom, and A confirms.
 * Browsers number buttons by place, so there the two change places, and
 * `button-a` is A for the page and every game.
 */
export function nintendoButtons<T extends RawPad>(pad: T): T {
    if (!/^(switch|joy-con)/.test(padFamily(pad.id ?? ""))) return pad;
    const [bottom, right, ...rest] = pad.buttons;
    const { id, mapping, connected, timestamp, axes } = pad;
    const { index, vibrationActuator, hapticActuators } = pad as any;
    // A browser's pad can't be copied with a spread: its fields are getters.
    return {
        id,
        mapping,
        connected,
        timestamp,
        axes,
        index,
        vibrationActuator,
        hapticActuators,
        buttons: [right, bottom, ...rest],
    } as unknown as T;
}

/** Every connected pad, or none where the browser or the frame refuses. */
export function connectedPads(): RawPad[] {
    if (!hasPads()) return [];
    try {
        return Array.from(
            (navigator as any).getGamepads() as ArrayLike<RawPad | null>
        )
            .filter((pad): pad is RawPad => !!pad && pad.connected !== false)
            .map(nintendoButtons);
    } catch {
        return [];
    }
}

let lastPadIndex = -1;
/**
 * The pad the visitor is using: the one touched last, else the first.
 * Rumble goes to this one. With the member id of someone playing beside
 * them (players.ts), that person's own.
 */
export function activePad(
    player = ""
): (RawPad & { index?: number }) | undefined {
    const all = connectedPads() as Array<RawPad & { index?: number }>;
    if (player) {
        const index = padOf(player);
        return index < 0
            ? undefined
            : all.find((pad, i) => (pad.index ?? i) === index);
    }
    const pads = all.filter((pad, i) => padOwner(pad.index ?? i) === "");
    if (!pads.length) return undefined;
    for (const pad of pads)
        if (padActive(pad)) {
            lastPadIndex = pad.index ?? pads.indexOf(pad);
            noteDevice("gamepad");
        }
    return pads.find((pad, i) => (pad.index ?? i) === lastPadIndex) ?? pads[0];
}

const previousReadings = new Map<string, PadReading>();
/**
 * The visitor's pad now, read once a frame. `down` and `up` compare with
 * the previous call, so call it once per frame from one place. Buttons are
 * the player's own (`remapReading`); `exact` gives them as they are on the
 * controller, for a menu. `player` reads the pad of someone playing beside
 * the visitor, by their member id.
 */
export function readPad(
    options: {
        deadZone?: number;
        group?: string;
        exact?: boolean;
        player?: string;
    } = {}
): PadReading {
    const player = options.player ?? "";
    const reading = readPadState(
        activePad(player),
        previousReadings.get(player),
        options.deadZone
    );
    previousReadings.set(player, reading);
    return options.exact ? reading : remapReading(reading, options.group);
}

/** The pad family in use, "generic" with none. `player` as in `readPad`. */
export function currentFamily(player = ""): PadFamily {
    return padFamily(player ? activePad(player)?.id ?? "" : undefined);
}

let device: InputDevice = "keyboard";
const listeners = new Set<(device: InputDevice) => void>();
let watching = false;
let watchFrame = 0;
/** Notices a pad even when nothing calls readPad. Runs only with listeners. */
function pollDevice() {
    if (!listeners.size) {
        watchFrame = 0;
        return;
    }
    activePad();
    watchFrame = requestAnimationFrame(pollDevice);
}

// A touch on the host's relayed pad is outside the game document, so the
// game's ordinary pointerdown listener cannot see that device change.
export function noteTouchInput() {
    noteDevice("touch");
}

function noteDevice(next: InputDevice) {
    if (next === device) return;
    device = next;
    tellDevice();
}
function tellDevice() {
    for (const listener of [...listeners]) {
        try {
            listener(device);
        } catch {
            // One listener's error must not stop the others.
        }
    }
}

function watch() {
    if (watching || typeof window === "undefined") return;
    watching = true;
    // Pictures of buttons are drawn again when the player moves one.
    onPadLayout(tellDevice);
    // A phone starts with a finger, before anything is touched.
    if (
        device === "keyboard" &&
        typeof matchMedia === "function" &&
        matchMedia("(pointer: coarse)").matches
    )
        device = "touch";
    const opts = { capture: true, passive: true } as const;
    window.addEventListener(
        "keydown",
        (event: KeyboardEvent) => {
            // A page can turn a controller's press into a key press for its
            // own panels. The controller is still what the visitor holds.
            if (
                event.isTrusted ||
                !connectedPads().some((pad) => padActive(pad))
            )
                noteDevice("keyboard");
        },
        opts
    );
    window.addEventListener(
        "pointerdown",
        (event: PointerEvent) =>
            noteDevice(event.pointerType === "touch" ? "touch" : "mouse"),
        opts
    );
    // After multi-touch on the parent pad a tap in the game iframe can
    // arrive as a touch click without a pointerdown. Leave keyboard and
    // controller activation of the same menu items alone.
    window.addEventListener(
        "click",
        (event) => {
            if ("pointerType" in event && event.pointerType === "touch")
                noteTouchInput();
        },
        opts
    );
    window.addEventListener(
        "pointermove",
        (event: PointerEvent) => {
            if (
                event.pointerType === "mouse" &&
                (event.movementX || event.movementY)
            )
                noteDevice("mouse");
        },
        opts
    );
}

/** The device the visitor used last. */
export function lastDevice(): InputDevice {
    watch();
    return device;
}

/**
 * Calls `listener` each time the visitor switches device, or moves a button
 * to another: draw prompts again. Returns an unsubscribe.
 */
export function onDeviceChange(
    listener: (device: InputDevice) => void
): () => void {
    watch();
    listeners.add(listener);
    if (!watchFrame && typeof requestAnimationFrame === "function")
        watchFrame = requestAnimationFrame(pollDevice);
    return () => void listeners.delete(listener);
}

/** For tests: forget what was read and the device used. */
export function resetPadState() {
    previousReadings.clear();
    setPadPlayers([]);
    lastPadIndex = -1;
    device = "keyboard";
    invertLook = false;
    setPadLayout({});
}

export { bindPadMenu } from "./padMenu.ts";
