import { dockControl } from "../../../frontend/styles/tokens/dock.ts";
import {
    TOUCH,
    stickVector,
    touchFollowTurn,
} from "../../../frontend/features/lobby/touchPad.ts";
import { activePad, nintendoButtons } from "./pad.ts";
import { bindMobileInput, type MobileOptions } from "./mobileInput.ts";
import { onPadPlayers, padOwner } from "./players.ts";
import { createHold, drawHold, holdOf } from "./padHold.ts";
import { onPadLayout, padButtonNow } from "./padLayout.ts";
import { padMenuActive } from "./padMenu.ts";
import { takeUiControl } from "./uiControls.ts";
import { HAPTICS, rumble, type HapticName } from "./rumble.ts";
import {
    dpadSpare,
    gamepadMap,
    readGamepad,
    stickValues,
    touchLayout,
    type DeviceInput,
    type InputSink,
    type PadState,
} from "./devices.ts";

/**
 * The browser half of devices: an on-screen stick and buttons on touch
 * screens, and gamepad polling, both built from the manifest's `input`
 * bindings. `bindBrowserInput` calls this, so a game on the runtime gets
 * them without device code of its own. See docs/games/devices.md.
 *
 * The controls are plain elements a game may restyle or hide from CSS
 * (`.oncyber-controls`, `[data-oncyber-stick]`, `[data-oncyber-action="jump"]`); every rule
 * here has zero specificity.
 *
 * The controls are HUD: each is marked `data-hud` and stays inside the
 * page's safe-area insets (`--oncyber-safe-*`, safe-area.ts). While the
 * page has paused input (`sink.inputPaused`, keys.ts) nothing is sent, and
 * what is still held when input resumes counts as pressed again.
 */

/** How far beside the stick a thumb may come down and still mean it (px). */
const REACH = 22;

// Vite embeds both icons, including in games with assetsInlineLimit: 0.
// Use the original SVGs so a released game never needs the site's /icons.
const jumpIcon = new URL(
    "../../../frontend/public/icons/arrow-up.svg?inline",
    import.meta.url
).href;
const runIcon = new URL(
    "../../../frontend/public/icons/run.svg?inline",
    import.meta.url
).href;

// Low, where the thumbs of two hands that hold a phone rest: right above
// what the page covers (its dock), which it says itself, or the home bar.
// The lobby keeps its own pad higher up, over its chat; a game has none.
const STYLE = `
:where(.oncyber-controls){position:fixed;inset:0;z-index:2147483000;pointer-events:none;
  --oncyber-controls-bottom:max(22px,calc(env(safe-area-inset-bottom,0px) + 8px),calc(var(--oncyber-safe-bottom,0px) + 8px));
  font:600 14px/1 system-ui,sans-serif;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
:where(.oncyber-controls *){box-sizing:border-box;touch-action:none;-webkit-tap-highlight-color:transparent}
:where(.oncyber-controls [data-oncyber-stick]){position:absolute;pointer-events:auto;width:${TOUCH.diameter}px;height:${TOUCH.diameter}px;
  left:max(${TOUCH.left}px,env(safe-area-inset-left),calc(var(--oncyber-safe-left,0px) + 8px));
  bottom:var(--oncyber-controls-bottom);display:grid;place-items:center}
:where(.oncyber-controls [data-oncyber-stick])::after{content:"";position:absolute;inset:-${REACH}px}
:where(.oncyber-controls [data-oncyber-stick-base]){width:100%;height:100%;border-radius:50%;display:grid;place-items:center;
  border:1px solid ${TOUCH.border};background:${TOUCH.background}}
:where(.oncyber-controls [data-oncyber-stick-knob]){width:${TOUCH.thumb}px;height:${TOUCH.thumb}px;border-radius:50%;background:${TOUCH.knob};
  pointer-events:none;will-change:transform}
:where(.oncyber-controls [data-oncyber-buttons]){position:absolute;
  right:max(22px,env(safe-area-inset-right),calc(var(--oncyber-safe-right,0px) + 8px));
  bottom:var(--oncyber-controls-bottom);display:flex;flex-flow:row-reverse wrap-reverse;align-items:center;
  justify-content:flex-start;gap:10px;max-width:min(240px,calc(100vw - 154px - var(--oncyber-safe-left,0px) - var(--oncyber-safe-right,0px)))}
:where(.oncyber-controls [data-oncyber-action]){pointer-events:auto;appearance:none;margin:0;padding:3px;width:56px;height:56px;
  border-radius:50%;border:1px solid ${TOUCH.border};background:${TOUCH.background};color:#fff;font:inherit;
  font-size:13px;overflow-wrap:anywhere;overflow:hidden}
:where(.oncyber-controls :not([data-oncyber-some])>[data-oncyber-action]:first-child,.oncyber-controls [data-oncyber-first]){width:72px;height:72px;font-size:15px}
.oncyber-controls [data-oncyber-action][hidden]{display:none!important}
:where(.oncyber-controls [data-oncyber-action][data-oncyber-down]){background:rgba(255,255,255,.85);color:#14161e;transform:scale(.94)}
:where(.oncyber-controls [data-oncyber-movement-row]){
  gap:${dockControl.dockPhoneGap}px;
  right:max(24px,env(safe-area-inset-right),calc(var(--oncyber-safe-right,0px) + 8px))}
:where(.oncyber-controls [data-oncyber-movement="jump"]){--oncyber-symbol:url("${jumpIcon}")}
:where(.oncyber-controls [data-oncyber-movement="run"]){--oncyber-symbol:url("${runIcon}")}
:where(.oncyber-controls [data-oncyber-movement]){
  width:${dockControl.jumpSize}px;height:${dockControl.jumpSize}px;padding:0;display:grid;place-content:center;
  border-radius:${dockControl.dockRadius};border:1px solid #ffffff18;background:${dockControl.background};color:#fff;
  transition:background 180ms ease,border-color 180ms ease;cursor:pointer;transform:none}
@supports (mask-image:none) or (-webkit-mask-image:none){
  :where(.oncyber-controls [data-oncyber-movement]){font-size:0}
  :where(.oncyber-controls [data-oncyber-movement])::before{
    content:"";width:${dockControl.jumpIcon}px;height:${dockControl.jumpIcon}px;pointer-events:none;background:currentColor;
    -webkit-mask:var(--oncyber-symbol) center / contain no-repeat;mask:var(--oncyber-symbol) center / contain no-repeat}
}
@media (hover:hover){
  :where(.oncyber-controls [data-oncyber-movement]:hover){background:${dockControl.hover}}
}
:where(.oncyber-controls [data-oncyber-movement][data-oncyber-down]){
  background:${dockControl.pressed};border-color:${dockControl.pressedBorder}}
:where(.oncyber-controls [data-oncyber-movement]:focus-visible){outline:2px solid currentColor;outline-offset:3px}
@media (prefers-reduced-motion:reduce){
  :where(.oncyber-controls [data-oncyber-movement]){transition:none}
}
`;

export interface DeviceControls {
    /** Lobby yaw in radians. Manual camera drags take priority over the pad. */
    touchTurn(seconds: number, dragging?: boolean): number;
    /**
     * Only these buttons on a touch screen, the first of them the big one
     * on the right; `null` for all of them. For a game whose buttons do
     * something else for a while: Shoot and Pass with the ball, Tackle and
     * Press in the same places without it. What a thumb holds on a button
     * that goes is let go of, and the one that comes in its place waits
     * for a new press.
     */
    showButtons(actions: readonly string[] | null): void;
    dispose(): void;
    /** Builds the touch controls now, without waiting for a first touch. */
    showTouch(): void;
}

export function bindDeviceControls(
    sink: InputSink,
    input: DeviceInput,
    options: {
        root?: HTMLElement;
        deadZone?: number;
        mobile?: MobileOptions;
    } = {}
): DeviceControls {
    const layout = touchLayout(input);
    // D-pad down opens the page's bottom panel unless an action needs it.
    // The buttons are the player's own, and follow when they change them.
    const spare = dpadSpare(input);
    const mapped = () =>
        gamepadMap(input, spare, (name, group) => padButtonNow(name, group));
    let pads = mapped();
    const stopLayout = onPadLayout(() => {
        pads = mapped();
    });
    const active = () =>
        (sink.phase === undefined || sink.phase === "entered") &&
        !sink.inputPaused;
    // What each device last sent, so a still gamepad never overrides the keyboard.
    const sent = {
        touch: {} as Record<string, number>,
        gamepad: {} as Record<string, number>,
    };
    // The same for the people beside the visitor, each on their own pad.
    const beside: Record<string, Record<string, number>> = Object.create(null);
    const log: Record<
        string,
        { device: string; value: number; count: number }
    > = Object.create(null);
    const send = (
        device: "touch" | "gamepad",
        values: Record<string, number>,
        player = ""
    ) => {
        const last = player ? (beside[player] ??= {}) : sent[device];
        for (const [action, value] of Object.entries(values)) {
            // Not taking input: forget what was held, so a control still down
            // when input comes back is a new press.
            if (!active() && value !== 0) {
                last[action] = 0;
                continue;
            }
            const before = last[action] ?? 0;
            if (before === value) continue;
            last[action] = value;
            // A button on screen with this action takes a new press.
            const taken =
                device === "gamepad" &&
                !(before > 0) &&
                takeUiControl(action, value);
            try {
                if (!taken) {
                    if (player) sink.action(action, value, player);
                    else sink.action(action, value);
                }
            } catch {
                continue;
            }
            // game.json's `haptic`, felt when the controller presses it.
            const haptic = input[action]?.haptic;
            if (
                device === "gamepad" &&
                value > 0 &&
                !(before > 0) &&
                haptic &&
                Object.hasOwn(HAPTICS, haptic)
            )
                void rumble(haptic as HapticName, { player });
            log[action] = {
                device,
                value,
                count: (log[action]?.count ?? 0) + 1,
            };
        }
    };
    const release = (device: "touch" | "gamepad") =>
        send(
            device,
            Object.fromEntries(
                Object.keys(sent[device]).map((action) => [action, 0])
            )
        );
    // Someone left, or their pad is unplugged: let go of what they held.
    const letGo = (player: string) => {
        send(
            "gamepad",
            Object.fromEntries(
                Object.keys(beside[player] ?? {}).map((action) => [action, 0])
            ),
            player
        );
        for (const key of Object.keys(holds))
            if (key.startsWith(`${player} `)) delete holds[key];
    };
    const stopPlayers = onPadPlayers((players) => {
        for (const player of Object.keys(beside))
            if (!players.some((one) => one.id === player && one.pad >= 0)) {
                letGo(player);
                delete beside[player];
            }
    });

    // ---------------------------------------------------------------- touch
    let container: HTMLElement | undefined, style: HTMLStyleElement | undefined;
    let tilt = { strafe: 0, forward: 0 };
    const resetTouch: Array<() => void> = [];
    // Each button on screen, how to let go of it, and which are wanted now.
    let row: HTMLElement | undefined;
    const buttons = new Map<
        string,
        { button: HTMLElement; letGo: () => void }
    >();
    let wanted: readonly string[] | null = null;
    const arrange = () => {
        if (wanted) row?.setAttribute("data-oncyber-some", "");
        else row?.removeAttribute("data-oncyber-some");
        for (const [action, { button, letGo }] of buttons) {
            const at = wanted ? wanted.indexOf(action) : 0;
            if (at < 0 && !button.hidden) letGo();
            button.hidden = at < 0;
            button.style.order = wanted && at >= 0 ? String(at) : "";
            if (wanted && at === 0)
                button.setAttribute("data-oncyber-first", "");
            else button.removeAttribute("data-oncyber-first");
        }
    };
    const cleanups: Array<() => void> = [];
    const on = (
        target: EventTarget,
        type: string,
        handler: (event: any) => void,
        opts?: AddEventListenerOptions
    ) => {
        target.addEventListener(type, handler, opts);
        cleanups.push(() => target.removeEventListener(type, handler, opts));
    };
    let mobile: ReturnType<typeof bindMobileInput> | undefined;
    const showTouch = () => {
        if (options.mobile) {
            if (!mobile) {
                mobile = bindMobileInput(
                    input,
                    options.mobile,
                    options.root ?? document.body,
                    () => active() && !padMenuActive(),
                    (values) => send("touch", values)
                );
                resetTouch.push(mobile.clear);
            }
            return;
        }
        if (container || (!layout.stick.length && !layout.buttons.length))
            return;
        style = document.createElement("style");
        style.textContent = STYLE;
        // First in <head>, so any rule of the game's wins.
        document.head.prepend(style);
        container = document.createElement("div");
        container.className = "oncyber-controls";
        container.setAttribute("data-oncyber-controls", "");
        // No compatibility mouse events, text selection or long-press menu.
        on(container, "touchstart", (event) => event.preventDefault(), {
            passive: false,
        });
        on(container, "contextmenu", (event) => event.preventDefault());

        if (layout.stick.length) {
            const zone = document.createElement("div"),
                base = document.createElement("div"),
                knob = document.createElement("div");
            zone.setAttribute(
                "data-oncyber-stick",
                layout.stick.map((part) => part.action).join(" ")
            );
            zone.setAttribute("data-hud", "control-stick");
            base.setAttribute("data-oncyber-stick-base", "");
            knob.setAttribute("data-oncyber-stick-knob", "");
            base.append(knob);
            zone.append(base);
            container.append(zone);
            let pointer: number | null = null;
            const move = (event: PointerEvent) => {
                const box = base.getBoundingClientRect();
                tilt = stickVector(
                    event.clientX - box.left - box.width / 2,
                    event.clientY - box.top - box.height / 2
                );
                const { strafe, forward } = tilt;
                knob.style.transform = `translate(${strafe * TOUCH.travel}px,${
                    forward * TOUCH.travel
                }px)`;
                // Lobby Y points down, manifest stick Y points up.
                send("touch", stickValues(layout.stick, strafe, -forward));
            };
            const reset = () => {
                pointer = null;
                tilt = { strafe: 0, forward: 0 };
                knob.style.transform = "";
                zone.removeAttribute("data-oncyber-down");
                send("touch", stickValues(layout.stick, 0, 0));
            };
            resetTouch.push(reset);
            const end = (event: PointerEvent) => {
                if (event.pointerId === pointer) reset();
            };
            on(zone, "pointerdown", (event: PointerEvent) => {
                if (pointer !== null || !active()) return;
                pointer = event.pointerId;
                zone.setAttribute("data-oncyber-down", "");
                try {
                    zone.setPointerCapture(event.pointerId);
                } catch {
                    /* already gone */
                }
                move(event);
            });
            on(zone, "pointermove", (event: PointerEvent) => {
                if (event.pointerId === pointer) move(event);
            });
            for (const type of [
                "pointerup",
                "pointercancel",
                "lostpointercapture",
            ])
                on(zone, type, end);
        }
        if (layout.buttons.length) {
            const group = document.createElement("div");
            group.setAttribute("data-oncyber-buttons", "");
            // A mixed row (e.g. Go, Jump, Run) keeps the original layout.
            let movementOnly = true;
            for (const { action, label } of layout.buttons) {
                const button = document.createElement("button");
                button.type = "button";
                button.tabIndex = -1;
                button.setAttribute("data-oncyber-action", action);
                button.setAttribute("data-hud", `control-${action}`);
                button.setAttribute("aria-label", label);
                button.textContent = label;
                // Preserve a game-specific caption like "Vault" on jump.
                if (
                    (action === "jump" || action === "run") &&
                    label.toLowerCase() === action
                )
                    button.setAttribute("data-oncyber-movement", action);
                else movementOnly = false;
                const held = new Set<number>();
                const letGo = () => {
                    held.clear();
                    button.removeAttribute("data-oncyber-down");
                    send("touch", { [action]: 0 });
                };
                resetTouch.push(letGo);
                buttons.set(action, { button, letGo });
                on(button, "pointerdown", (event: PointerEvent) => {
                    if (!active()) return;
                    held.add(event.pointerId);
                    button.setAttribute("data-oncyber-down", "");
                    try {
                        button.setPointerCapture(event.pointerId);
                    } catch {
                        /* already gone */
                    }
                    send("touch", { [action]: 1 });
                });
                const up = (event: PointerEvent) => {
                    if (!held.delete(event.pointerId) || held.size) return;
                    button.removeAttribute("data-oncyber-down");
                    send("touch", { [action]: 0 });
                };
                for (const type of [
                    "pointerup",
                    "pointercancel",
                    "lostpointercapture",
                ])
                    on(button, type, up);
                group.append(button);
            }
            if (movementOnly)
                group.setAttribute("data-oncyber-movement-row", "");
            container.append(group);
            row = group;
            if (wanted) arrange();
        }
        (options.root ?? document.body).append(container);
    };
    // Touch screens get the controls at once; anything else on its first touch.
    if (
        typeof matchMedia === "function" &&
        matchMedia("(pointer: coarse)").matches
    )
        showTouch();
    const firstTouch = (event: PointerEvent) => {
        if (event.pointerType === "touch") showTouch();
    };
    window.addEventListener("pointerdown", firstTouch, {
        capture: true,
        passive: true,
    });

    // -------------------------------------------------------------- gamepad
    // Actions that wait for the button to stay down (game.json's `hold`).
    const holds: Record<
        string,
        ReturnType<typeof createHold> & { beat?: number; down?: boolean }
    > = Object.create(null);
    let drawnBy = "";
    const held = (values: Record<string, number>, now: number, player = "") => {
        for (const action of Object.keys(values)) {
            const ms = holdOf(action, input[action]);
            const down = values[action] > 0.5;
            const key = player ? `${player} ${action}` : action;
            if (!ms && !holds[key] && !input[action]?.hold) continue;
            const hold = (holds[key] ??= createHold());
            // A press that closed a menu, or came from the page, isn't one.
            const state = hold.step(
                down,
                now,
                ms,
                !active() || padMenuActive()
            );
            values[action] = state.held ? 1 : 0;
            if (!ms) continue;
            const progress = state.held ? 0 : state.progress;
            // One border for everyone: whoever is holding fills it.
            if (progress || drawnBy === key) {
                drawHold(action, progress);
                drawnBy = progress ? key : "";
            }
            // Felt as it fills: light at first, firm at the end.
            const beat = Math.floor(state.progress * 7);
            if (down && !state.held && !(hold.down ?? false))
                log[action] = {
                    device: "gamepad",
                    value: 0,
                    count: (log[action]?.count ?? 0) + 1,
                };
            hold.down = down;
            if (state.done) {
                if (!input[action]?.haptic) void rumble("select", { player });
            } else if (!state.held && beat > (hold.beat ?? 0)) {
                const p = state.progress;
                void rumble(
                    { weak: 0.1 + 0.25 * p, strong: 0.2 * p, ms: 40 },
                    { player }
                );
            }
            hold.beat = state.held ? 0 : beat;
        }
        return values;
    };
    let frame = 0,
        alive = true,
        padsAllowed =
            pads.length > 0 &&
            typeof navigator !== "undefined" &&
            "getGamepads" in navigator;
    const poll = () => {
        if (!alive || !padsAllowed) return;
        frame = requestAnimationFrame(poll);
        let list: ReadonlyArray<PadState | null>;
        // A frame without the gamepad permission throws; stop asking.
        try {
            list = navigator.getGamepads() as any;
        } catch {
            padsAllowed = false;
            return;
        }
        // Notes which pad is in use, for rumble and button names.
        activePad();
        const merged: Record<string, number> = {};
        const now = performance.now();
        for (const [at, raw] of list.entries()) {
            if (!raw || (raw as any).connected === false) continue;
            const pad = nintendoButtons(raw);
            const player = padOwner((raw as any).index ?? at);
            if (player === null) continue;
            if (player) {
                const values = readGamepad(pads, pad, options.deadZone);
                send("gamepad", held(values, now, player), player);
                continue;
            }
            for (const [action, value] of Object.entries(
                readGamepad(pads, pad, options.deadZone)
            ))
                if (
                    Math.abs(value) > Math.abs(merged[action] ?? 0) ||
                    !(action in merged)
                )
                    merged[action] = value;
        }
        // No pad connected: let go of anything a pad was holding.
        if (Object.keys(merged).length) send("gamepad", held(merged, now));
        else {
            held(
                Object.fromEntries(
                    Object.keys(holds)
                        .filter((name) => !name.includes(" "))
                        .map((name) => [name, 0])
                ),
                0
            );
            release("gamepad");
        }
    };
    if (padsAllowed) frame = requestAnimationFrame(poll);

    const blur = () => {
        for (const reset of resetTouch) reset();
        sent.touch = {};
        sent.gamepad = {};
        for (const player of Object.keys(beside)) beside[player] = {};
    };
    window.addEventListener("blur", blur);
    // For the check and for debugging: what the devices last sent.
    const debug = {
        log,
        layout,
        pads: pads.map((pad) => pad.action),
        get reach() {
            return mobile?.reach() ?? TOUCH.stickRadius;
        },
        showTouch,
    };
    (window as any).__oncyberDevices = debug;
    return {
        showTouch,
        showButtons(actions) {
            const next = actions ? [...actions] : null;
            if (JSON.stringify(next) === JSON.stringify(wanted)) return;
            wanted = next;
            arrange();
        },
        touchTurn(seconds, dragging = false) {
            return !dragging && active() && alive
                ? touchFollowTurn(tilt.strafe, tilt.forward, seconds)
                : 0;
        },
        dispose() {
            blur();
            alive = false;
            cancelAnimationFrame(frame);
            stopLayout();
            stopPlayers();
            window.removeEventListener("pointerdown", firstTouch, {
                capture: true,
            });
            window.removeEventListener("blur", blur);
            for (const cleanup of cleanups.splice(0)) cleanup();
            mobile?.dispose();
            container?.remove();
            style?.remove();
            container = style = row = undefined;
            buttons.clear();
            if ((window as any).__oncyberDevices === debug)
                delete (window as any).__oncyberDevices;
        },
    };
}
