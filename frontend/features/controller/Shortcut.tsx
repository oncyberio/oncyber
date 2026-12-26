import React from "react";
import styled from "styled-components";
import { baseTokens as base } from "@styles/tokens";
import { PadGlyph } from "./PadGlyph";
import { useShortcutDevice } from "./shortcutDevice";

export { useShortcutDevice, type ShortcutDevice } from "./shortcutDevice";

export interface ShortcutProps {
    /** The key as `aria-keyshortcuts` writes it: "M", "Escape", "Control+M". */
    keyboard?: string;
    /**
     * The button as game.json names it ("button-start"), or a menu's own
     * press and back: `menu-select` and `menu-back`.
     */
    pad?: string;
    className?: string;
}

const KEYS: Record<string, string> = {
    Enter: "↵",
    Escape: "Esc",
    Control: "Ctrl",
    ArrowUp: "↑",
    ArrowDown: "↓",
    ArrowLeft: "←",
    ArrowRight: "→",
};
const MAC_KEYS: Record<string, string> = {
    ...KEYS,
    Control: "⌃",
    Alt: "⌥",
    Shift: "⇧",
    Meta: "⌘",
};
const onMac = () =>
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad/.test(navigator.platform);

/** A key as this computer writes it: "Control+M" is ⌃M on a Mac, else Ctrl+M. */
export function keyText(keyboard: string, mac = onMac()): string {
    const names = mac ? MAC_KEYS : KEYS;
    return keyboard
        .split("+")
        .map((key) => names[key] ?? key)
        .join(mac ? "" : "+");
}

/**
 * The shortcut for an action, on the device in the visitor's hands: a key
 * cap, or the button's own picture on an Xbox, PlayStation or other
 * controller. It changes as they change device. Nothing shows on a screen
 * that is only touched, or where the action has no shortcut on the device in
 * use. In the colour and size of the text beside it.
 *
 * It is a picture of the shortcut, not the shortcut: something else has to
 * answer the key or the button, and the control itself says
 * `aria-keyshortcuts`. See docs/games/keys-focus.md.
 */
export default function Shortcut({ keyboard, pad, className }: ShortcutProps) {
    const device = useShortcutDevice();
    if (device === "keyboard")
        return keyboard ? (
            <Cap className={className} data-shortcut="key" aria-hidden="true">
                {keyText(keyboard)}
            </Cap>
        ) : null;
    return device && pad ? (
        <Cap className={className} data-shortcut="pad" aria-hidden="true">
            <PadGlyph name={pad} family={device} />
        </Cap>
    ) : null;
}

/* In ems, so a cap fits a menu's row and a console's large type alike. A key
   and a button are the same height: nothing moves when they change places. */
const Cap = styled.kbd`
    --cap: 1.8em;
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    min-width: var(--cap);
    height: var(--cap);
    padding: 0 0.45em;
    border: 1px solid color-mix(in srgb, currentColor 36%, transparent);
    border-radius: 0.45em;
    color: inherit;
    font-family: ${base.font.sans};
    font-size: 0.8em;
    font-weight: ${base.font.weight.medium};
    line-height: 1;
    letter-spacing: 0;
    white-space: nowrap;
    &[data-shortcut="pad"] {
        padding: 0;
        border: 0;
    }
    .pad-glyph {
        display: inline-flex;
        font-size: var(--cap);
    }
    @media (forced-colors: active) {
        border-color: currentColor;
    }
`;
