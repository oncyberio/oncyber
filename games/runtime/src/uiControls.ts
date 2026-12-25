import { PAD_BUTTONS } from "./devices.ts";
import {
    currentFamily,
    lastDevice,
    onDeviceChange,
    type InputDevice,
} from "./pad.ts";
import { padGlyph } from "./padGlyphs.ts";
import { holdGlyph, holdOf } from "./padHold.ts";
import { padButtonNow, padLayoutVersion } from "./padLayout.ts";
import { padMenuActive } from "./padMenu.ts";
import { rumble } from "./rumble.ts";

/**
 * Controls for things on screen. Name an action of game.json on a button:
 *
 *     <button data-control="restart">Try again</button>
 *
 * and the key and the controller button bound to `restart` press it while
 * it can be pressed, as a click or a tap does. It wears the key, or the
 * picture of the button on the controller in hand, and changes when the
 * visitor picks up the other. See docs/games/controllers.md.
 */

/** The parts of a game.json binding this reads. */
export interface UiBinding {
    keyboard?: readonly string[] | string;
    gamepad?: readonly string[] | string;
    haptic?: string;
    hold?: number | boolean;
    group?: string;
}
export type UiBindings = Record<string, UiBinding>;

const KEYS: Record<string, string> = {
    Space: "Space",
    Backspace: "⌫",
    Tab: "Tab",
    ArrowUp: "↑",
    ArrowDown: "↓",
    ArrowLeft: "←",
    ArrowRight: "→",
    Minus: "-",
    Equal: "=",
    Comma: ",",
    Period: ".",
    Slash: "/",
    Backslash: "\\",
    Semicolon: ";",
    Quote: "'",
    Backquote: "`",
    BracketLeft: "[",
    BracketRight: "]",
};

/** What is printed on a key: "KeyE" is E, "ShiftLeft" is Shift. */
export function keyLabel(code: string): string {
    if (Object.hasOwn(KEYS, code)) return KEYS[code];
    return String(code ?? "")
        .replace(/^(Key|Digit)(?=.)/, "")
        .replace(/^Numpad(?=.)/, "Num ")
        .replace(/^(Shift|Control|Alt|Meta)(Left|Right)$/, "$1");
}

const list = (value: readonly string[] | string | undefined) =>
    ([] as string[]).concat((value as any) ?? []).filter(Boolean);

/**
 * The button to draw for an action, by the name `padGlyph` takes: as
 * game.json has it. The picture is of the button the player moved it to;
 * to compare with a press read `exact`, pass it through `padButtonNow`.
 */
export function padButtonFor(binding: UiBinding | undefined): string | null {
    const names = list(binding?.gamepad);
    const button = names.find(
        (name) =>
            (PAD_BUTTONS as readonly string[]).includes(name) &&
            !name.startsWith("dpad-")
    );
    if (button) return button;
    // The d-pad is the page's when a stick does the same.
    const stick = names.find((name) => /^(left|right)-stick-/.test(name));
    if (stick) return stick.replace(/^(left|right)-stick-.*/, "$1-stick");
    return names.find((name) => name.startsWith("dpad-")) ?? null;
}

/** How an action is asked for on a device; null for a finger. */
export function controlFor(
    input: UiBindings,
    action: string,
    device: InputDevice = lastDevice()
):
    | { kind: "key"; label: string }
    | { kind: "pad"; button: string; group?: string }
    | null {
    const binding = Object.hasOwn(input ?? {}, action)
        ? input[action]
        : undefined;
    if (!binding || device === "touch") return null;
    if (device === "gamepad") {
        const button = padButtonFor(binding);
        const group = binding.group ? { group: binding.group } : {};
        return button ? { kind: "pad", button, ...group } : null;
    }
    const key = list(binding.keyboard)[0];
    return key ? { kind: "key", label: keyLabel(key) } : null;
}

const drawn = new WeakMap<Element, string>();

/**
 * Draws one key cap: the key, or the button of the controller in hand, or
 * hidden for a finger. For a prompt that isn't a button ("[E] Open"); call
 * it again on `onDeviceChange`. Cheap when nothing changed.
 */
export function drawControl(
    slot: HTMLElement,
    input: UiBindings,
    action: string
): boolean {
    const device = lastDevice();
    const control = controlFor(input, action, device);
    const family = currentFamily();
    const hold = control?.kind === "pad" && holdOf(action, input[action]) > 0;
    const key = `${action}|${JSON.stringify(control)}|${hold}|${
        device === "gamepad" ? family + padLayoutVersion() : ""
    }`;
    if (drawn.get(slot) === key) return !!control;
    drawn.set(slot, key);
    slot.setAttribute("aria-hidden", "true");
    slot.hidden = !control;
    slot.toggleAttribute("data-pad", control?.kind === "pad");
    // Our own drawing; a key's name goes in as text.
    if (control?.kind === "pad")
        slot.innerHTML = hold
            ? holdGlyph(control.button, action, family, control)
            : padGlyph(control.button, family, control);
    else slot.textContent = control?.label ?? "";
    return !!control;
}

export interface UiControlsOptions {
    /** game.json's `runtime.input`. */
    input: UiBindings;
    /** Where the buttons are. The whole page unless given. */
    root?: HTMLElement;
    /** Added to each key cap, for the game's own look. */
    className?: string;
}
export interface UiControls {
    /** Ties an element made in code; the same as writing `data-control`. */
    bind(element: HTMLElement, action: string): void;
    /** Presses the element for an action, if one can be pressed now. */
    press(action: string): boolean;
    dispose(): void;
}

const ATTRIBUTE = "data-control";
const SLOT = "data-control-key";
const actionsOf = (element: Element) =>
    (element.getAttribute(ATTRIBUTE) ?? "").split(/\s+/).filter(Boolean);

/** Shown, enabled and open to a click: what a visitor could press now. */
function pressable(element: HTMLElement): boolean {
    if (
        (element as HTMLButtonElement).disabled ||
        element.getAttribute("aria-disabled") === "true" ||
        element.closest("[inert],[hidden],[aria-hidden='true']")
    )
        return false;
    const shown = (element as any).checkVisibility;
    if (
        typeof shown === "function" &&
        !shown.call(element, {
            visibilityProperty: true,
            opacityProperty: true,
        })
    )
        return false;
    const style = getComputedStyle(element);
    return (
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        style.pointerEvents !== "none"
    );
}

const bound = new Set<UiControls>();
const watching = new Set<(action: string, value: number) => void>();

/** For the check: told each time a button on screen took a press. */
export function onUiControl(
    listener: (action: string, value: number) => void
): () => void {
    watching.add(listener);
    return () => void watching.delete(listener);
}

/**
 * For the SDK's own input: an action went down. True when an element took
 * it, so the game doesn't act on the same press (E tries again and does
 * not also open the door behind the card).
 */
export function takeUiControl(action: string, value: number): boolean {
    if (!(value > 0)) return false;
    for (const controls of [...bound].reverse())
        if (controls.press(action)) {
            for (const listener of watching) listener(action, value);
            return true;
        }
    return false;
}

export function bindUiControls(options: UiControlsOptions): UiControls {
    const root = options.root ?? document.body;
    const doc = root.ownerDocument;
    const input = options.input ?? {};
    let disposed = false;

    function draw(element: HTMLElement) {
        const action = actionsOf(element)[0];
        if (!action || element.getAttribute(SLOT) === "off") return;
        let slot = element.querySelector<HTMLElement>(`[${SLOT}]`);
        if (!slot) {
            slot = doc.createElement("kbd");
            slot.setAttribute(SLOT, "");
            element.prepend(slot);
        }
        slot.classList.add("oncyber-key");
        if (options.className)
            slot.classList.add(
                ...options.className.split(/\s+/).filter(Boolean)
            );
        drawControl(slot, input, action);
        const keys = list(input[action]?.keyboard).map(keyLabel);
        if (keys.length)
            element.setAttribute("aria-keyshortcuts", keys.join(" "));
    }
    const drawAll = () => {
        if (disposed) return;
        for (const element of root.querySelectorAll<HTMLElement>(
            `[${ATTRIBUTE}]`
        ))
            draw(element);
    };

    // Buttons a game makes later, or renames, get their key as well.
    let queued = false;
    const observer =
        typeof MutationObserver === "function"
            ? new MutationObserver(() => {
                  if (queued) return;
                  queued = true;
                  queueMicrotask(() => {
                      queued = false;
                      drawAll();
                  });
              })
            : undefined;
    observer?.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [ATTRIBUTE],
    });
    const stop = onDeviceChange(drawAll);
    globalThis.addEventListener?.("gamepadconnected", drawAll);
    drawAll();

    function find(action: string): HTMLElement | undefined {
        // An open modal dialog has the screen to itself.
        const modal = [...doc.querySelectorAll<HTMLElement>("dialog[open]")]
            .filter((dialog) => {
                try {
                    return dialog.matches(":modal");
                } catch {
                    return true;
                }
            })
            .pop();
        const found = [
            ...root.querySelectorAll<HTMLElement>(`[${ATTRIBUTE}]`),
        ].filter(
            (element) =>
                actionsOf(element).includes(action) &&
                (!modal || modal.contains(element)) &&
                pressable(element)
        );
        // The one in focus, or the last drawn: the card on top.
        return (
            found.find((element) => element.contains(doc.activeElement)) ??
            found.pop()
        );
    }
    const controls: UiControls = {
        bind(element, action) {
            element.setAttribute(ATTRIBUTE, action);
            draw(element);
        },
        press(action) {
            if (disposed) return false;
            const pad = lastDevice() === "gamepad";
            const button = padButtonNow(
                padButtonFor(input[action]) ?? "",
                input[action]?.group
            );
            // A menu moved through by controller has A and B to itself.
            if (
                pad &&
                (button === "button-a" || button === "button-b") &&
                padMenuActive()
            )
                return false;
            const element = find(action);
            if (!element) return false;
            element.setAttribute("data-pressed", "");
            setTimeout(() => element.removeAttribute("data-pressed"), 140);
            if (pad && !input[action]?.haptic) void rumble("select");
            element.click();
            return true;
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            bound.delete(controls);
            observer?.disconnect();
            stop();
            globalThis.removeEventListener?.("gamepadconnected", drawAll);
        },
    };
    bound.add(controls);
    return controls;
}
