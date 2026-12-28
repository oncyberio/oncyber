import {
    dpadSpare,
    gamepadBindings,
    PAD_BUTTONS,
    parseGamepad,
    type DeviceInput,
} from "./devices.ts";
import { holdLength } from "./padHold.ts";
import { actionLabel } from "./padLayout.ts";

/**
 * Everything a player can do in a game and what does it, from the `input` in
 * its game.json: the keys, the controller's buttons and a finger's drag. The
 * page lists it under Controls in the Start menu (padLink.ts sends it), so a
 * game that names its actions well needs no screen of its own for this. Pure.
 * See docs/games/controllers.md.
 */

export interface ControlRow {
    /** What it does, in the player's words. */
    label: string;
    /** The actions behind it: "{sprint}" in a note is the row with "sprint". */
    actions: string[];
    /** As `KeyboardEvent.code` writes them: "KeyW", "Space". */
    keys: string[];
    /** As game.json names them; walking on a stick is "left-stick". */
    buttons: string[];
    /** What a finger does, where the screen has no button for it. */
    touch?: "stick" | "drag";
    /** The button stays down first. */
    hold?: boolean;
    /** A line under it. */
    note?: string;
}
export interface ControlGroup {
    /** The binding's `group`; "" for what works everywhere. */
    id: string;
    label: string;
    rows: ControlRow[];
}

const MOST_ROWS = 40;
const text = (value: unknown, most: number) =>
    typeof value === "string" ? value.trim().slice(0, most) : "";
const add = <T>(list: T[], items: readonly T[]) => {
    for (const item of items) if (!list.includes(item)) list.push(item);
};
const list = (value: unknown) =>
    (Array.isArray(value) ? value : value == null ? [] : [value]).filter(
        (one): one is string => typeof one === "string" && !!one
    );

/**
 * The rows, in the order game.json has them: what works everywhere first,
 * then each `group`. Actions with the same `label` are one row, so four that
 * say "Walk" show as one.
 */
export function controlsOf(input: DeviceInput): ControlGroup[] {
    const entries = Object.entries(input ?? {}).filter(([, one]) => one);
    const spare = dpadSpare(input);
    const groups = new Map<string, ControlGroup>();
    for (const [action, binding] of entries) {
        const names = gamepadBindings(binding).filter(parseGamepad);
        const stick = names.some((name) => !PAD_BUTTONS.includes(name));
        const buttons = names
            // Walking on a stick and the d-pad is the stick's.
            .filter((name) => !(spare && stick && name.startsWith("dpad-")))
            .map((name) =>
                name.replace(/^(left|right)-stick-(?!press).*/, "$1-stick")
            );
        const keys = list(binding.keyboard);
        const touch = /^stick-/.test(binding.touch ?? "")
            ? ("stick" as const)
            : binding.touch === "drag"
            ? ("drag" as const)
            : undefined;
        if (!keys.length && !buttons.length && !touch) continue;
        const id = text(binding.group, 48);
        const group = groups.get(id) ?? {
            id,
            label: actionLabel(id),
            rows: [],
        };
        groups.set(id, group);
        const label = text(binding.label, 48) || actionLabel(action);
        let row = group.rows.find((one) => one.label === label);
        if (!row) {
            row = { label, actions: [], keys: [], buttons: [] };
            group.rows.push(row);
        }
        row.actions.push(action);
        add(row.keys, keys);
        add(row.buttons, buttons);
        if (touch) row.touch ??= touch;
        if (holdLength(binding.hold)) row.hold = true;
        const note = text(binding.note, 120);
        if (note) row.note ??= note;
    }
    return [...groups.values()].sort((a, b) => Number(!!a.id) - Number(!!b.id));
}

/** A list another window sent, cut to what a page can show. */
export function cleanControls(value: unknown): ControlGroup[] | null {
    if (!Array.isArray(value)) return null;
    let left = MOST_ROWS;
    const groups = value.slice(0, 12).map((group): ControlGroup => {
        const rows = (Array.isArray(group?.rows) ? group.rows : [])
            .slice(0, left)
            .map((row: any): ControlRow => {
                const names = (value: unknown, most: number) =>
                    list(value)
                        .slice(0, most)
                        .map((one) => one.slice(0, 32));
                const { touch } = row ?? {};
                const note = text(row?.note, 120);
                return {
                    label: text(row?.label, 48),
                    actions: names(row?.actions, 12),
                    keys: names(row?.keys, 12),
                    buttons: names(row?.buttons, 8).filter(
                        (name) =>
                            PAD_BUTTONS.includes(name) ||
                            name === "left-stick" ||
                            name === "right-stick"
                    ),
                    ...(touch === "stick" || touch === "drag" ? { touch } : {}),
                    ...(row?.hold === true ? { hold: true } : {}),
                    ...(note ? { note } : {}),
                };
            })
            .filter(
                (row: ControlRow) =>
                    row.label &&
                    (row.keys.length || row.buttons.length || row.touch)
            );
        left -= rows.length;
        return {
            id: text(group?.id, 48),
            label: text(group?.label, 48),
            rows,
        };
    });
    const said = groups.filter(({ rows }) => rows.length);
    return said.length ? said : null;
}
