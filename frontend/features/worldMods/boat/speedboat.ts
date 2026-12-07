import { Group, Mesh, type Object3D } from "three/webgpu";
import { Painted, paintedMaterial, type Point } from "../lowPoly/painted";
import { HELM_WHEEL, wheelPlacement } from "./helmPose";

/**
 * A boat a visitor can drive (drivableBoat.ts). Its bow points along its
 * +x, starboard is +z and y = 0 is its waterline.
 */
export type BoatModel = {
    object: Object3D;
    /** Extent from the origin: bow, stern and half the beam. */
    hull: { bow: number; stern: number; halfBeam: number; rideHeight: number };
    /** Where the driver's feet go, in the boat's axes. */
    helm: [number, number, number];
    /** Sizes the wheel and its console for a driver this tall. */
    fitDriver(height: number): void;
    /** Turns the wheel: 1 is hard to port (left), -1 hard to starboard. */
    setWheel(steer: number): void;
    dispose(): void;
};

export type SpeedboatColors = {
    hull: number;
    /** The lit stripe along the hull and down the foredeck. */
    stripe: number;
    /** The lit line at the waterline, the windscreen and the dials. */
    glow: number;
    deck: number;
    floor: number;
    seat: number;
    dark: number;
};

export const NEON_SPEEDBOAT: SpeedboatColors = {
    hull: 0xf1ecff,
    stripe: 0xff4fd8,
    glow: 0x4fe3ff,
    deck: 0x1c1038,
    floor: 0x34215e,
    seat: 0xb23cff,
    dark: 0x0d0818,
};

/** The driver height the helm is modelled for; fitDriver scales from it. */
const DRIVER = 2.85;
const FLOOR = 0.5;
const HELM_X = -0.5;
/** How far the walkable edge of the deck sits inside the hull's side. */
const GUNWALE = 0.26;

/**
 * Cross-sections from stern to bow: where the deck edge (sheer), the turn
 * of the hull at the water (chine) and the keel are.
 */
const STATIONS: {
    x: number;
    sheerZ: number;
    sheerY: number;
    chineZ: number;
    chineY: number;
    keelY: number;
}[] = [
    {
        x: -4.8,
        sheerZ: 1.72,
        sheerY: 1.15,
        chineZ: 1.5,
        chineY: 0.06,
        keelY: -0.34,
    },
    {
        x: -4.55,
        sheerZ: 1.74,
        sheerY: 1.15,
        chineZ: 1.52,
        chineY: 0.06,
        keelY: -0.35,
    },
    {
        x: -2.0,
        sheerZ: 1.9,
        sheerY: 1.16,
        chineZ: 1.66,
        chineY: 0.05,
        keelY: -0.4,
    },
    {
        x: 0.6,
        sheerZ: 1.88,
        sheerY: 1.2,
        chineZ: 1.58,
        chineY: 0.07,
        keelY: -0.42,
    },
    {
        x: 2.4,
        sheerZ: 1.68,
        sheerY: 1.26,
        chineZ: 1.28,
        chineY: 0.14,
        keelY: -0.4,
    },
    {
        x: 4.0,
        sheerZ: 1.25,
        sheerY: 1.35,
        chineZ: 0.85,
        chineY: 0.28,
        keelY: -0.3,
    },
    {
        x: 5.3,
        sheerZ: 0.66,
        sheerY: 1.46,
        chineZ: 0.36,
        chineY: 0.5,
        keelY: -0.08,
    },
    {
        x: 6.2,
        sheerZ: 0.03,
        sheerY: 1.56,
        chineZ: 0.02,
        chineY: 0.95,
        keelY: 0.55,
    },
];
/** The cockpit runs between these stations; forward of it is foredeck. */
const COCKPIT: [number, number] = [1, 4];
/** Bands down the hull's side, from the deck edge (0) to the water (1). */
const SIDE_BANDS: [number, number, keyof SpeedboatColors, number][] = [
    [0, 0.16, "hull", 0],
    [0.16, 0.3, "stripe", 1],
    [0.3, 0.86, "hull", 0],
    [0.86, 1, "glow", 0.9],
];

const lerp = (a: Point, b: Point, t: number): Point => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
];

function paintHull(paint: Painted, colors: SpeedboatColors) {
    // every face of the hull turns away from a point deep inside it
    paint.facing([0.5, 0.45, 0]);
    const last = STATIONS.length - 1;
    for (let i = 0; i < last; i++) {
        const a = STATIONS[i];
        const b = STATIONS[i + 1];
        for (const side of [-1, 1]) {
            const sheerA: Point = [a.x, a.sheerY, a.sheerZ * side];
            const sheerB: Point = [b.x, b.sheerY, b.sheerZ * side];
            const chineA: Point = [a.x, a.chineY, a.chineZ * side];
            const chineB: Point = [b.x, b.chineY, b.chineZ * side];
            for (const [from, to, color, glow] of SIDE_BANDS)
                paint.quad(
                    lerp(sheerA, chineA, from),
                    lerp(sheerB, chineB, from),
                    lerp(sheerB, chineB, to),
                    lerp(sheerA, chineA, to),
                    colors[color],
                    glow
                );
            paint.quad(
                chineA,
                chineB,
                [b.x, b.keelY, 0],
                [a.x, a.keelY, 0],
                colors.dark
            );
        }
    }
    // transom
    const stern = STATIONS[0];
    paint.quad(
        [stern.x, stern.sheerY, -stern.sheerZ],
        [stern.x, stern.sheerY, stern.sheerZ],
        [stern.x, stern.chineY, stern.chineZ],
        [stern.x, stern.chineY, -stern.chineZ],
        colors.hull
    );
    paint.tri(
        [stern.x, stern.chineY, -stern.chineZ],
        [stern.x, stern.chineY, stern.chineZ],
        [stern.x, stern.keelY, 0],
        colors.dark
    );

    // decks face up: turn them away from a point far below
    paint.facing([0, -50, 0]);
    const inner = (i: number) => Math.max(STATIONS[i].sheerZ - GUNWALE, 0.01);
    for (let i = 0; i < last; i++) {
        const a = STATIONS[i];
        const b = STATIONS[i + 1];
        for (const side of [-1, 1]) {
            // the deck's edge
            paint.quad(
                [a.x, a.sheerY, a.sheerZ * side],
                [b.x, b.sheerY, b.sheerZ * side],
                [b.x, b.sheerY, inner(i + 1) * side],
                [a.x, a.sheerY, inner(i) * side],
                colors.deck
            );
            if (i >= COCKPIT[0] && i < COCKPIT[1]) continue;
            // closed deck: aft of the cockpit, and the crowned foredeck
            // with a lit spine
            const crown = i < COCKPIT[0] ? 0 : 0.1;
            const spine = i < COCKPIT[0] ? 0 : 0.3;
            const edgeA: Point = [a.x, a.sheerY, inner(i) * side];
            const edgeB: Point = [b.x, b.sheerY, inner(i + 1) * side];
            const midA: Point = [a.x, a.sheerY + crown, 0];
            const midB: Point = [
                b.x,
                b.sheerY + (i + 1 === last ? 0 : crown),
                0,
            ];
            const spineA = lerp(midA, edgeA, spine);
            const spineB = lerp(midB, edgeB, spine);
            paint.quad(edgeA, edgeB, spineB, spineA, colors.deck);
            if (spine) paint.quad(spineA, spineB, midB, midA, colors.stripe, 1);
        }
    }
    // the cockpit: floor, and walls that face into it
    for (let i = COCKPIT[0]; i < COCKPIT[1]; i++) {
        const a = STATIONS[i];
        const b = STATIONS[i + 1];
        paint.facing([0, -50, 0]);
        paint.quad(
            [a.x, FLOOR, -inner(i)],
            [b.x, FLOOR, -inner(i + 1)],
            [b.x, FLOOR, inner(i + 1)],
            [a.x, FLOOR, inner(i)],
            colors.floor
        );
        paint.facing([(a.x + b.x) / 2, 0.6, 0], true);
        for (const side of [-1, 1])
            paint.quad(
                [a.x, a.sheerY, inner(i) * side],
                [b.x, b.sheerY, inner(i + 1) * side],
                [b.x, FLOOR, inner(i + 1) * side],
                [a.x, FLOOR, inner(i) * side],
                colors.deck
            );
    }
    const [aft, fore] = COCKPIT.map((i) => STATIONS[i]);
    const [aftZ, foreZ] = COCKPIT.map(inner);
    paint.facing([0, 0.6, 0], true);
    paint.quad(
        [aft.x, aft.sheerY, -aftZ],
        [aft.x, aft.sheerY, aftZ],
        [aft.x, FLOOR, aftZ],
        [aft.x, FLOOR, -aftZ],
        colors.deck
    );
    paint.quad(
        [fore.x, fore.sheerY, -foreZ],
        [fore.x, fore.sheerY, foreZ],
        [fore.x, FLOOR, foreZ],
        [fore.x, FLOOR, -foreZ],
        colors.deck
    );
    paint.tri(
        [fore.x, fore.sheerY, -foreZ],
        [fore.x, fore.sheerY, foreZ],
        [fore.x, fore.sheerY + 0.1, 0],
        colors.deck
    );
    paint.facing(null);
}

function paintFittings(paint: Painted, colors: SpeedboatColors) {
    // a seat behind the driver and a bench across the stern
    paint.box(
        [HELM_X - 1.3, FLOOR, -0.7],
        [HELM_X - 0.75, FLOOR + 0.85, 0.7],
        colors.deck,
        0,
        { color: colors.seat, glow: 0.35 }
    );
    paint.box(
        [-4.5, FLOOR, -1.35],
        [-3.75, FLOOR + 0.55, 1.35],
        colors.deck,
        0,
        {
            color: colors.seat,
            glow: 0.35,
        }
    );
    // the outboard: cowl, a lit band round it, and its leg in the water
    paint.box([-5.6, 0.95, -0.38], [-4.86, 1.9, 0.38], colors.dark);
    paint.box([-5.62, 1.5, -0.4], [-4.84, 1.62, 0.4], colors.glow, 1);
    paint.box([-5.32, -0.55, -0.12], [-5.06, 0.95, 0.12], colors.dark);
    // a wing over the stern on two raked fins, lit along its trailing edge
    for (const side of [-1, 1])
        paint.beam(
            [-4.35, 1.15, 1.5 * side],
            [-5.05, 2.2, 1.5 * side],
            0.13,
            colors.dark
        );
    paint.box([-5.4, 2.18, -1.78], [-4.82, 2.26, 1.78], colors.deck);
    paint.box([-5.46, 2.19, -1.78], [-5.4, 2.25, 1.78], colors.stripe, 1);
    // running lights: red to port, green to starboard, lit astern
    paint.box([4.55, 1.4, -1.0], [4.8, 1.52, -0.86], 0xff3340, 1);
    paint.box([4.55, 1.4, 0.86], [4.8, 1.52, 1.0], 0x3dff8a, 1);
    paint.box([-4.82, 1.19, -1.5], [-4.7, 1.27, -1.1], colors.stripe, 1);
    paint.box([-4.82, 1.19, 1.1], [-4.7, 1.27, 1.5], colors.stripe, 1);
}

/** The console the wheel stands on, from the driver's feet (x forward). */
function paintConsole(paint: Painted, colors: SpeedboatColors) {
    // a dark plinth, and a body that narrows toward the dash
    paint.box([1.0, 0, -0.62], [1.86, 0.45, 0.62], colors.dark);
    const low: Point[] = [
        [0.95, 0.45, -0.8],
        [1.9, 0.45, -0.8],
        [1.9, 0.45, 0.8],
        [0.95, 0.45, 0.8],
    ];
    const high: Point[] = [
        [1.02, 1.6, -0.66],
        [1.9, 1.6, -0.58],
        [1.9, 1.6, 0.58],
        [1.02, 1.6, 0.66],
    ];
    paint.facing([1.45, 1, 0]);
    for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        // a lit band under the dash, the hull's colour below it
        const split = (t: number): [Point, Point] => [
            lerp(low[i], high[i], t),
            lerp(low[j], high[j], t),
        ];
        const [a0, b0] = split(0);
        const [a1, b1] = split(0.82);
        const [a2, b2] = split(0.9);
        const [a3, b3] = split(1);
        paint.quad(a0, b0, b1, a1, colors.hull);
        paint.quad(a1, b1, b2, a2, colors.stripe, 1);
        paint.quad(a2, b2, b3, a3, colors.deck);
    }
    paint.quad(high[0], high[1], high[2], high[3], colors.dark);
    // dials
    paint.facing([3, 1.3, 0]);
    paint.quad(
        [0.97, 0.95, -0.5],
        [0.97, 0.95, 0.5],
        [1.0, 1.3, 0.48],
        [1.0, 1.3, -0.48],
        colors.glow,
        0.85
    );
    // the windscreen: a front pane and two swept back
    paint.facing([0.6, 1.9, 0]);
    const sill: Point[] = [
        [1.2, 1.6, -0.66],
        [1.9, 1.6, -0.55],
        [1.9, 1.6, 0.55],
        [1.2, 1.6, 0.66],
    ];
    const rim: Point[] = [
        [1.12, 2.2, -0.64],
        [1.62, 2.42, -0.5],
        [1.62, 2.42, 0.5],
        [1.12, 2.2, 0.64],
    ];
    for (let i = 0; i < 3; i++)
        paint.quad(sill[i], sill[i + 1], rim[i + 1], rim[i], colors.glow, 0.5);
    paint.facing(null);
}

/**
 * The wheel, turning about its own +x (which the mount points at the
 * driver); its top, marked with a lit grip, is its -y.
 */
function paintWheel(paint: Painted, colors: SpeedboatColors, radius: number) {
    const segments = 14;
    const at = (i: number): Point => {
        const angle = (i / segments) * Math.PI * 2;
        return [0, -Math.cos(angle) * radius, Math.sin(angle) * radius];
    };
    for (let i = 0; i < segments; i++) {
        const top = i === 0 || i === segments - 1;
        paint.beam(
            at(i),
            at(i + 1),
            0.055,
            top ? colors.stripe : colors.hull,
            top ? 1 : 0
        );
    }
    for (const i of [0, 5, 9])
        paint.beam([-0.02, 0, 0], at(i), 0.04, colors.dark);
    paint.box([-0.06, -0.07, -0.07], [0.03, 0.07, 0.07], colors.glow, 0.8);
    // the column, down into the console
    paint.beam([-0.04, 0, 0], [-0.42, 0, 0], 0.07, colors.dark);
}

/**
 * A small centre-console speedboat, made in code: about 11 units long for
 * drivers about 2.85 tall, a few hundred flat-coloured triangles in two
 * draws (the hull and the wheel) and no files to download.
 */
export function createSpeedboat(
    colors: SpeedboatColors = NEON_SPEEDBOAT
): BoatModel {
    const material = paintedMaterial("SpeedboatMaterial");
    const object = new Group();
    object.name = "speedboat";

    const hullPaint = new Painted();
    paintHull(hullPaint, colors);
    paintFittings(hullPaint, colors);
    const hull = new Mesh(hullPaint.build(), material);
    hull.name = "speedboatHull";
    object.add(hull);

    // the helm is sized to the driver, from where they stand
    const station = new Group();
    station.name = "speedboatHelm";
    station.position.set(HELM_X, FLOOR, 0);
    object.add(station);
    const consolePaint = new Painted();
    paintConsole(consolePaint, colors);
    const console_ = new Mesh(consolePaint.build(), material);
    console_.name = "speedboatConsole";
    station.add(console_);

    const placement = wheelPlacement(DRIVER);
    const mount = new Group();
    mount.position.set(...placement.hub);
    // the wheel's +x becomes its axis, pointing back at the driver
    mount.rotation.z = Math.PI - placement.tilt;
    station.add(mount);
    const wheelPaint = new Painted();
    paintWheel(wheelPaint, colors, placement.radius);
    const wheel = new Mesh(wheelPaint.build(), material);
    wheel.name = "speedboatWheel";
    mount.add(wheel);

    const first = STATIONS[0];
    const lastStation = STATIONS[STATIONS.length - 1];
    return {
        object,
        hull: {
            bow: lastStation.x,
            stern: -first.x,
            halfBeam: Math.max(...STATIONS.map((station) => station.sheerZ)),
            rideHeight: 0.06,
        },
        helm: [HELM_X, FLOOR, 0],
        fitDriver(height) {
            const scale = Math.min(1.3, Math.max(0.6, height / DRIVER));
            station.scale.setScalar(Number.isFinite(scale) ? scale : 1);
        },
        setWheel(steer) {
            wheel.rotation.x =
                Math.min(1, Math.max(-1, steer || 0)) * HELM_WHEEL.turn;
        },
        dispose() {
            object.removeFromParent();
            for (const mesh of [hull, console_, wheel]) mesh.geometry.dispose();
            material.dispose();
        },
    };
}
