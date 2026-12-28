import { PAD_BUTTONS } from "./devices.ts";

export type TouchSample = {
    family: "playstation";
    index: 0;
    axes: number[];
    buttons: number[];
};

/** Distances are fractions of the stick's touch radius, in CSS pixels.
 * Use a small hysteresis band so a thumb can ride the line without chatter.
 * The other stick never sprints and never has a digital ramp.
 */
export const JOG_RADIUS = 0.92;
export const SPRINT_RELEASE = 0.8;
// Keep the old pace for short drags. The extra travel is a steady jog,
// so players can reach full movement speed without triggering sprint.
const FULL_JOG = 0.76;
const REST = 0.07;
export function stickMotion(
    x: number,
    y: number,
    sprint: boolean,
    wasRunning: boolean
) {
    const radius = Math.hypot(x, y);
    if (!Number.isFinite(radius) || radius <= REST) {
        return { x: 0, y: 0, dx: 0, dy: 0, running: false };
    }
    const reach = Math.min(1, radius) / radius;
    const extent = sprint ? FULL_JOG : 1;
    const power = Math.min(1, (radius - REST) / (extent - REST)) / radius;
    return {
        x: power * x,
        y: power * y,
        dx: reach * x,
        dy: reach * y,
        running: sprint && radius >= (wasRunning ? SPRINT_RELEASE : JOG_RADIUS),
    };
}
type Contact = ReturnType<typeof stickMotion> & { name: string };

/** A stable axis pair per thumb. A held trigger and an automatically pressed
 * trigger have independent lifetimes. One finger cannot release another. */
export function touchPad(
    emit: (sample: TouchSample) => void,
    sprintButton?: string
) {
    const held = new Map<number, Contact>();
    let sprint = PAD_BUTTONS.indexOf(sprintButton ?? "");
    function snapshot(): TouchSample {
        const sample: TouchSample = {
            index: 0,
            family: "playstation",
            axes: [0, 0, 0, 0],
            buttons: PAD_BUTTONS.map(() => 0),
        };
        for (const { name, x, y, running } of held.values()) {
            const button = PAD_BUTTONS.indexOf(name);
            if (button >= 0) sample.buttons[button] = 1;
            else {
                const i = name === "left" ? 0 : 2;
                sample.axes[i] = x;
                sample.axes[i + 1] = y;
                if (running && sprint >= 0) sample.buttons[sprint] = 1;
            }
        }
        return sample;
    }
    const move = (id: number, x: number, y: number) => {
        const finger = held.get(id);
        if (!finger || !Number.isFinite(x) || !Number.isFinite(y)) return;
        Object.assign(
            finger,
            stickMotion(
                x,
                y,
                sprint >= 0 && finger.name === "left",
                finger.running
            )
        );
        emit(snapshot());
        return finger;
    };
    const has = (name: string) =>
        Array.from(held.values()).some((f) => f.name === name);
    return {
        snapshot,
        move,
        has,
        down(id: number, name: string, x = 0, y = 0) {
            if (held.has(id) || !Number.isFinite(x) || !Number.isFinite(y))
                return;
            if (name === "left" || name === "right") {
                if (has(name)) return;
            } else if (!PAD_BUTTONS.includes(name)) return;
            held.set(id, { name, ...stickMotion(0, 0, false, false) });
            return move(id, x, y);
        },
        up(id: number) {
            if (held.delete(id)) emit(snapshot());
        },
        setSprint(name?: string) {
            const next = PAD_BUTTONS.indexOf(name ?? "");
            if (next === sprint) return;
            sprint = next;
            for (const f of held.values())
                if (f.name === "left")
                    f.running =
                        sprint >= 0 && Math.hypot(f.dx, f.dy) >= JOG_RADIUS;
            emit(snapshot());
        },
        clear() {
            held.clear();
            emit(snapshot());
        },
    };
}
