import { currentFamily, lastDevice, onDeviceChange } from "./pad.ts";
import { padGlyph } from "./padGlyphs.ts";
import { holdGlyph } from "./padHold.ts";
import { padLayoutVersion } from "./padLayout.ts";

/**
 * The buttons that work now, on screen while the player holds a
 * controller: `✕ Fire  ○ Leave`. Tell it the buttons each time what the
 * player can do changes (a mini game opens, a seat is taken); it draws the
 * pictures of the pad in hand and hides itself for a keyboard, a mouse or
 * a finger. See docs/games/controllers.md.
 */
export interface PadHint {
    /** A game.json button, or `left-stick`, `right-stick`, `dpad`; several share a label. */
    button: string | readonly string[];
    label: string;
    /** An action with a `hold` in game.json: its progress runs round the button. */
    hold?: string;
    /** The binding's `group`, in a game that has them. */
    group?: string;
}
export interface PadHintsOptions {
    /** Added beside `oncyber-pad-hints`, for the game's own style. */
    className?: string;
}

const same = (a: readonly PadHint[], b: readonly PadHint[]) =>
    a.length === b.length &&
    a.every(
        (hint, i) =>
            hint.label === b[i].label &&
            hint.hold === b[i].hold &&
            hint.group === b[i].group &&
            String(hint.button) === String(b[i].button)
    );

export function createPadHints(
    parent: HTMLElement,
    options: PadHintsOptions = {}
) {
    const root = parent.ownerDocument.createElement("div");
    root.className = `oncyber-pad-hints ${options.className ?? ""}`.trim();
    root.setAttribute("role", "note");
    root.hidden = true;
    parent.append(root);
    let hints: readonly PadHint[] = [];
    let drawn = "";

    function draw() {
        const show = lastDevice() === "gamepad" && hints.length > 0;
        root.hidden = !show;
        if (!show) return;
        const family = currentFamily();
        const key = family + padLayoutVersion() + JSON.stringify(hints);
        if (key === drawn) return;
        drawn = key;
        root.replaceChildren(
            ...hints.map(({ button, label, hold, group }) => {
                const row = root.ownerDocument.createElement("span");
                row.className = "oncyber-pad-hint";
                const keys = root.ownerDocument.createElement("span");
                keys.className = "oncyber-pad-keys";
                // Our own drawing; the label goes in as text.
                keys.innerHTML = (Array.isArray(button) ? button : [button])
                    .map((name) =>
                        hold
                            ? holdGlyph(name, hold, family, { group })
                            : padGlyph(name, family, { group })
                    )
                    .join("");
                const text = root.ownerDocument.createElement("span");
                text.textContent = label;
                row.append(keys, text);
                return row;
            })
        );
    }
    const stop = onDeviceChange(draw);
    // Another pad may have been picked up.
    globalThis.addEventListener?.("gamepadconnected", draw);
    return {
        element: root,
        /** Cheap to call every frame: draws only when the buttons change. */
        set(next: readonly PadHint[]) {
            if (same(next, hints)) return;
            hints = next.map((hint) => ({ ...hint }));
            draw();
        },
        dispose() {
            stop();
            globalThis.removeEventListener?.("gamepadconnected", draw);
            root.remove();
        },
    };
}
export type PadHints = ReturnType<typeof createPadHints>;
