/**
 * Devices: what a game's declared input bindings mean on a phone and on a
 * gamepad. Pure functions, no DOM: `deviceControls.ts` turns them into
 * on-screen controls and gamepad polling, and `pnpm games:check` uses the
 * same functions to drive and judge them. See docs/games/devices.md.
 */

export const DEVICES = ["desktop", "phone", "gamepad"] as const;
export type Device = (typeof DEVICES)[number];

/** The part of a session the device layer writes to. `RuntimeSession` is one. */
export interface InputSink {
    phase?: string;
    /** True while the page has paused the game's input (keys.ts); devices send nothing then. */
    inputPaused?: boolean;
    /** `player`: someone else on this computer (players.ts); absent for the visitor. */
    action(action: string, value?: number, player?: string): void;
    delta?(action: string, value: number): void;
    clearInput?(): void;
}
export interface DeviceBinding {
    keyboard?: string[];
    touch?: string;
    gamepad?: string | string[];
    /** Rumble when a controller presses this action: a name from rumble.ts, such as "jump" or "hit". */
    haptic?: string;
    /** On a controller, milliseconds the button must stay down first (padHold.ts); `true` is one second. */
    hold?: number | boolean;
    /** What the player reads where buttons are changed; the action's name in words without it. */
    label?: string;
    /** Its page there, for a part of the game with its own buttons: "attack", "defence". On every page without it. */
    group?: string;
    /** A line under it there. `{sprint}` is drawn as the button Sprint is on. */
    note?: string;
    /** Shown there, and can't be moved. */
    fixed?: boolean;
}
export type DeviceInput = Record<string, DeviceBinding>;

/** Actions a slip of the thumb shouldn't do: they end what you were in. */
export const leavesOnPress = (action: string) =>
    /^(leave|exit|quit|forfeit|resign|giveUp|surrender)(?![a-z])/.test(action);

/**
 * A touch binding the runtime draws:
 * `stick-up|down|left|right` (0..1), `stick-x|y` (-1..1, up and right
 * positive), `button` or `button:Label`. Any other string names a control
 * the game's own UI page provides through the UI bridge.
 */
export type TouchControl =
    | { kind: "stick"; axis: "x" | "y"; sign: -1 | 0 | 1 }
    | { kind: "button"; label: string };

const STICK: Record<string, { axis: "x" | "y"; sign: -1 | 0 | 1 }> = {
    "stick-up": { axis: "y", sign: 1 },
    "stick-down": { axis: "y", sign: -1 },
    "stick-left": { axis: "x", sign: -1 },
    "stick-right": { axis: "x", sign: 1 },
    "stick-x": { axis: "x", sign: 0 },
    "stick-y": { axis: "y", sign: 0 },
};

export function parseTouch(binding: unknown, action = ""): TouchControl | null {
    if (typeof binding !== "string") return null;
    if (Object.hasOwn(STICK, binding))
        return { kind: "stick", ...STICK[binding] };
    if (binding === "button")
        return { kind: "button", label: labelFor(action) };
    if (binding.startsWith("button:")) {
        const label = binding.slice(7).trim().slice(0, 12);
        return { kind: "button", label: label || labelFor(action) };
    }
    return null;
}
const labelFor = (action: string) =>
    action ? action[0].toUpperCase() + action.slice(1, 12) : "";

/** True for an action whose name tells a player nothing: "b", "action2". */
export const actionUnnamed = (action: string) =>
    /\d$/.test(action) || action.replace(/[^a-z]/gi, "").length < 3;

/** True for a pause or menu of the game's own: on a controller that is Start. */
export const actionPauses = (action: string) =>
    /^(toggle|open)?(pause|menu|options|settings)(game|menu)?$/i.test(action);

/** The standard gamepad mapping. Stick axes read up and right as positive. */
export type GamepadSource =
    | { kind: "button"; index: number }
    | { kind: "axis"; index: number; sign: -1 | 0 | 1; invert: boolean };

export const PAD_BUTTONS = [
    "button-a",
    "button-b",
    "button-x",
    "button-y",
    "left-bumper",
    "right-bumper",
    "left-trigger",
    "right-trigger",
    "button-select",
    "button-start",
    "left-stick-press",
    "right-stick-press",
    "dpad-up",
    "dpad-down",
    "dpad-left",
    "dpad-right",
];
const PAD_STICKS: Record<string, number> = { left: 0, right: 2 };

export function parseGamepad(binding: unknown): GamepadSource | null {
    if (typeof binding !== "string") return null;
    const button = PAD_BUTTONS.indexOf(binding);
    if (button >= 0) return { kind: "button", index: button };
    const match = /^(left|right)-stick-(up|down|left|right|x|y)$/.exec(binding);
    if (!match) return null;
    const vertical = ["up", "down", "y"].includes(match[2]);
    const sign =
        match[2] === "up" || match[2] === "right"
            ? 1
            : match[2] === "down" || match[2] === "left"
            ? -1
            : 0;
    // Gamepad axes report down as positive; actions read up as positive.
    return {
        kind: "axis",
        index: PAD_STICKS[match[1]] + (vertical ? 1 : 0),
        sign,
        invert: vertical,
    };
}
export const gamepadBindings = (binding: DeviceBinding | undefined): string[] =>
    binding?.gamepad === undefined
        ? []
        : Array.isArray(binding.gamepad)
        ? binding.gamepad
        : [binding.gamepad];

export interface TouchLayout {
    stick: Array<{ action: string; axis: "x" | "y"; sign: -1 | 0 | 1 }>;
    buttons: Array<{ action: string; label: string }>;
    /** Actions whose touch binding is the game's own UI page's business. */
    custom: string[];
}
/** The on-screen controls a manifest's `input` asks for, in declared order. */
export function touchLayout(input: DeviceInput): TouchLayout {
    const layout: TouchLayout = { stick: [], buttons: [], custom: [] };
    for (const [action, binding] of Object.entries(input ?? {})) {
        if (binding?.touch === undefined) continue;
        const control = parseTouch(binding.touch, action);
        if (!control) layout.custom.push(action);
        else if (control.kind === "stick")
            layout.stick.push({
                action,
                axis: control.axis,
                sign: control.sign,
            });
        else layout.buttons.push({ action, label: control.label });
    }
    return layout;
}

const round = (value: number) => Math.round(value * 1000) / 1000;
const directed = (value: number, sign: -1 | 0 | 1) =>
    round(sign === 0 ? value : Math.max(0, value * sign));

/** Stick deflection (x right, y up, each -1..1) as action values. */
export function stickValues(
    stick: TouchLayout["stick"],
    x: number,
    y: number
): Record<string, number> {
    const length = Math.hypot(x, y);
    if (length > 1) {
        x /= length;
        y /= length;
    }
    const values: Record<string, number> = {};
    for (const part of stick)
        values[part.action] = directed(part.axis === "x" ? x : y, part.sign);
    return values;
}

export interface PadState {
    buttons: ReadonlyArray<{ pressed: boolean; value?: number } | undefined>;
    axes: ReadonlyArray<number>;
}
export type GamepadMap = Array<{ action: string; sources: GamepadSource[] }>;

const DPAD = /^dpad-/;
const onStick = (names: readonly string[]) =>
    names.some((name) => /-stick-(?!press)/.test(name));

/**
 * D-pad down steps onto the page's bottom panel, so it is the page's while
 * no action needs it: every action on it has a stick too, as walking has
 * the left one. The other three directions are free for a game to use.
 */
export function dpadSpare(input: DeviceInput): boolean {
    return Object.values(input ?? {}).every((binding) => {
        const names = gamepadBindings(binding).filter(parseGamepad);
        return !names.includes("dpad-down") || onStick(names);
    });
}

/**
 * `spare`: the page has d-pad down (`dpadSpare`). Walking then answers to
 * its stick alone; an action with only the d-pad keeps its direction.
 */
export function gamepadMap(
    input: DeviceInput,
    spare = false,
    /** Where the player has put a button (padLayout.ts). */
    now: (name: string, group?: string) => string = (name) => name
): GamepadMap {
    const map: GamepadMap = [];
    for (const [action, binding] of Object.entries(input ?? {})) {
        const names = gamepadBindings(binding);
        const sources = names
            .filter((name) => !spare || !DPAD.test(name) || !onStick(names))
            .map((name) => parseGamepad(now(name, binding?.group)))
            .filter((s): s is GamepadSource => s !== null);
        if (sources.length) map.push({ action, sources });
    }
    return map;
}

/**
 * Action values from one pad. With several bindings, the strongest wins.
 * Sticks have a radial dead zone and rescale so that full tilt is 1.
 */
export function readGamepad(
    map: GamepadMap,
    pad: PadState,
    deadZone = 0.2
): Record<string, number> {
    const sticks = [0, 2].map((first) => {
        const x = pad.axes[first] ?? 0,
            y = pad.axes[first + 1] ?? 0,
            length = Math.hypot(x, y);
        if (!(length > deadZone)) return [0, 0];
        const scale =
            Math.min(1, (length - deadZone) / (1 - deadZone)) / length;
        return [x * scale, y * scale];
    });
    const values: Record<string, number> = {};
    for (const { action, sources } of map) {
        let value = 0;
        for (const source of sources) {
            let next: number;
            if (source.kind === "button") {
                const button = pad.buttons[source.index];
                next = button?.pressed ? 1 : 0;
            } else {
                const raw = sticks[source.index >> 1][source.index & 1];
                next = directed(source.invert ? -raw : raw, source.sign);
            }
            if (Math.abs(next) > Math.abs(value)) value = next;
        }
        values[action] = value;
    }
    return values;
}

export interface DeviceFinding {
    code: string;
    message: string;
}

/**
 * What a game.json says about devices, and what is missing. Findings are
 * labels: only a failed run on a claimed device blocks a release.
 */
export function describeDevices(
    gameJson: {
        devices?: unknown;
        runtime?: { input?: DeviceInput };
        party?: unknown;
    },
    scenarioActions: string[] = []
) {
    const findings: DeviceFinding[] = [];
    const declared: Device[] = [];
    if (gameJson.devices === undefined)
        findings.push({
            code: "DEVICES_UNDECLARED",
            message:
                'game.json has no "devices"; add the ones the game supports: desktop, phone, gamepad',
        });
    else if (!Array.isArray(gameJson.devices) || !gameJson.devices.length)
        findings.push({
            code: "DEVICES_INVALID",
            message: '"devices" must be a list such as ["desktop", "phone"]',
        });
    else
        for (const device of gameJson.devices) {
            if (!(DEVICES as readonly unknown[]).includes(device))
                findings.push({
                    code: "DEVICES_INVALID",
                    message: `unknown device ${JSON.stringify(
                        device
                    )}; use desktop, phone or gamepad`,
                });
            else if (!declared.includes(device as Device))
                declared.push(device as Device);
        }
    const input = gameJson.runtime?.input ?? {};
    const layout = touchLayout(input);
    const pad = gamepadMap(input);
    for (const [action, binding] of Object.entries(input))
        for (const name of gamepadBindings(binding))
            if (!parseGamepad(name))
                findings.push({
                    code: "GAMEPAD_BINDING_UNKNOWN",
                    message: `${action}: gamepad binding "${name}" is not a standard control`,
                });
    // Advice, never a failed check: a game from before controllers still
    // publishes as it is (docs/games/controllers.md).
    if (!declared.includes("gamepad"))
        findings.push({
            code: "CONTROLLER_MISSING",
            message:
                "no controller support claimed. Run `npx oncyber controller` for a layout that fits this kind of game, confirm the buttons with the game's developer, then `npx oncyber controller --write`",
        });
    else {
        const without = Object.entries(input)
            .filter(
                ([action, binding]) =>
                    binding?.keyboard?.length &&
                    !gamepadBindings(binding).some(parseGamepad) &&
                    !actionPauses(action) &&
                    !/^turn(left|right)$/i.test(action)
            )
            .map(([action]) => action);
        if (without.length)
            findings.push({
                code: "CONTROLLER_PARTIAL",
                message: `${without.join(
                    ", "
                )}: on the keyboard but not on a controller. \`npx oncyber controller\` suggests buttons; ask the game's developer about any it is unsure of`,
            });
    }
    const start = Object.entries(input)
        .filter(([, binding]) =>
            gamepadBindings(binding).includes("button-start")
        )
        .map(([action]) => action);
    if (start.length)
        findings.push({
            code: "CONTROLLER_START",
            message: `${start.join(
                ", "
            )}: Start opens Oncyber's menu and pauses, in every game. Take it off this action: the menu and the pause come with the page, and the game's own actions go in it (connectGameMenu)`,
        });
    // A pause or menu of the game's own, on some other button.
    const pauses = Object.entries(input)
        .filter(
            ([action, binding]) =>
                actionPauses(action) &&
                gamepadBindings(binding).some(
                    (name) => name !== "button-start" && parseGamepad(name)
                )
        )
        .map(([action]) => action);
    if (pauses.length)
        findings.push({
            code: "CONTROLLER_PAUSE",
            message: `${pauses.join(
                ", "
            )}: players press Start for this, and the page already answers it: it opens the menu and pauses. Leave the action on the keyboard only`,
        });
    const tapped = Object.entries(input)
        .filter(
            ([action, binding]) =>
                leavesOnPress(action) &&
                gamepadBindings(binding).some(parseGamepad) &&
                binding?.hold === undefined
        )
        .map(([action]) => action);
    if (tapped.length)
        findings.push({
            code: "CONTROLLER_LEAVE",
            message: `${tapped.join(
                ", "
            )}: one tap on a controller leaves. Add "hold": 1000 beside its button in game.json, so it takes a second and the button's border shows it`,
        });
    const unnamed = Object.entries(input)
        .filter(
            ([action, binding]) =>
                !binding?.label &&
                actionUnnamed(action) &&
                gamepadBindings(binding).some((name) =>
                    PAD_BUTTONS.includes(name)
                )
        )
        .map(([action]) => action);
    if (declared.includes("gamepad") && unnamed.length)
        findings.push({
            code: "CONTROLLER_NAMES",
            message: `${unnamed.join(
                ", "
            )}: players can move every button, and would read this name. Add "label" beside the button in game.json, in words: "Short pass"`,
        });
    // Two people with a controller each (docs/games/controllers.md).
    const party = gameJson.party as {
        local?: unknown;
        solo?: unknown;
        formats?: Array<{ id?: unknown; sizes?: unknown }>;
    } | null;
    const together =
        Array.isArray(party?.formats) &&
        party.formats.some(
            (one) =>
                one?.id !== party.solo &&
                Array.isArray(one?.sizes) &&
                one.sizes.includes(2)
        );
    if (declared.includes("gamepad") && together && party.local === undefined)
        findings.push({
            code: "CONTROLLER_TOGETHER",
            message:
                'two can play this, but not on one computer. Ask the game\'s developer; if they want it, read each player with context.player(id) and add "local": 2 to "party" in game.json',
        });
    const touchable = new Set([
        ...layout.stick.map((s) => s.action),
        ...layout.buttons.map((b) => b.action),
    ]);
    const padded = new Set(pad.map((p) => p.action));
    const used = scenarioActions.filter((action) =>
        Object.hasOwn(input, action)
    );
    const missing = (have: Set<string>) => [
        ...new Set(used.filter((action) => !have.has(action))),
    ];
    if (declared.includes("phone") && missing(touchable).length)
        findings.push({
            code: "PHONE_ACTIONS_UNREACHABLE",
            message: `the scenario uses ${missing(touchable).join(
                ", "
            )} with no stick or button binding`,
        });
    if (declared.includes("gamepad") && missing(padded).length)
        findings.push({
            code: "GAMEPAD_ACTIONS_UNREACHABLE",
            message: `the scenario uses ${missing(padded).join(
                ", "
            )} with no gamepad binding`,
        });
    if (layout.custom.length) {
        // Said with each binding, so the reader can tell a drag on the view
        // (which a host binds itself, and the starter's does) from a typo.
        const named = layout.custom
            .slice(0, 6)
            .map(
                (action) =>
                    `${action}: "${String(input[action]?.touch).slice(0, 24)}"`
            );
        findings.push({
            code: "TOUCH_CUSTOM",
            message: `${
                layout.custom.length
            } action(s) have a touch binding the runtime draws no control for (${named.join(
                ", "
            )}${
                layout.custom.length > 6 ? ", ..." : ""
            }). Nothing to do when the game's host binds it itself, as the starter's src/host.js does for a drag on the view; the check does not try these, so try them on a phone`,
        });
    }
    return {
        declared,
        findings,
        touch: layout,
        gamepad: pad.map((p) => p.action),
    };
}

/** Source lines that read touch or gamepad events themselves. */
export const DEVICE_CODE =
    /\b(?:touchstart|touchmove|touchend|touchcancel|ontouch(?:start|move|end)|getGamepads|gamepadconnected|gamepaddisconnected)\b|\bpointerType\b|\bnew\s+Touch(?:Event)?\b/;
export function scanDeviceCode(
    files: Array<{ path: string; text: string }>
): DeviceFinding[] {
    const findings: DeviceFinding[] = [];
    for (const file of files) {
        const lines = file.text.split("\n");
        const hits = lines.flatMap((line, index) =>
            DEVICE_CODE.test(line) ? [index + 1] : []
        );
        if (hits.length)
            findings.push({
                code: "DEVICE_CODE",
                message: `${file.path}:${
                    hits[0]
                } reads touch or gamepad input directly (${hits.length} line${
                    hits.length > 1 ? "s" : ""
                }); declare a binding in game.json instead`,
            });
    }
    return findings;
}

/** `<kbd>E</kbd>`, or "Press Space": a key written into the interface. */
const FIXED_KEY =
    /<kbd\b[^>]*>\s*(?:[A-Z0-9]|Space|Shift|Tab|Ctrl|Alt|[←↑→↓])\s*<\/kbd>|\b[Pp]ress\s+(?:the\s+)?(?:[A-Z]|Space|SPACE|Shift)\b(?!\w)/;

/**
 * Advice on what a controller player sees and feels, read from the source:
 * buttons that name an action the game doesn't have, keys written into the
 * interface, and a camera that takes the right stick as it comes. Never a
 * failed check. See docs/games/controllers.md.
 */
export function scanControls(
    files: Array<{ path: string; text: string }>,
    input: DeviceInput = {}
): DeviceFinding[] {
    const findings: DeviceFinding[] = [];
    const unknown = new Map<string, string>();
    const fixed: string[] = [];
    let ties = false,
        stickLook = "",
        shaped = false,
        raw = "",
        motors = "";
    for (const { path, text } of files) {
        if (
            !motors &&
            /\b(?:vibrationActuator|hapticActuators)\b|\.playEffect\(/.test(
                text
            )
        )
            motors = path;
        if (/\bbindUiControls\b/.test(text)) ties = true;
        if (/\blookStick\b/.test(text)) shaped = true;
        if (/\bgetGamepads\b/.test(text)) raw ||= path;
        for (const [, names] of text.matchAll(
            /\bdata-control=(?:"|')([\w\s-]+)(?:"|')/g
        ))
            for (const name of names.split(/\s+/).filter(Boolean))
                if (!Object.hasOwn(input, name) && !unknown.has(name))
                    unknown.set(name, path);
        text.split("\n").forEach((line, index) => {
            if (FIXED_KEY.test(line)) fixed.push(`${path}:${index + 1}`);
            if (!stickLook && /\binput\.lookY\b/.test(line))
                stickLook = `${path}:${index + 1}`;
        });
    }
    for (const [name, path] of unknown)
        findings.push({
            code: "UI_CONTROL_UNKNOWN",
            message: `${path}: data-control="${name}" names no action in game.json, so no key or button presses it`,
        });
    if (motors)
        findings.push({
            code: "CONTROLLER_RUMBLE_RAW",
            message: `${motors} drives the controller's motors itself, past the SDK's limit, so a lost stop can leave the pad vibrating. Use rumble() or rumblePattern() from @oncyber/game-runtime/rumble: every effect ends, and a pad that vibrates too long rests`,
        });
    const pads = Object.values(input).flatMap(gamepadBindings);
    if (!pads.length) return findings;
    if (fixed.length)
        findings.push({
            code: "UI_KEY_FIXED",
            message: `${fixed[0]}${
                fixed.length > 1 ? ` and ${fixed.length - 1} more` : ""
            } shows a key that stays the same with a controller in hand. Put data-control="<action>" on the button${
                ties ? "" : " and call bindUiControls"
            }: it shows the right key or button and is pressed by it`,
        });
    if (stickLook && !shaped && pads.some((name) => /^right-stick/.test(name)))
        findings.push({
            code: "CONTROLLER_LOOK",
            message: `${stickLook} turns the camera with the stick as it comes. Pass it through lookStick: up looks up, and the visitor's Invert look setting applies`,
        });
    if (raw)
        findings.push({
            code: "CONTROLLER_RAW",
            message: `${raw} reads the controller itself, so a player who moved a button presses the wrong one there. Read it with readPad() from @oncyber/game-runtime/pad`,
        });
    return findings;
}
