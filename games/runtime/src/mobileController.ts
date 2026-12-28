import { padGlyph } from "./padGlyphs.ts";
import { buttonLabel } from "./pad.ts";
import { PAD_BUTTONS } from "./devices.ts";
import { touchPad, type TouchSample } from "./mobilePad.ts";
import { mobileStyle } from "./mobileStyle.ts";
import { monitorMobileGlass } from "./mobileGlass.ts";
export { padGeometry } from "./mobileStyle.ts";
export { touchPad, stickMotion, type TouchSample } from "./mobilePad.ts";

export type FaceLabel = { label: string; action?: string; hold?: number };
export type MobileLayout = {
    buttons: Map<string, FaceLabel>;
    /** The player's current binding, after remapping. */
    sprint?: string;
    /** The page owns action delivery, including custom long presses. */
    relay?: boolean;
};
export type MobileSurface = {
    root?: HTMLElement;
    send: (sample: TouchSample) => void;
    haptic?: () => void;
    active?: () => boolean;
};
const face = ["button-a", "button-b", "button-x", "button-y"];
const directions = [
    [0, -1],
    [-1, 0],
    [1, 0],
    [0, 1],
];
const shoulders = [
    "left-trigger",
    "left-bumper",
    "right-bumper",
    "right-trigger",
];

/** The SDK and the host mount exactly the same surface. This sends data to
 * its caller. It cannot launch fullscreen, call a native API or open a menu.
 */
export function mountMobileController(options: MobileSurface) {
    const root = document.createElement("div");
    root.className = "oncyber-mobile-pad";
    root.setAttribute("data-oncyber-mobile", "");
    root.setAttribute("data-oncyber-controls", "");
    root.setAttribute("role", "group");
    root.setAttribute("aria-label", "Game controls");
    const style = document.createElement("style");
    style.textContent = mobileStyle;
    document.head.append(style);
    const events = new AbortController();
    const { signal } = events;
    const active = () => !root.hidden && (options.active?.() ?? true);
    const elements = new Map<string, HTMLButtonElement>();
    const fingers = new Map<
        number,
        {
            name: string;
            time: number;
            moved: boolean;
            x: number;
            y: number;
            radius: number;
        }
    >();
    let layout: MobileLayout = { buttons: new Map() };
    let sample: TouchSample;
    const pulses = new Set<number>();
    const pad = touchPad((value) => {
        sample = value;
        value.buttons.forEach((down, i) => {
            elements
                .get(PAD_BUTTONS[i])
                ?.toggleAttribute("data-oncyber-down", !!down);
        });
        options.send(value);
    });
    sample = pad.snapshot();
    const timers = new Map<number, number>();
    const vibrate = () => options.haptic?.();
    const cancel = (id: number) => {
        const pending = timers.get(id);
        if (pending !== undefined) {
            cancelAnimationFrame(pending);
            timers.delete(id);
        }
    };
    function release(id: number, completed = false) {
        const finger = fingers.get(id);
        if (!finger) return;
        const { name, time, moved } = finger;
        const el = elements.get(name)!;
        fingers.delete(id);
        cancel(id);
        pad.up(id);
        el.removeAttribute("data-holding");
        el.style.removeProperty("--held");
        if (name !== "left" && name !== "right") return;
        el.style.removeProperty("--dx");
        el.style.removeProperty("--dy");
        el.removeAttribute("data-oncyber-down");
        if (name === "left") root.removeAttribute("data-running");
        // Tapping a centered stick is L3/R3. A drag never clicks.
        const press = name + "-stick-press";
        if (
            completed &&
            !moved &&
            performance.now() - time < 260 &&
            layout.buttons.has(press) &&
            active()
        ) {
            const key = name === "left" ? -1 : -2;
            pad.down(key, press);
            const pulse = window.setTimeout(() => {
                pulses.delete(pulse);
                pad.up(key);
            }, 65);
            pulses.add(pulse);
        }
    }
    const clear = () => {
        for (const id of [...fingers.keys()]) release(id);
        for (const pulse of pulses) clearTimeout(pulse);
        pulses.clear();
        pad.clear();
    };
    function move(e: PointerEvent, down: boolean) {
        const finger = fingers.get(e.pointerId);
        if (!finger) return;
        const { name, x, y, radius } = finger;
        if (name !== "left" && name !== "right") return;
        const dx = (e.clientX - x) / radius,
            dy = (e.clientY - y) / radius;
        if (Math.hypot(dx, dy) > 0.2) finger.moved = true;
        const value = down
            ? pad.down(e.pointerId, name, dx, dy)
            : pad.move(e.pointerId, dx, dy);
        if (!value) return;
        const el = elements.get(name)!;
        el.style.setProperty("--dx", String(value.dx));
        el.style.setProperty("--dy", String(value.dy));
        if (name === "left") {
            if (value.running && !root.hasAttribute("data-running")) vibrate();
            root.toggleAttribute("data-running", value.running);
        }
    }
    function down(e: PointerEvent, name: string, el: HTMLButtonElement) {
        const id = e.pointerId;
        if (!active() || e.button !== 0 || fingers.has(id) || el.disabled)
            return;
        e.preventDefault();
        const stick = name === "left" || name === "right";
        if (stick && pad.has(name)) return;
        // The left stick's transparent rim targets this same button. Its
        // layout box stays fixed, so landing outside reads exactly like
        // dragging there, including the original jog and sprint distances.
        const box = el.getBoundingClientRect();
        try {
            el.setPointerCapture(id);
        } catch {
            return;
        }
        fingers.set(id, {
            name,
            time: performance.now(),
            moved: false,
            x: box.left + box.width / 2,
            y: box.top + box.height / 2,
            radius: box.width / 2,
        });
        if (stick) {
            el.setAttribute("data-oncyber-down", "");
            move(e, true);
            return;
        }
        vibrate();
        const ms = layout.buttons.get(name)?.hold ?? 0;
        if (!ms || layout.relay) {
            pad.down(id, name);
            return;
        }
        const from = performance.now();
        const tick = (now: number) => {
            if (!active() || !fingers.has(id)) return release(id);
            const ratio = Math.max(0, Math.min(1, (now - from) / ms));
            el.style.setProperty("--held", String(360 * ratio) + "deg");
            if (ratio < 1) timers.set(id, requestAnimationFrame(tick));
            else {
                timers.delete(id);
                el.removeAttribute("data-holding");
                pad.down(id, name);
                vibrate();
            }
        };
        el.setAttribute("data-holding", "");
        timers.set(id, requestAnimationFrame(tick));
    }
    function key(name: string, part: string, i?: number) {
        const el = document.createElement("button");
        el.type = "button";
        el.dataset.key = part;
        el.dataset.padKey = name;
        el.dataset.hud = "mobile-" + name;
        if (i !== undefined) {
            const [x, y] = directions[i];
            el.style.setProperty("--ox", String(x));
            el.style.setProperty("--oy", String(y));
        }
        if (part === "stick") {
            el.className = "stick " + name;
            el.setAttribute("data-oncyber-stick", name);
            const ring = document.createElement("span");
            ring.setAttribute("data-sprint-ring", "");
            if (name === "left") {
                el.setAttribute("data-oncyber-stick-base", "");
                el.append(ring);
            }
            const knob = document.createElement("span");
            knob.setAttribute("data-oncyber-stick-knob", "");
            const mark = document.createElement("span");
            mark.textContent = name === "left" ? "L" : "R";
            knob.append(mark);
            el.append(knob);
        } else {
            const icon = document.createElement("span");
            icon.dataset.glyph = "";
            icon.setAttribute("aria-hidden", "true");
            if (part === "shoulder") {
                icon.textContent = buttonLabel(name, "playstation", {
                    exact: true,
                });
                const action = document.createElement("span");
                action.dataset.shoulderAction = "";
                action.setAttribute("aria-hidden", "true");
                el.append(icon, action);
            } else {
                // Only fixed SDK button identifiers enter the SVG renderer.
                icon.innerHTML = padGlyph(name, "playstation", { exact: true });
                el.append(icon);
            }
        }
        el.addEventListener("pointerdown", (e) => down(e, name, el), {
            signal,
        });
        el.addEventListener("pointermove", (e) => move(e, false), { signal });
        el.addEventListener("pointerup", (e) => release(e.pointerId, true), {
            signal,
        });
        el.addEventListener("pointercancel", (e) => release(e.pointerId), {
            signal,
        });
        el.addEventListener("lostpointercapture", (e) => release(e.pointerId), {
            signal,
        });
        elements.set(name, el);
        root.append(el);
    }
    key("left", "stick");
    key("right", "stick");
    face.forEach((name, i) => key(name, "face", i));
    shoulders.forEach((name) => key(name, "shoulder"));
    key("button-select", "aux");
    // WebKit can still start native selection after pointerdown. Only the
    // pad consumes touchstart, so taps on the game and menu still click.
    const prevent = (event: Event) => {
        if (active() && event.cancelable) event.preventDefault();
    };
    root.addEventListener("touchstart", prevent, { signal, passive: false });
    root.addEventListener("selectstart", prevent, { signal });
    root.addEventListener("contextmenu", prevent, { signal });
    window.addEventListener("blur", clear, { signal });
    // A captured pointer stores its origin until release. A turn moves
    // that origin to the other layout, even if the browser skips cancel.
    window.matchMedia?.("(orientation: landscape)")?.addEventListener?.(
        "change",
        () => {
            if (fingers.size || pulses.size) clear();
        },
        { signal }
    );
    document.addEventListener("visibilitychange", clear, { signal });
    window.addEventListener("pagehide", clear, { signal });
    (options.root ?? document.body).append(root);
    const syncGlass = monitorMobileGlass(root, signal);
    function update(next: MobileLayout) {
        for (const [id, { name }] of fingers) {
            if (name === "left" || name === "right") continue;
            const old = layout.buttons.get(name);
            const current = next.buttons.get(name);
            if (!current || old?.action !== current.action) release(id);
        }
        layout = next;
        pad.setSprint(layout.sprint);
        root.toggleAttribute("data-sprint", !!layout.sprint);
        for (const [name, el] of elements) {
            const stick = el.dataset.key === "stick";
            const row = layout.buttons.get(name);
            const text = row?.label ?? "";
            const glyph = stick
                ? name === "left"
                    ? "Move"
                    : "Look"
                : buttonLabel(name, "playstation", { exact: true });
            // Keep the physical keys fixed. Only shoulders have room for
            // the current binding on the glass, including after a remap.
            if (el.dataset.key === "shoulder") {
                const action = el.querySelector("[data-shoulder-action]")!;
                const label = text.trim();
                action.textContent = label === glyph ? "" : label;
            }
            const tap = stick
                ? layout.buttons.get(name + "-stick-press")?.label
                : "";
            el.setAttribute(
                "aria-label",
                [glyph, text, tap && "Tap for " + tap]
                    .filter(Boolean)
                    .join(", ")
            );
            if (row?.action) el.dataset.oncyberAction = row.action;
            else delete el.dataset.oncyberAction;
            // Leave unused slots empty. Their neighbours keep their positions
            // as possession changes, without ghost buttons over the game.
            el.hidden = el.disabled = !row && !stick;
        }
    }
    return {
        root,
        update,
        clear,
        snapshot: () => sample,
        visible(show: boolean) {
            if (root.hidden === !show) return;
            if (!show) clear();
            root.hidden = !show;
            syncGlass?.();
        },
        dispose() {
            clear();
            events.abort();
            root.remove();
            style.remove();
        },
    };
}
