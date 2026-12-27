/*
 * Glass under a pointer. A light in it goes along with the pointer, the rim
 * catches it right there and once more on the far side, as a drop of water
 * does. A small piece also leans over and swells a little, gives way under a
 * press, and comes to rest after a moment. All of it hangs on springs, so a
 * quick pass over a button and a slow one don't look the same.
 */

/** A value on a spring: where it is and how fast it goes. */
type Spring = { at: number; by: number };
type Hang = { stiff: number; damp: number };
const LIGHT: Hang = { stiff: 260, damp: 26 };
const GLOW: Hang = { stiff: 140, damp: 22 };
/** Loose enough to swing past its place once. */
const DROP: Hang = { stiff: 300, damp: 17 };

/** The round buttons; what is wider moves less, a bar not at all. */
const ROUND = 48;
/** In px, toward the pointer. */
const LEAN = 2.6;
const SWELL = 0.055;
const PRESS = 0.075;
/** The most it is drawn out along the way the pointer goes. */
const DRAWN = 0.05;
/** One step of the springs, so a slow page doesn't throw them off. */
const STEP = 1 / 120;

const PARTS = ["x", "y", "lit", "leanX", "leanY", "size"] as const;
type Part = (typeof PARTS)[number];
const HANGS: Record<Part, Hang> = {
    x: LIGHT,
    y: LIGHT,
    lit: GLOW,
    leanX: DROP,
    leanY: DROP,
    size: DROP,
};
/** Close enough to its place to be called still. */
const FINE: Record<Part, number> = {
    x: 0.5,
    y: 0.5,
    lit: 0.01,
    leanX: 0.05,
    leanY: 0.05,
    size: 0.001,
};
const REST: Record<Part, number> = {
    x: 0,
    y: 0,
    lit: 0,
    leanX: 0,
    leanY: 0,
    size: 1,
};

type BendMore = (glass: HTMLElement, lit: number) => void;

/** What the styles of the light read (./clearGlass). */
const LIT = [
    "--light",
    "--light-x",
    "--light-y",
    "--side-x",
    "--side-y",
    "--lit",
];

class Touch {
    at = {} as Record<Part, Spring>;
    to = { ...REST };
    /** How much of the moving it does, from 0 to 1. */
    give = 0;
    /** The size of the glass, as it was when it was last pointed at. */
    private wide = 1;
    private tall = 1;

    constructor(
        /** Wears the light. */
        private glass: HTMLElement,
        /** What is pointed at, which moves with everything on it. */
        private host: HTMLElement,
        private bendMore: BendMore
    ) {
        for (const part of PARTS) this.at[part] = { at: REST[part], by: 0 };
        host.addEventListener("pointerenter", this.point);
        host.addEventListener("pointermove", this.point);
        host.addEventListener("pointerdown", this.press);
        host.addEventListener("pointerup", this.point);
        host.addEventListener("pointerleave", this.leave);
        host.addEventListener("pointercancel", this.leave);
    }

    /** How far a point is to one side of the middle, from -1 to 1. */
    private side(at: number, size: number) {
        return Math.max(-1, Math.min(1, (2 * at) / size - 1));
    }
    private point = (event: PointerEvent) => {
        if (event.type !== "pointerdown" && event.pointerType === "touch")
            return void this.leave();
        const { left, top, width, height } = this.glass.getBoundingClientRect();
        if (!width) return;
        const { at, to } = this;
        to.x = event.clientX - left;
        to.y = event.clientY - top;
        // It comes in where the pointer does.
        if (at.lit.at < 0.05) {
            at.x = { at: to.x, by: 0 };
            at.y = { at: to.y, by: 0 };
        }
        to.lit = 1;
        const still =
            this.host.tagName === "FORM" ||
            matchMedia("(prefers-reduced-motion: reduce)").matches;
        this.give = still ? 0 : Math.min(1, ROUND / width);
        this.wide = width;
        this.tall = height;
        to.leanX = this.side(to.x, width) * LEAN * this.give;
        to.leanY = this.side(to.y, height) * LEAN * this.give;
        to.size = 1 + SWELL * this.give;
        this.glass.style.setProperty("--light", `${Math.round(height)}px`);
        run(this);
    };
    private press = (event: PointerEvent) => {
        this.point(event);
        this.to.size = 1 - PRESS * this.give;
    };
    private leave = () => {
        this.to = { ...REST, x: this.to.x, y: this.to.y };
        run(this);
    };

    /** Goes on by one step; true once everything is in its place. */
    step(seconds: number) {
        let still = true;
        for (const part of PARTS) {
            const spring = this.at[part];
            const { stiff, damp } = HANGS[part];
            const left = this.to[part] - spring.at;
            spring.by += (left * stiff - spring.by * damp) * seconds;
            spring.at += spring.by * seconds;
            if (
                Math.abs(left) > FINE[part] ||
                Math.abs(spring.by) > FINE[part] * 10
            )
                still = false;
        }
        return still;
    }
    draw() {
        const { x, y, lit, leanX, leanY, size } = this.at;
        const { style } = this.glass;
        style.setProperty("--light-x", `${x.at.toFixed(1)}px`);
        style.setProperty("--light-y", `${y.at.toFixed(1)}px`);
        style.setProperty("--lit", Math.max(0, lit.at).toFixed(3));
        style.setProperty("--side-x", this.side(x.at, this.wide).toFixed(3));
        style.setProperty("--side-y", this.side(y.at, this.tall).toFixed(3));
        this.bendMore(this.glass, Math.max(0, Math.min(1, lit.at)));
        if (!this.give) return;
        const drawn = (by: number) =>
            Math.min(DRAWN, Math.abs(by) / 9000) * this.give;
        const wide = drawn(x.by) - drawn(y.by) / 2;
        const tall = drawn(y.by) - drawn(x.by) / 2;
        const { host } = this;
        host.style.translate = `${leanX.at.toFixed(2)}px ${leanY.at.toFixed(
            2
        )}px`;
        host.style.scale = `${(size.at + wide).toFixed(4)} ${(
            size.at + tall
        ).toFixed(4)}`;
        // What is drawn on the glass rides a little further than the glass,
        // and what hangs from it is left behind a little.
        const carry = (by: number) =>
            `${(leanX.at * by).toFixed(2)}px ${(leanY.at * by).toFixed(2)}px`;
        host.style.setProperty("--ride", carry(0.5));
        host.style.setProperty("--lag", carry(-1.3));
    }
    /** Nothing is left of it, so what is still costs nothing. */
    rest() {
        for (const name of LIT) this.glass.style.removeProperty(name);
        this.bendMore(this.glass, 0);
        for (const name of ["translate", "scale", "--ride", "--lag"])
            this.host.style.removeProperty(name);
    }
}

const moving = new Set<Touch>();
let frame = 0;
let before = 0;
function run(touch: Touch) {
    moving.add(touch);
    if (frame) return;
    before = performance.now();
    frame = requestAnimationFrame(tick);
}
function tick(now: number) {
    const steps = Math.min(
        8,
        Math.max(1, Math.round((now - before) / 1000 / STEP))
    );
    before = now;
    for (const touch of [...moving]) {
        let still = false;
        for (let i = 0; i < steps; i++) still = touch.step(STEP);
        if (still && !touch.to.lit) {
            touch.rest();
            moving.delete(touch);
        } else {
            touch.draw();
            // Under a pointer that doesn't move there is nothing to draw.
            if (still) moving.delete(touch);
        }
    }
    frame = moving.size ? requestAnimationFrame(tick) : 0;
}

const touched = new WeakSet<Element>();
/**
 * Lets a piece of glass (`clearGlass`) answer the pointer over it.
 * `bendMore` is told how far it is lit, from 0 to 1.
 */
export function touchGlass(glass: HTMLElement, bendMore: BendMore) {
    if (touched.has(glass) || typeof matchMedia !== "function") return;
    touched.add(glass);
    // Drawn by its own styles; React never looks at it.
    const light = glass.ownerDocument.createElement("i");
    light.className = "glass-light";
    light.setAttribute("aria-hidden", "true");
    glass.append(light);
    const host = glass.closest<HTMLElement>("button, a, form") ?? glass;
    new Touch(glass, host, bendMore);
}
