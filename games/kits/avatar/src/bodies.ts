/**
 * Do the bodies in a game move like bodies? What can be told from where
 * their joints are, picture by picture: the things a player sees first
 * and can't name. A joint that is somewhere else from one picture to the
 * next, because a clip was cut into another or a pose was set instead of
 * reached. And a body that goes over the ground while neither foot stands
 * on it. A running body that folds at the waist. No renderer here, so a
 * test can ask the same of poses it makes up.
 *
 * The kit's own avatars are watched by themselves while `oncyber check`
 * plays the game; bodies a game draws in its own way are shown to
 * `bodyWatch()`. See docs/games/bodies.md.
 */

export interface Point {
    x: number;
    y: number;
    z: number;
}

/** Where the joints of one body are in the world (m), by their VRM names.
 * Those that lead: hips, chest, head, and of both sides Hand, LowerLeg
 * (the knee), Foot (the ankle) and Toes. */
export type Joints = Record<string, Point | null | undefined>;

export interface Seen {
    /** What they are doing, for the report: a clip or a move, "run", "kick". */
    doing?: string;
    /** How tall they are (m); a body half the size may leap half as far. */
    tall?: number;
    /** Which way they face (rad about y). With it a quick turn is no leap,
     * unless it is made in one picture. */
    facing?: number;
    /** In the air, or taken along by something (a boat, a board): their
     * feet need not stand. */
    carried?: boolean;
}

export interface BodyReport {
    /** How many bodies were looked at. */
    bodies: number;
    /** For how long, all of them together, in pictures close enough
     * together to judge (s). A machine that draws 30 a second gives none. */
    seconds: number;
    /** What leapt, by what they were doing, the furthest first. */
    leaps: {
        doing: string;
        /** The joint that went furthest, or "body" when all of it did; how
         * far (cm for a body of 1.75 m), and when that was: seconds since
         * this body was first seen. */
        joint: string;
        cm: number;
        at: number;
        times: number;
    }[];
    /** On the move without a foot that stands, the longest first: for how
     * long (s) and how fast (m/s). */
    glides: { doing: string; seconds: number; speed: number }[];
    /** Repeated or sustained folds during ground travel. Optional so a new
     * check can still read a report from an older game. */
    folds?: {
        doing: string;
        times: number;
        degrees: number;
        swing: number;
        seconds: number;
        at: number;
    }[];
    /** All the time they were on the move on their own feet (s). */
    moving: number;
}

export interface BodyWatch {
    /**
     * One body as it is drawn, once a picture: `seconds` after the picture
     * before. `who` is any name that stays theirs.
     */
    see(
        who: string | number,
        joints: Joints,
        seconds: number,
        seen?: Seen
    ): void;
    /** Another body from here on, or put somewhere else on purpose. */
    cut(who: string | number): void;
    report(): BodyReport;
}

/** The height the lengths below are for (m). */
const TALL = 1.75;
/** Pictures closer together than this are one, further apart nobody can
 * tell a leap from a quick move (s). */
const SOON = 0.0065,
    LATE = 0.021;
/** Further than this in one picture they were put there (m). */
const PUT = 1;
/**
 * So far a joint may leap in a picture of a 60th of a second (cm). The
 * lobby's own clips and the changes between them stay under 6 in the trunk,
 * under 23 in the legs and under 25 in the hands. In a longer picture a
 * quick move goes further, a cut does not.
 */
const MOST = [
    { of: /^(hips|spine|chest|upperChest|neck|head)$/, cm: 10 },
    { of: /(Leg|Foot|Toes)$/, cm: 26 },
    { of: /./, cm: 30 },
];
const most = (name: string, took: number) =>
    MOST.find(({ of }) => of.test(name))!.cm * Math.max(1, (took * 60) ** 2);
/** The whole body leaps when the hips do by this share of what the rest does. */
const WHOLE = 0.7;
/** So far a body may turn in a picture of a 60th of a second (rad). The
 * lobby's walk begins a half turn with 60 degrees. */
const TURNS = 1.3;
/** What leaps within this is the same leap (s). */
const AGAIN = 0.15;
/** Fewer than this are nothing to write home about. */
const FEW = 3;

const FEET = ["leftFoot", "rightFoot", "leftToes", "rightToes"];
/** Slower than this they are not on the move (m/s). */
const GOES = 1;
/** In a second on the move the stiller foot is slower than this share of
 * the body's own speed for a quarter of the time: at any pace the lobby's
 * is under 0.22 then, somebody who stands and glides is at 1. */
const STANDS = 0.45;
const SPELL = 1;
/** Gliding for less than this all together is let go (s). */
const SHORT = 1.5;

interface Picture {
    joints: Record<string, Point>;
    took: number;
    doing: string;
    facing?: number;
}
interface Body {
    past: Picture[];
    waited: number;
    /** Seconds since it was first seen, and when it last leapt. */
    clock: number;
    leapt: number;
    /** Inclination is independent of heading, including during a turn. */
    bends: { at: number; degrees: number }[];
    folded: number;
    /** The last second on the move: how still the stiller foot was. */
    steps: { still: number; speed: number; took: number }[];
}

const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The same pictures of a body that faced one way all along. */
function unturned(past: Picture[]): Picture[] {
    const turned = past.every(
        ({ joints, facing, took }, i) =>
            joints.hips &&
            facing !== undefined &&
            (!i ||
                Math.abs(angle(facing - past[i - 1].facing!)) <=
                    TURNS * Math.max(1, took * 60))
    );
    if (!turned) return past;
    return past.map((picture) => {
        const { hips } = picture.joints;
        const back = past[0].facing! - picture.facing!;
        const s = Math.sin(back),
            c = Math.cos(back);
        const joints: Record<string, Point> = {};
        for (const name in picture.joints) {
            const { x, y, z } = picture.joints[name];
            const dx = x - hips.x,
                dz = z - hips.z;
            joints[name] = {
                x: hips.x + dx * c + dz * s,
                y,
                z: hips.z + dz * c - dx * s,
            };
        }
        return { ...picture, joints };
    });
}

/**
 * How far a joint leaps over four pictures (m). A leap is two changes of
 * speed, one straight after and against the other: out of its way and back,
 * or put somewhere else. A kick, a landing, a start are one change, however
 * hard: they give nothing.
 */
function leap([a, b, c, d]: Picture[], name: string) {
    const [p, q, r, s] = [a, b, c, d].map((picture) => picture.joints[name]);
    if (!p || !q || !r || !s) return 0;
    let against = 0;
    for (const axis of ["x", "y", "z"] as const) {
        const before = (q[axis] - p[axis]) / b.took,
            between = (r[axis] - q[axis]) / c.took,
            after = (s[axis] - r[axis]) / d.took;
        against -= (between - before) * (after - between);
    }
    return Math.sqrt(
        (Math.max(0, against) * (b.took + c.took) * (c.took + d.took)) / 4
    );
}

// Only judge upright travel on the ground. A slide, a dive, a landing
// or a player leaning down to reach the ground is a different movement.
const RUN = 1.5,
    LEAN = 58,
    SWING = 45,
    WINDOW = 0.25;
type Fold = NonNullable<BodyReport["folds"]>[number];

function posture(body: Body, size: number, folds: Map<string, Fold>) {
    const [before, now] = body.past.slice(-2);
    const { hips, neck, upperChest, chest, head } = now.joints;
    const top = neck ?? upperChest ?? chest ?? head;
    const feet = FEET.flatMap((name) => now.joints[name]?.y ?? []);
    if (
        !before.joints.hips ||
        !hips ||
        !top ||
        !feet.length ||
        hips.y - Math.min(...feet) < 0.3 * TALL * size ||
        far(hips, before.joints.hips) < RUN * now.took * size ||
        Math.hypot(top.x - hips.x, top.y - hips.y, top.z - hips.z) < 0.08 * size
    ) {
        body.bends.length = 0;
        return;
    }
    const degrees =
        (Math.atan2(far(top, hips), top.y - hips.y) * 180) / Math.PI;
    const { bends, clock } = body;
    while (bends.length && clock - bends[0].at > WINDOW + 1e-9) bends.shift();
    // Compare with the least bent recent frame. Recovering from a lean
    // must not extend an incident for another quarter second.
    let swing = 0;
    for (const prior of bends) swing = Math.max(swing, degrees - prior.degrees);
    bends.push({ at: clock, degrees });
    if (degrees <= LEAN && swing <= SWING) return;
    const doing = now.doing;
    const hit = folds.get(doing) ?? {
        doing,
        times: 0,
        degrees: 0,
        swing: 0,
        seconds: 0,
        at: clock,
    };
    if (clock - body.folded > AGAIN) hit.times++;
    body.folded = clock;
    if (degrees > hit.degrees) hit.at = clock;
    hit.degrees = Math.max(hit.degrees, degrees);
    hit.swing = Math.max(hit.swing, swing);
    hit.seconds += now.took;
    folds.set(doing, hit);
}

export function createBodyWatch(): BodyWatch {
    const bodies = new Map<string | number, Body>();
    const leaps = new Map<string, BodyReport["leaps"][number]>();
    const folds = new Map<string, Fold>();
    const glides = new Map<string, { seconds: number; way: number }>();
    let judged = 0,
        moving = 0;

    function leapt(body: Body, size: number) {
        const past = unturned(body.past);
        const took = (past[1].took + past[2].took + past[3].took) / 3;
        let worst = 0,
            joint = "",
            cm = 0,
            hips = 0;
        for (const name in past[3].joints) {
            const went = (leap(past, name) * 100) / size;
            const over = went / most(name, took);
            if (name === "hips") hips = went;
            if (over > worst) (worst = over), (joint = name), (cm = went);
        }
        if (worst <= 1) return;
        if (hips > cm * WHOLE) joint = "body";
        const from = past[0].doing,
            to = past[3].doing;
        const doing = from === to ? to : `${from} to ${to}`;
        const at = body.clock;
        const said = leaps.get(doing) ?? {
            doing,
            joint,
            cm: 0,
            at,
            times: 0,
        };
        if (at - body.leapt > AGAIN) {
            said.times++;
            body.leapt = at;
        }
        if (cm > said.cm) Object.assign(said, { joint, cm, at });
        // (The same leap still, and by now they do something else.)
        if (said.times) leaps.set(doing, said);
    }

    function stepped(body: Body, size: number) {
        const [before, now] = body.past.slice(-2);
        if (!before?.joints.hips || !now.joints.hips) return;
        const { took } = now;
        const speed = far(now.joints.hips, before.joints.hips) / took / size;
        const feet = FEET.filter(
            (name) => now.joints[name] && before.joints[name]
        );
        if (speed < GOES || !feet.length) return void (body.steps.length = 0);
        moving += took;
        const still =
            Math.min(
                ...feet.map((name) =>
                    far(now.joints[name], before.joints[name])
                )
            ) /
            took /
            size;
        body.steps.push({ still: still / speed, speed, took });
        const spell = body.steps.reduce((sum, step) => sum + step.took, 0);
        if (spell < SPELL) return;
        const sorted = body.steps
            .map((step) => step.still)
            .sort((a, b) => a - b);
        if (sorted[sorted.length >> 2] > STANDS) {
            const said = glides.get(now.doing) ?? { seconds: 0, way: 0 };
            for (const step of body.steps) {
                said.seconds += step.took;
                said.way += step.speed * size * step.took;
            }
            glides.set(now.doing, said);
            body.steps.length = 0;
        } else body.steps.shift();
    }

    return {
        see(who, joints, seconds, seen = {}) {
            const { doing = "", tall = TALL, facing, carried } = seen;
            if (!(seconds > 0)) return;
            let body = bodies.get(who);
            if (!body) {
                body = {
                    past: [],
                    waited: 0,
                    clock: 0,
                    leapt: -1,
                    steps: [],
                    bends: [],
                    folded: -1,
                };
                bodies.set(who, body);
            }
            body.waited += seconds;
            if (body.past.length && body.waited < SOON) return;
            const took = body.waited;
            body.waited = 0;
            body.clock += took;
            const size = Math.max(0.05, tall / TALL);
            const now: Picture = { joints: {}, took, doing, facing };
            for (const name in joints) {
                const p = joints[name];
                if (p && Number.isFinite(p.x + p.y + p.z))
                    now.joints[name] = { x: p.x, y: p.y, z: p.z };
            }
            const last = body.past[body.past.length - 1];
            const put =
                last?.joints.hips &&
                now.joints.hips &&
                far(last.joints.hips, now.joints.hips) > PUT * size;
            if (took > LATE || put) body.past.length = 0;
            body.past.push(now);
            if (body.past.length > 4) body.past.shift();
            if (body.past.length === 4) {
                judged += took;
                leapt(body, size);
            }
            if (carried || body.past.length < 2) {
                body.steps.length = body.bends.length = 0;
                body.folded = -1;
            } else {
                posture(body, size, folds);
                stepped(body, size);
            }
        },
        cut(who) {
            const body = bodies.get(who);
            if (body) {
                body.past.length = body.steps.length = body.bends.length = 0;
                body.folded = -1;
                body.waited = 0;
            }
        },
        report() {
            const round = (value: number) => Math.round(value * 10) / 10;
            return {
                bodies: bodies.size,
                seconds: round(judged),
                leaps: [...leaps.values()]
                    .sort((a, b) => b.cm - a.cm)
                    .map((said) => ({
                        ...said,
                        cm: Math.round(said.cm),
                        at: round(said.at),
                    })),
                glides: [...glides]
                    .map(([doing, { seconds, way }]) => ({
                        doing,
                        seconds: round(seconds),
                        speed: round(way / seconds),
                    }))
                    .sort((a, b) => b.seconds - a.seconds),
                folds: [...folds.values()]
                    .sort((a, b) => b.degrees - a.degrees)
                    .map((hit) => ({
                        ...hit,
                        degrees: Math.round(hit.degrees),
                        swing: Math.round(hit.swing),
                        seconds: Math.round(hit.seconds * 1000) / 1000,
                        at: round(hit.at),
                    })),
                moving: round(moving),
            };
        },
    };
}

/**
 * The watch of this page, for the check to read: null unless the page was
 * opened with ?check. Show it every body the game poses and draws without
 * the kit's `createAvatar`.
 */
export function bodyWatch(): BodyWatch | null {
    const scope = globalThis as any;
    if (!/[?&]check\b/.test(String(scope.location?.search ?? ""))) return null;
    return (scope.__oncyberBodies ??= createBodyWatch());
}

const SHOWN = 3;
/** What there is to say about a report: advice, nothing that blocks. */
export function bodyFindings(report: BodyReport | null | undefined) {
    const findings: { code: string; message: string }[] = [];
    if (!report) return findings;
    const list = (all: string[]) =>
        all.slice(0, SHOWN).join("; ") +
        (all.length > SHOWN ? `; and ${all.length - SHOWN} more` : "");
    const named = (doing: string) => (doing ? `in ${doing} ` : "");
    const sum = (all: number[]) => all.reduce((a, b) => a + b, 0);
    const times = sum(report.leaps.map((leap) => leap.times));
    if (times >= FEW) {
        const whole = report.leaps.some(({ joint }) => joint === "body");
        const part = report.leaps.some(({ joint }) => joint !== "body");
        const said = report.leaps.map(
            ({ doing, joint, cm, times, at }) =>
                `${named(doing)}the ${
                    joint === "body" ? "whole body" : joint
                } by ${cm} cm (${
                    times > 1 ? `${times} times, the furthest ` : ""
                }${at} s after they came in)`
        );
        const advice = [
            part &&
                "Carry each movement into the next (`createCarry`), and turn a body round over a few pictures, never in one.",
            whole &&
                "A game that moves in steps of its own draws a body between two steps, where the time of the picture is.",
        ];
        findings.push({
            code: "BODY_LEAPS",
            message: `a body leaps from one picture to the next, ${times} times in ${
                report.seconds
            } s: ${list(said)}. ${advice
                .filter(Boolean)
                .join(" ")} See docs/games/bodies.md`,
        });
    }
    const folds = report.folds ?? [];
    if (
        sum(folds.map((f) => f.times)) >= FEW ||
        sum(folds.map((f) => f.seconds)) >= 0.12
    ) {
        const said = folds.map(
            ({ doing, degrees, swing, at }) =>
                `${named(
                    doing
                )}${degrees}° from upright at ${at} s (swing up to ${swing}° in 0.25 s)`
        );
        findings.push({
            code: "BODY_FOLDS",
            message: `a running body folds at the waist: ${list(
                said
            )}. Draw velocity and direction between steps along with position. See docs/games/bodies.md`,
        });
    }
    const slid = sum(report.glides.map(({ seconds }) => seconds));
    if (slid >= SHORT)
        findings.push({
            code: "BODY_GLIDES",
            message: `bodies go over the ground on feet that never stand on it, for ${
                Math.round(slid * 10) / 10
            } of ${report.moving} s on the move: ${list(
                report.glides.map(
                    ({ doing, seconds, speed }) =>
                        `${named(doing)}at ${speed} m/s for ${seconds} s`
                )
            )}. Tell the kit how fast they go, every frame (\`motion.speed\`, m/s), or that something takes them along (\`motion.carried\`). See docs/games/bodies.md`,
        });
    return findings;
}
