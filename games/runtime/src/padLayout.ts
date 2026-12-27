import {
    dpadSpare,
    gamepadBindings,
    PAD_BUTTONS,
    parseGamepad,
    type DeviceInput,
} from "./devices.ts";

/**
 * The player's own buttons. A game names its buttons once, in game.json,
 * and goes on using those names; this says which button of the controller
 * each one is on now. Two rows swap, so nothing is ever left without a
 * button. Reading (`bindDeviceControls`, `readPad`) and drawing
 * (`padGlyph`, hints, `data-control`) both pass through here, so a game
 * writes no code for it. Pure but for the one current layout. The screen
 * is padRemap.ts. See docs/games/controllers.md.
 */

/** Where the buttons that moved are now, by group ("" with none). */
export type PadLayout = Record<string, Record<string, string>>;

export interface PadRow {
    /** The button as game.json names it: what the row is known by. */
    button: string;
    /** What it does: every action on that button. */
    label: string;
    hold?: boolean;
    /** A line under it; `{button-a}` in it is drawn where that button is now. */
    note?: string;
    /** On every page: moving it moves it on all of them. */
    shared?: boolean;
    /** Shown, and stays where it is: a stick, or a button the game keeps. */
    fixed?: boolean;
    /** What a player runs with: the action `run`, on R2 or R1. */
    run?: boolean;
}
export interface PadGroup {
    /** The binding's `group`; "" in a game without groups. */
    id: string;
    label: string;
    rows: PadRow[];
    /** Buttons nothing uses here, which a row can move to. */
    free: string[];
}
/** A layout the game offers. One that moves nothing names its own. */
export interface PadPreset {
    label: string;
    layout: PadLayout;
}
/** The same, as a game writes it: the button for each action that moves. */
export interface PadPresetInput {
    label: string;
    buttons?: Record<string, string>;
}
export interface PadMap {
    groups: PadGroup[];
    presets: PadPreset[];
}

const own = (object: object, key: string) => Object.hasOwn(object, key);
const isButton = (name: unknown): name is string =>
    typeof name === "string" && PAD_BUTTONS.includes(name);
const groupId = (value: unknown) =>
    typeof value === "string" ? value.slice(0, 48) : "";
const text = (value: unknown, most = 48) =>
    typeof value === "string" ? value.trim().slice(0, most) : "";

/** "throughBall" is "Through ball". */
export function actionLabel(action: string): string {
    const words = String(action)
        .replace(/([a-z\d])([A-Z])/g, "$1 $2")
        .replace(/[-_]+/g, " ")
        .trim()
        .toLowerCase();
    return words ? words[0].toUpperCase() + words.slice(1) : "";
}

/**
 * What the screen shows for a game's `input`: a row for each button, with
 * everything it does, in the order game.json declares them. A page for each
 * `group`; an action without one is on all of them. Start and the d-pad's
 * page button are never in it, and a stick only when it has a `label`.
 */
export function padMap(
    input: DeviceInput,
    presets: readonly PadPresetInput[] = []
): PadMap {
    const entries = Object.entries(input ?? {}).filter(([, one]) => one);
    const spare = dpadSpare(input);
    const reserved = ["button-start", ...(spare ? ["dpad-down"] : [])];
    const names = new Map<string, string[]>();
    const kept = new Set(reserved);
    for (const [action, binding] of entries) {
        const all = gamepadBindings(binding).filter(parseGamepad);
        // Walking on a stick and the d-pad is the stick's.
        const walks = spare && all.some((name) => !isButton(name));
        const buttons = all.filter(
            (name) =>
                isButton(name) &&
                !reserved.includes(name) &&
                !(walks && name.startsWith("dpad-"))
        );
        const stick =
            text(binding.label) &&
            all.find((one) => !PAD_BUTTONS.includes(one));
        names.set(
            action,
            buttons.length || !stick
                ? buttons
                : [stick.replace(/^(left|right)-stick-.*/, "$1-stick")]
        );
        if (binding.fixed) for (const name of buttons) kept.add(name);
    }
    const ids = [
        ...new Set(
            entries
                .filter(([action]) => names.get(action)?.length)
                .map(([, binding]) => groupId(binding.group))
        ),
    ];
    const pages = ids.filter(Boolean);
    const groups = (pages.length ? pages : ids).map((id): PadGroup => {
        const rows = new Map<string, PadRow>();
        for (const [action, binding] of entries) {
            const group = groupId(binding.group);
            if (group && group !== id) continue;
            const label = text(binding.label) || actionLabel(action);
            // "With {finesse}" names an action; the row keeps its button.
            const note = text(binding.note, 120).replace(
                /\{(\w+)\}/g,
                (whole, other) =>
                    names.get(other)?.length
                        ? `{${names.get(other)?.[0]}}`
                        : whole
            );
            for (const button of names.get(action) ?? []) {
                const row = rows.get(button) ?? { button, label: "" };
                rows.set(button, row);
                if (!row.label.split(", ").includes(label))
                    row.label = text(
                        row.label ? `${row.label}, ${label}` : label,
                        96
                    );
                if (binding.hold) row.hold = true;
                if (note) row.note ??= note;
                if (!isButton(button) || kept.has(button)) row.fixed = true;
                else {
                    if (pages.length && !group) row.shared = true;
                    if (RUNS.test(action) && RUN_SIDES.includes(button))
                        row.run = true;
                }
            }
        }
        return {
            id,
            label: actionLabel(id),
            // What can't move comes last.
            rows: [...rows.values()].sort(
                (a, b) => Number(!!a.fixed) - Number(!!b.fixed)
            ),
            free: PAD_BUTTONS.filter(
                (name) => !kept.has(name) && !rows.has(name)
            ),
        };
    });
    // Sticks alone are nothing to change.
    const map: PadMap = {
        groups: groups.some((one) => one.rows.some((row) => !row.fixed))
            ? groups
            : [],
        presets: [],
    };
    for (const preset of presets) {
        let layout: PadLayout = {};
        for (const [action, to] of Object.entries(preset?.buttons ?? {})) {
            const from = own(input, action) && names.get(action)?.[0];
            if (!from) continue;
            const group = groupId(input[action].group);
            layout = swapButtons(
                map,
                layout,
                group || map.groups[0]?.id,
                padButtonNow(from, group, layout),
                to
            );
        }
        const label = text(preset?.label, 24);
        if (label) map.presets.push({ label, layout });
    }
    return map;
}

/**
 * The button a declared one is on now. Anything that isn't a button (a
 * stick, `dpad`) comes back as it is.
 */
export function padButtonNow(
    name: string,
    group = "",
    layout: PadLayout = current
): string {
    const moved = own(layout, group) ? layout[group] : undefined;
    return moved && own(moved, name) ? moved[name] : name;
}

const movable = (group: PadGroup) => [
    ...group.rows.filter((row) => !row.fixed).map((row) => row.button),
    ...group.free,
];
const sharedRows = (map: PadMap) =>
    (map.groups[0]?.rows ?? [])
        .filter((row) => row.shared)
        .map((row) => row.button);

/** The row now on a physical button: its declared name, or undefined. */
export const rowOn = (group: PadGroup, layout: PadLayout, button: string) =>
    movable(group).find(
        (name) => padButtonNow(name, group.id, layout) === button
    );

/**
 * The layout with what is on two physical buttons exchanged on a page, and
 * on every page when one of them is there on all. The same layout back when
 * either can't move.
 */
export function swapButtons(
    map: PadMap,
    layout: PadLayout,
    group: string,
    from: string,
    to: string
): PadLayout {
    const at = map.groups.find((one) => one.id === group);
    if (!at || from === to) return layout;
    const pair = [rowOn(at, layout, from), rowOn(at, layout, to)];
    if (!pair[0] || !pair[1]) return layout;
    const shared = sharedRows(map);
    const everywhere = pair.some((name) => shared.includes(name as string));
    const next = { ...layout };
    // Actions without a group are read by "".
    for (const id of everywhere
        ? [...map.groups.map((one) => one.id), ""]
        : [group]) {
        const moved: Record<string, string> = {};
        for (const name of movable(at)) {
            const now = padButtonNow(name, id, layout);
            const then = now === from ? to : now === to ? from : now;
            if (then !== name) moved[name] = then;
        }
        if (Object.keys(moved).length) next[id] = moved;
        else delete next[id];
    }
    return next;
}

const RUNS = /^(run|sprint)$/;
/** Where a game has it: under the right hand's trigger, or its bumper. */
export const RUN_SIDES = ["right-trigger", "right-bumper"];

/**
 * The row a player runs with, when it can go from one side to the other. A
 * map from an older build doesn't say which row that is; its label does.
 */
export function runRow(map: PadMap): string | undefined {
    const [first] = map.groups;
    const rows = (first?.rows ?? []).filter(
        (row) =>
            !row.fixed &&
            (row.shared || map.groups.length === 1) &&
            RUN_SIDES.includes(row.button)
    );
    const row =
        rows.find(({ run }) => run) ??
        rows.find(({ label }) => /^(run|sprint)\b/i.test(label));
    return RUN_SIDES.every((name) => row && movable(first).includes(name))
        ? row?.button
        : undefined;
}

/** The side running is on, or undefined where the player put it elsewhere. */
export function runSide(map: PadMap, layout: PadLayout): string | undefined {
    const name = runRow(map);
    const now = name && padButtonNow(name, map.groups[0].id, layout);
    return RUN_SIDES.find((side) => side === now);
}

/** The layout with running on that side, and what was there on the other. */
export function runOn(map: PadMap, layout: PadLayout, side: string) {
    const name = runRow(map);
    if (!name) return layout;
    const { id } = map.groups[0];
    return swapButtons(map, layout, id, padButtonNow(name, id, layout), side);
}

/**
 * The layouts a player chooses from: the game's own, by its name for it or
 * as "Default", then the others. The side running is on is a choice of its
 * own (`runOn`), so a layout that only moves that isn't one of them.
 */
export function padChoices(map: PadMap): PadPreset[] {
    const named = map.presets.some(({ layout }) => sameLayout(layout, {}));
    const choices: PadPreset[] = [];
    for (const one of named
        ? map.presets
        : [{ label: "Default", layout: {} }, ...map.presets])
        if (choiceOf(map, choices, one.layout) < 0) choices.push(one);
    return choices;
}

/** Which choice a layout is, on either side; -1 for the player's own. */
export function choiceOf(
    map: PadMap,
    choices: readonly PadPreset[],
    layout: PadLayout
): number {
    return choices.findIndex(
        (one) =>
            sameLayout(one.layout, layout) ||
            (!!runRow(map) &&
                RUN_SIDES.some((side) =>
                    sameLayout(runOn(map, one.layout, side), layout)
                ))
    );
}

/** Another choice, with running left on the side the player put it. */
export function chooseLayout(
    map: PadMap,
    choices: readonly PadPreset[],
    layout: PadLayout,
    choice: PadPreset
): PadLayout {
    const side = runSide(map, layout);
    const moved = !choices.some((one) => sameLayout(one.layout, layout));
    return side && moved ? runOn(map, choice.layout, side) : choice.layout;
}

export function sameLayout(a: PadLayout, b: PadLayout): boolean {
    const flat = (layout: PadLayout) =>
        Object.entries(layout)
            .flatMap(([group, moved]) =>
                Object.entries(moved)
                    .filter(([name, now]) => name !== now)
                    .map(([name, now]) => JSON.stringify([group, name, now]))
            )
            .sort()
            .join();
    return flat(a) === flat(b);
}

/**
 * A layout from storage or another window, or the part of it that still
 * holds: a page whose buttons don't pair up one to one goes back to the
 * game's own, and all of them do when they disagree on a shared button.
 * `map` keeps out buttons the game no longer lets move.
 */
export function cleanLayout(value: unknown, map?: PadMap): PadLayout {
    const layout: PadLayout = {};
    if (!value || typeof value !== "object") return layout;
    const shared = map ? sharedRows(map) : [];
    const ids = map?.groups.map((one) => one.id);
    if (shared.length) ids?.push("");
    const names = map ? map.groups[0] && movable(map.groups[0]) : PAD_BUTTONS;
    for (const [group, moved] of Object.entries(value).slice(0, 16)) {
        if (!moved || typeof moved !== "object") continue;
        if (ids && !ids.includes(group)) continue;
        const pairs = Object.entries(moved).filter(
            ([name, now]) => name !== now
        );
        const from = pairs.map(([name]) => name).sort();
        const to = pairs.map(([, now]) => now).sort();
        if (
            pairs.length &&
            from.every((name) => names?.includes(name)) &&
            from.join() === to.join()
        )
            layout[group] = Object.fromEntries(pairs) as Record<string, string>;
    }
    const agree = shared.every(
        (name) =>
            new Set(ids?.map((id) => padButtonNow(name, id, layout))).size === 1
    );
    return agree ? layout : {};
}

/** A map another window sent, cut to what the screen can show. */
export function cleanMap(value: any): PadMap | null {
    if (!Array.isArray(value?.groups)) return null;
    const groups: PadGroup[] = [];
    for (const group of value.groups.slice(0, 8)) {
        const seen = new Set<string>();
        const once = (name: unknown): name is string =>
            typeof name === "string" && !seen.has(name) && !!seen.add(name);
        const rows = (Array.isArray(group?.rows) ? group.rows : [])
            .filter(
                (row: any) =>
                    (isButton(row?.button) ||
                        /^(left|right)-stick$/.test(row?.button)) &&
                    once(row.button)
            )
            .map((row: any) => ({
                button: row.button,
                label: text(row.label, 96) || "Unnamed",
                ...(row.hold === true ? { hold: true } : {}),
                ...(text(row.note) ? { note: text(row.note, 160) } : {}),
                ...(row.shared === true ? { shared: true } : {}),
                ...(row.run === true ? { run: true } : {}),
                ...(row.fixed === true || !isButton(row.button)
                    ? { fixed: true }
                    : {}),
            }));
        const id = groupId(group?.id);
        if (!rows.length || groups.some((one) => one.id === id)) continue;
        groups.push({
            id,
            label: text(group.label, 24),
            rows,
            free: (Array.isArray(group.free) ? group.free : []).filter(
                (name: unknown) => isButton(name) && once(name)
            ),
        });
    }
    if (!groups.length) return null;
    const map: PadMap = { groups, presets: [] };
    for (const preset of Array.isArray(value.presets)
        ? value.presets.slice(0, 8)
        : [])
        if (text(preset?.label, 24))
            map.presets.push({
                label: text(preset.label, 24),
                layout: cleanLayout(preset.layout, map),
            });
    return map;
}

// ------------------------------------------------------ the layout in use

let current: PadLayout = {};
let version = 0;
const listeners = new Set<() => void>();

export const padLayout = (): PadLayout => current;
/** Changes with the layout: part of a key for anything drawn once. */
export const padLayoutVersion = () => version;

/** Puts a layout in use. Readers and pictures follow at once. */
export function setPadLayout(layout: PadLayout) {
    if (sameLayout(layout, current)) return;
    current = layout;
    version++;
    for (const listener of [...listeners]) {
        try {
            listener();
        } catch {
            // One listener's error must not stop the others.
        }
    }
}
export function onPadLayout(listener: () => void): () => void {
    listeners.add(listener);
    return () => void listeners.delete(listener);
}

/**
 * The button to draw for a name: where the player has put it. A menu's own
 * press and back stay where every menu has them, whatever a player moves:
 * name those `menu-select` and `menu-back`.
 */
export function drawnButton(name: string, group?: string): string {
    if (name === "menu-select") return "button-a";
    if (name === "menu-back") return "button-b";
    return padButtonNow(name, group);
}
