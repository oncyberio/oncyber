import {
    gamepadBindings,
    gamepadMap,
    readGamepad,
    PAD_BUTTONS,
    type DeviceInput,
} from "./devices.ts";
import { actionLabel, padButtonNow, padLayoutVersion } from "./padLayout.ts";
import { holdOf } from "./padHold.ts";
import { connectedPads, noteTouchInput } from "./pad.ts";
import { JOG_RADIUS } from "./mobilePad.ts";
import { guardTouchPlay } from "./touchPlay.ts";
import {
    mountMobileController,
    type MobileLayout,
    type TouchSample,
} from "./mobileController.ts";

export interface MobileOptions {
    /** Read from the game's existing state. null hides and releases the surface. */
    group?: () => string | null;
    /** The manifest action to engage beyond the left stick's jog ring. */
    sprint?: string;
    /** Short names on the glass. All identifiers are actions in the game's input. */
    labels?: Record<string, string>;
    /** Explicit assignments on this screen, including non-gameplay menus. */
    shortcuts?: Record<string, Record<string, string>>;
    /** Keep a navigation action off the touch pad when it has its own button or Start row. */
    omit?: Record<string, readonly string[]>;
    /** A reduced surface such as a single Skip button during a film. */
    isolated?: readonly string[];
    /** Called on a group change. No frame-by-frame messages to the page. */
    changed?: (group: string | null) => void;
    haptics?: boolean;
}

export function mobileBindings(
    input: DeviceInput,
    group: string,
    options: MobileOptions
) {
    const layout: MobileLayout = { buttons: new Map() };
    const chosen: DeviceInput = Object.create(null);
    const text = (action: string) => ({
        action,
        label:
            options.labels?.[group + "." + action] ??
            options.labels?.[action] ??
            input[action].label ??
            actionLabel(action),
        hold: holdOf(action, input[action]),
    });
    // One pad can mean different things in play and on the practice court.
    // A page-specific binding wins over a global one on the same button.
    if (!options.isolated?.includes(group))
        for (const grouped of [false, true])
            for (const [action, binding] of Object.entries(input)) {
                if (
                    !binding ||
                    !!binding.group !== grouped ||
                    (grouped && binding.group !== group) ||
                    options.omit?.[group]?.includes(action)
                )
                    continue;
                const names = gamepadBindings(binding).map((name) =>
                    padButtonNow(name, binding.group)
                );
                for (const button of names)
                    if (
                        PAD_BUTTONS.includes(button) &&
                        button !== "button-start"
                    ) {
                        layout.buttons.set(button, text(action));
                        if (options.sprint === action) layout.sprint = button;
                    }
                const axes = names.filter((name) =>
                    /-stick-(?:x|y|up|down|left|right)$/.test(name)
                );
                if (axes.length) chosen[action] = { gamepad: axes };
            }
    for (const [name, action] of Object.entries(
        options.shortcuts?.[group] ?? {}
    )) {
        if (
            !Object.hasOwn(input, action) ||
            !PAD_BUTTONS.includes(name) ||
            name === "button-start" ||
            options.omit?.[group]?.includes(action)
        )
            continue;
        layout.buttons.set(name, text(action));
    }
    for (const [button, row] of layout.buttons) {
        const action = row.action!;
        chosen[action] = {
            gamepad: [...gamepadBindings(chosen[action]), button],
        };
    }
    const map = gamepadMap(chosen);
    const values = (sample: TouchSample) => {
        const axes = sample.axes.slice();
        const down = (i: number) =>
            !layout.buttons.has(PAD_BUTTONS[i]) && !!sample.buttons[i] ? 1 : 0;
        // On a pad with no dedicated D-pad actions it can also steer.
        if (down(14) || down(15)) axes[0] = down(15) - down(14);
        if (down(12) || down(13)) axes[1] = down(13) - down(12);
        return readGamepad(
            map,
            {
                axes,
                buttons: sample.buttons.map((v) => ({
                    pressed: v > 0.5,
                    value: v,
                })),
            },
            0
        );
    };
    return { layout, values };
}

export function bindMobileInput(
    input: DeviceInput,
    options: MobileOptions,
    root: HTMLElement,
    active: () => boolean,
    send: (values: Record<string, number>) => void
) {
    let current: ReturnType<typeof mobileBindings> | undefined;
    let previous: Record<string, number> = {};
    const update = (sample: TouchSample) => {
        if (!current) return;
        const values = current.values(sample);
        for (const name of Object.keys(previous))
            if (!(name in values)) values[name] = 0;
        previous = values;
        send(values);
    };
    const surface = mountMobileController({
        root,
        active,
        send: update,
        haptic: () => {
            if (options.haptics !== false) navigator.vibrate?.(8);
        },
    });
    // A relayed pad is drawn by the host. The game HUD is still in this
    // document and a second thumb can touch it directly.
    const guard = guardTouchPlay(root);
    let previousGroup: string | null | undefined;
    let version = -1,
        frame = 0,
        suspended = false,
        stopped = false;
    // The parent may host the same surface beside its menu. Older pages,
    // standalone games and the SDK's device checks keep the local one.
    const pair =
        window.parent !== window && typeof MessageChannel !== "undefined"
            ? new MessageChannel()
            : undefined;
    let hosted = false,
        wasVisible = false,
        dirty = false;
    const clear = surface.clear;
    if (pair) {
        pair.port1.onmessage = ({ data }) => {
            if (stopped) return;
            if (data === "attached" || data === "detach") {
                hosted = data === "attached";
                dirty = true;
                clear();
                return;
            }
            if (!hosted || !wasVisible || !active()) return;
            const value = data?.sample;
            if (
                value &&
                Array.isArray(value.axes) &&
                value.axes.length === 4 &&
                Array.isArray(value.buttons) &&
                value.buttons.length === 16 &&
                value.axes.every(
                    (v: number) => Number.isFinite(v) && Math.abs(v) <= 1
                ) &&
                value.buttons.every((v: number) => v === 0 || v === 1)
            ) {
                if (value.axes.some(Boolean) || value.buttons.some(Boolean))
                    noteTouchInput();
                update(value);
            }
        };
        parent.postMessage({ type: "oncyber:mobile-pad" }, "*", [pair.port2]);
    }
    const tick = () => {
        if (stopped) return;
        const group =
            suspended || !active() || document.hidden
                ? null
                : options.group
                ? options.group()
                : "";
        // A connected pad also represents a phone driving this game on a
        // second display. Keep sending the game state to that handset.
        const visible = group !== null && !connectedPads().length;
        if (visible !== wasVisible) {
            guard(visible);
            if (!visible) clear();
            wasVisible = visible;
            dirty = true;
        }
        surface.visible(visible && !hosted);
        if (group !== previousGroup || version !== padLayoutVersion()) {
            dirty = true;
            version = padLayoutVersion();
            if (group !== previousGroup) options.changed?.(group);
            previousGroup = group;
            if (group !== null) {
                const next = mobileBindings(input, group, options);
                surface.root.dataset.mode = group;
                surface.root.toggleAttribute(
                    "data-isolated",
                    !!options.isolated?.includes(group)
                );
                surface.update(next.layout);
                current = next;
                if (!hosted) update(surface.snapshot());
            }
        }
        if (dirty) {
            surface.root.toggleAttribute("data-relayed", hosted && visible);
            if (hosted)
                pair?.port1.postMessage({
                    visible,
                    mode: group,
                    layout: current?.layout,
                    isolated: !!group && options.isolated?.includes(group),
                });
            dirty = false;
        }
        if (!suspended) frame = requestAnimationFrame(tick);
    };
    // The back/forward cache preserves both ends of the MessageChannel.
    // Hide and release the pad now, then publish the current layout on return.
    function hide(event: PageTransitionEvent) {
        if (!event.persisted) return dispose();
        suspended = true;
        cancelAnimationFrame(frame);
        tick();
    }
    function show() {
        if (!suspended) return;
        suspended = false;
        dirty = true;
        tick();
    }
    function dispose() {
        if (stopped) return;
        stopped = true;
        guard(false);
        window.removeEventListener("pagehide", hide);
        window.removeEventListener("pageshow", show);
        pair?.port1.postMessage("dispose");
        pair?.port1.close();
        cancelAnimationFrame(frame);
        surface.dispose();
    }
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", show);
    tick();
    return {
        clear,
        reach() {
            const base = surface.root.querySelector(
                "[data-oncyber-stick-base]"
            );
            if (!base) return;
            return (
                (base.getBoundingClientRect().width / 2) *
                (current?.layout.sprint ? JOG_RADIUS : 1)
            );
        },
        dispose,
    };
}
