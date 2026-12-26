// tokens-ok-file: surface pigments, skies and light in the three.js world.
// This module is also copied into the creator's standalone SDK project.
import * as THREE from "three";
import type { Plan } from "./plan";

type Item = Plan["items"][number];
type Paint = THREE.ColorRepresentation;
const { PI, sin, cos } = Math;
const tau = PI * 2;
const cream = 0xfff0c5,
    gold = 0xffb633,
    red = 0xe94548,
    teal = 0x169793;
const iron = 0x36334f,
    wood = 0x99553b,
    brass = 0xc87528,
    white = 0xfffbd4;
const bulb = 0xffe799;

function random(seed: number) {
    return () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
}

/** Paint paths, edging, flower flecks and soft contact shadows once. */
function groundMap(plan: Plan) {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1536;
    const c = canvas.getContext("2d");
    if (!c) return null;
    const rand = random(plan.seed);
    const village = plan.theme === "village";
    c.scale(20, 20);
    c.translate(38.4, 38.4);
    c.fillStyle = village ? "#90b650" : "#73b957";
    c.fillRect(-39, -39, 78, 78);
    const ellipse = (x: number, z: number, w: number, d: number, angle = 0) => {
        c.beginPath();
        c.ellipse(x, z, w, d, angle, 0, tau);
        c.fill();
    };
    for (let i = 0; i < 1200; ++i) {
        c.fillStyle = rand() < 0.5 ? "#20704722" : "#ddf77126";
        ellipse(
            rand() * 76 - 38,
            rand() * 76 - 38,
            0.6 + rand() * 3,
            0.3 + rand() * 1.3
        );
    }
    // Short spurs connect outlying attractions to the nearest avenue.
    const paths = new Path2D();
    for (const z of [-8, 8]) {
        paths.moveTo(-32, z);
        paths.lineTo(32, z);
    }
    const paved = {
        booth: 2.7,
        cottage: 3.9,
        fountain: 4.2,
        wheel: 6.4,
        carousel: 5.1,
    };
    for (const item of plan.items) {
        const { x, z, kind } = item;
        if (!(kind in paved)) continue;
        const near = z < 0 ? -8 : 8;
        paths.moveTo(x, z);
        if (Math.abs(x) < Math.abs(z - near)) paths.lineTo(0, z);
        else paths.lineTo(x, near);
    }
    c.lineCap = "round";
    for (const [margin, color] of [
        [0.34, "#588745"],
        [0.25, "#ffe49a"],
        [0, village ? "#c79668" : "#e5af6f"],
    ] as const) {
        c.fillStyle = c.strokeStyle = color;
        c.lineWidth = 2.2 + margin * 2;
        c.stroke(paths);
        c.lineWidth = 4.1 + margin * 2;
        c.beginPath();
        c.moveTo(0, -32);
        c.lineTo(0, 32);
        c.stroke();
        for (const { x, z, kind } of plan.items) {
            if (!(kind in paved)) continue;
            const r = paved[kind as keyof typeof paved] + margin;
            ellipse(x, z, r, r);
        }
    }
    // Sun-worn central promenade.
    for (let row = -52; row <= 52; row++) {
        for (let col = 0; col < 5; col++) {
            c.fillStyle = rand() < 0.6 ? "#ffe1a9" : "#f6cd94";
            c.fillRect((col - 2.5) * 0.75, row * 0.58, 0.715, 0.545);
        }
    }
    for (let i = 0; i < 24000; i++) {
        c.fillStyle = rand() < 0.5 ? "#fff7be45" : "#3e472227";
        c.fillRect(
            rand() * 72 - 36,
            rand() * 72 - 36,
            0.05 + rand() * 0.18,
            0.07
        );
    }
    const widths = {
        wheel: 5,
        carousel: 4.9,
        booth: 2.8,
        cottage: 3.8,
        lamp: 0.65,
        arch: 0.95,
        tree: 2.25,
        garden: 2.4,
        fountain: 3.3,
        pond: 4.1,
    };
    for (const { x, z, turn, kind } of plan.items) {
        const r = widths[kind];
        const a = (turn * PI) / 180;
        for (const offset of kind === "arch" ? [-3.1, 3.1] : [0]) {
            const u = x + offset * cos(a),
                v = z - offset * sin(a);
            c.fillStyle = "#31203e35";
            ellipse(u + r * 0.4, v - r * 0.25, r * 1.25, r * 0.78, -0.28);
            const night = plan.time === "night" && kind === "lamp";
            const size = night ? 4 : r * 1.5;
            const shade = c.createRadialGradient(u, v, 0, u, v, size);
            shade.addColorStop(0, night ? "#ffbf44c0" : "#26183b90");
            shade.addColorStop(0.5, night ? "#ffb92d55" : "#26183b54");
            shade.addColorStop(1, night ? "#ffb92d00" : "#26183b00");
            c.fillStyle = shade;
            ellipse(u, v, size, size);
        }
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
}

/** The same motion is used for each ride's geometry and its visitor. */
// Cabins hang outboard of the big wheel so even at the apex riders
// have a clear view between roof and rail. The spindle reaches back to
// both rims. Keep this depth in sync for a rotated wheel too.
const cabinZ = 1.2;
function wheelSeat(seconds: number, index = 0) {
    const a = seconds * 0.14 + (index * tau) / 12 - PI / 2;
    return { x: 5 * cos(a), y: 6.85 + 5 * sin(a) };
}
const carouselTurn = (seconds: number) => seconds * 0.32;
const saddle = (seconds: number, phase = 0) =>
    1.25 + 0.18 * sin(seconds * 2 + phase);

function seatView(item: Item, seconds: number) {
    const { x, z, turn } = item;
    const a = (turn * PI) / 180;
    if (item.kind === "wheel") {
        const seat = wheelSeat(seconds);
        return {
            x: x + seat.x * cos(a) + (cabinZ + 0.39) * sin(a),
            y: seat.y - 0.51,
            z: z - seat.x * sin(a) + (cabinZ + 0.39) * cos(a),
            yaw: a + PI,
        };
    }
    if (item.kind === "carousel") {
        const t = a + carouselTurn(seconds);
        return {
            x: x + 2.94 * sin(t) + 0.13 * cos(t),
            y: saddle(seconds) + 1.05,
            z: z + 2.94 * cos(t) - 0.13 * sin(t),
            yaw: t - PI * 0.61,
        };
    }
    return null;
}

// One additive point cloud for all night lights, including moving ones.
// The opaque bulb in front of each point masks its centre.
function halos() {
    const size = 48;
    const pixels = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i++) {
        const u = ((i % size) + 0.5) / size - 0.5;
        const v = (Math.floor(i / size) + 0.5) / size - 0.5;
        pixels.set(
            [255, 195, 90, 255 * Math.max(0, 1 - 2 * Math.hypot(u, v)) ** 3],
            i * 4
        );
    }
    const map = new THREE.DataTexture(pixels, size, size);
    map.needsUpdate = true;
    const material = new THREE.PointsMaterial({
        map,
        size: 3.6,
        opacity: 0.38,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });
    const geometry = new THREE.BufferGeometry();
    const lights = new THREE.Points(geometry, material);
    lights.frustumCulled = false;
    let positions: THREE.BufferAttribute;
    function refresh(mesh: THREE.InstancedMesh) {
        if (!positions) {
            positions = new THREE.BufferAttribute(
                new Float32Array(mesh.count * 3),
                3
            );
            geometry.setAttribute("position", positions);
        }
        const matrices = mesh.instanceMatrix.array;
        for (let i = 0; i < mesh.count; i++) {
            const offset = i * 16 + 12;
            positions.setXYZ(
                i,
                matrices[offset],
                matrices[offset + 1],
                matrices[offset + 2]
            );
        }
        positions.needsUpdate = true;
    }
    return {
        lights,
        refresh,
        dispose() {
            map.dispose();
            geometry.dispose();
            material.dispose();
        },
    };
}
/**
 * Each distinct primitive costs one draw call for the entire park. The
 * temporary transforms form a small, detached hierarchy for moving parts.
 * The static instances never have to be recalculated on subsequent frames.
 */
function palette(night: boolean) {
    const paint = new THREE.MeshLambertMaterial();
    const lit = new THREE.MeshBasicMaterial();
    const shape = {
        box: new THREE.BoxGeometry(),
        pane: new THREE.BoxGeometry(),
        gable: new THREE.CylinderGeometry(1, 1, 1, 3),
        post: new THREE.CylinderGeometry(1, 1, 1, 10),
        platform: new THREE.CylinderGeometry(1, 1, 1, 32),
        cone: new THREE.ConeGeometry(1, 1, 12),
        crown: new THREE.CylinderGeometry(0.45, 1, 1, 12),
        canopy: new THREE.CylinderGeometry(
            0.08,
            1,
            1,
            2,
            1,
            false,
            0,
            tau / 16
        ),
        ball: new THREE.DodecahedronGeometry(1),
        bud: new THREE.IcosahedronGeometry(1),
        gem: new THREE.OctahedronGeometry(1),
        ring: new THREE.TorusGeometry(1, 0.015, 4, 48),
        light: new THREE.IcosahedronGeometry(1),
        glow: new THREE.OctahedronGeometry(1),
        star: new THREE.OctahedronGeometry(1),
    };
    type Part = { frame: THREE.Group; local: THREE.Matrix4; color: Paint };
    type Shape = keyof typeof shape;
    const batches = new Map<Shape, Part[]>();
    const anchor = new THREE.Group();
    const glow = night ? halos() : null;
    const meshes: THREE.InstancedMesh[] = [];
    function frame(
        parent: THREE.Group,
        x: number,
        y: number,
        z: number,
        yaw = 0,
        moving = false
    ) {
        const g = new THREE.Group();
        g.position.set(x, y, z);
        g.rotation.y = yaw;
        g.userData.moving = moving || parent.userData.moving;
        parent.add(g);
        return g;
    }
    const scratch = new THREE.Object3D();
    function place(
        g: THREE.Group,
        type: Shape,
        color: Paint,
        x: number,
        y: number,
        z: number,
        w: number,
        h = w,
        d = w,
        roll = 0,
        tilt = 0,
        yaw = 0
    ) {
        scratch.position.set(x, y, z);
        scratch.rotation.set(tilt, yaw, roll, "YXZ");
        scratch.scale.set(w, h, d);
        scratch.updateMatrix();
        if (!batches.has(type)) batches.set(type, []);
        const part = { frame: g, local: scratch.matrix.clone(), color };
        batches.get(type)!.push(part);
        return part.local;
    }
    function beam(
        g: THREE.Group,
        color: Paint,
        x: number,
        y: number,
        z: number,
        x2: number,
        y2: number,
        z2: number,
        size: number
    ) {
        const axis = new THREE.Vector3(x2 - x, y2 - y, z2 - z);
        const local = place(
            g,
            "box",
            color,
            (x + x2) / 2,
            (y + y2) / 2,
            (z + z2) / 2,
            size,
            axis.length(),
            size
        );
        scratch.quaternion.setFromUnitVectors(
            THREE.Object3D.DEFAULT_UP,
            axis.normalize()
        );
        return local.compose(
            scratch.position,
            scratch.quaternion,
            scratch.scale
        );
    }
    const updates: Array<() => void> = [];
    function finish(root: THREE.Group) {
        anchor.updateMatrixWorld();
        const color = new THREE.Color();
        const transform = new THREE.Matrix4();
        for (const [key, parts] of batches) {
            const material = ["glow", "star", "light", "pane"].includes(key)
                ? lit
                : paint;
            const mesh = new THREE.InstancedMesh(
                shape[key],
                material,
                parts.length
            );
            const moving = parts.filter((p) => p.frame.userData.moving);
            const ordered = [
                ...moving,
                ...parts.filter((p) => !p.frame.userData.moving),
            ];
            function put(part: Part, i: number) {
                mesh.setMatrixAt(
                    i,
                    transform.multiplyMatrices(
                        part.frame.matrixWorld,
                        part.local
                    )
                );
            }
            ordered.forEach((part, i) => {
                put(part, i);
                mesh.setColorAt(i, color.set(part.color));
            });
            if (moving.length) {
                mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
                // A seat or horse may travel outside its first frame's bounds.
                mesh.frustumCulled = false;
                updates.push(() => {
                    moving.forEach(put);
                    mesh.instanceMatrix.clearUpdateRanges();
                    mesh.instanceMatrix.addUpdateRange(0, moving.length * 16);
                    mesh.instanceMatrix.needsUpdate = true;
                });
            }
            if (key === "light" && glow) {
                glow.refresh(mesh);
                root.add(glow.lights);
                if (moving.length) updates.push(() => glow.refresh(mesh));
            }
            meshes.push(mesh);
            root.add(mesh);
        }
        batches.clear();
    }
    function update() {
        anchor.updateMatrixWorld();
        for (const refresh of updates) refresh();
    }
    function dispose() {
        meshes.forEach((mesh) => mesh.dispose());
        Object.values(shape).forEach((geometry) => geometry.dispose());
        glow?.dispose();
        paint.dispose();
        lit.dispose();
    }
    return { anchor, frame, place, beam, finish, update, dispose };
}

type Painter = ReturnType<typeof palette>;
type Tick = (seconds: number) => void;

function ferrisWheel(
    p: Painter,
    pivot: THREE.Group,
    color: Paint,
    ticks: Tick[]
) {
    const { frame, place, beam } = p;
    const base = frame(pivot, 0, 0, -1.2);
    // A pair of trestles, with the wheel turning in the gap between.
    for (const side of [-1, 1]) {
        for (const foot of [-1, 1]) {
            place(
                base,
                "box",
                iron,
                3 * foot,
                0.19,
                1.23 * side,
                1.25,
                0.38,
                1.25
            );
            beam(
                base,
                cream,
                3 * foot,
                0.3,
                1.23 * side,
                0,
                6.85,
                1.05 * side,
                0.37
            );
            beam(
                base,
                color,
                3 * foot,
                0.37,
                1.41 * side,
                0,
                6.85,
                1.23 * side,
                0.19
            );
        }
        beam(base, gold, -2.4, 1.7, 1.21 * side, 2.4, 1.7, 1.21 * side, 0.18);
        place(
            base,
            "post",
            color,
            0,
            6.85,
            1.22 * side,
            0.94,
            0.43,
            0.94,
            0,
            PI / 2
        );
        place(
            base,
            "post",
            gold,
            0,
            6.85,
            1.45 * side,
            0.76,
            0.09,
            0.76,
            0,
            PI / 2
        );
        place(base, "bud", bulb, 0, 6.85, 1.55 * side, 0.46);
    }
    const wheel = frame(base, 0, 6.85, 0, 0, true);
    for (const z of [-0.54, 0.54]) {
        for (const r of [4.5, 5, 2.15])
            place(wheel, "ring", r === 5 ? color : gold, 0, 0, z, r);
        for (let i = 0; i < 12; i++) {
            const a = (i * tau) / 12;
            beam(wheel, cream, 0, 0, z, 5 * cos(a), 5 * sin(a), z, 0.105);
            const tip = a + PI / 12;
            for (const corner of [a, a + PI / 6]) {
                beam(
                    wheel,
                    color,
                    2.15 * cos(corner),
                    2.15 * sin(corner),
                    z,
                    4.5 * cos(tip),
                    4.5 * sin(tip),
                    z,
                    0.085
                );
            }
        }
        for (let i = 0; i < 72; i++) {
            const a = (i * tau) / 72;
            place(
                wheel,
                "glow",
                i % 2 === 0 ? white : gold,
                5 * cos(a),
                5 * sin(a),
                z * 1.08,
                0.12
            );
        }
    }
    for (let i = 0; i < 12; i++) {
        const basket = frame(pivot, 0, 0, 0, 0, true);
        const tint = [color, teal, gold, red][i % 4];
        place(basket, "post", brass, 0, 0, -1.44, 0.08, 3.2, 0.08, 0, PI / 2);
        place(basket, "cone", tint, 0, -0.12, 0, 0.86, 0.34);
        place(basket, "post", cream, 0, -0.3, 0, 0.84, 0.09);
        for (const sign of [-1, 1]) {
            place(basket, "post", iron, sign * 0.54, -0.61, 0, 0.05, 0.65);
        }
        place(basket, "post", tint, 0, -1, 0, 0.69, 0.49);
        place(basket, "post", gold, 0, -0.73, 0, 0.74, 0.12);
        place(basket, "light", white, 0, -1, 0.69, 0.115);
        ticks.push((s) => {
            const { x, y } = wheelSeat(s, i);
            basket.position.set(x, y, cabinZ);
        });
    }
    ticks.push((s) => {
        wheel.rotation.z = s * 0.14;
    });
}

function carousel(p: Painter, base: THREE.Group, color: Paint, ticks: Tick[]) {
    const { frame, place } = p;
    const deck = frame(base, 0, 0, 0, 0, true);
    place(base, "platform", iron, 0, 0.09, 0, 4.25, 0.18);
    place(deck, "platform", color, 0, 0.25, 0, 4.1, 0.17);
    place(deck, "platform", gold, 0, 0.37, 0, 4.15, 0.08);
    place(deck, "platform", wood, 0, 0.43, 0, 3.95, 0.08);
    place(deck, "platform", color, 0, 2.2, 0, 1.16, 3.6);
    place(deck, "platform", gold, 0, 3.82, 0, 4.32, 0.18);
    place(deck, "platform", color, 0, 4.08, 0, 4.28, 0.35);
    for (let i = 0; i < 16; i++) {
        const a = (i * tau) / 16;
        const tint = i % 2 === 0 ? cream : color;
        place(deck, "canopy", tint, 0, 5.13, 0, 4.38, 1.82, 4.38, 0, 0, a);
        const rim = frame(deck, 0, 0, 0, a + PI / 16);
        place(rim, "ball", tint, 0, 3.76, 4.02, 0.91, 0.4, 0.34);
        place(rim, "light", bulb, 0, 3.72, 4.34, 0.135);
        place(rim, "post", gold, 0, 2.14, 1.16, 0.08, 3.3);
        if (i % 2) continue;
        place(rim, "post", gold, 0, 2.14, 2.8, 0.055, 3.35);
        const horse = frame(rim, 0, 0, 2.8);
        const coat = [cream, 0x7fd7de, 0xff9297, 0xffcc4b][(i / 2) % 4];
        place(horse, "ball", coat, 0, 0, 0, 0.75, 0.29, 0.3);
        place(horse, "ball", color, 0, 0.18, 0, 0.32, 0.18, 0.33);
        place(horse, "ball", coat, 0.55, 0.36, 0, 0.25, 0.5, 0.24, -0.55);
        place(horse, "ball", red, 0.39, 0.53, 0, 0.14, 0.45, 0.18, -0.55);
        place(horse, "ball", coat, 0.86, 0.67, 0, 0.4, 0.19, 0.23, -0.2);
        place(horse, "cone", gold, 0.89, 0.95, 0, 0.1, 0.4, 0.1, -0.5);
        place(horse, "ball", red, -0.72, -0.14, 0, 0.15, 0.4, 0.16, -0.78);
        for (const side of [-1, 1]) {
            place(horse, "bud", iron, 0.87, 0.74, 0.205 * side, 0.05);
            for (const foot of [-1, 1]) {
                place(
                    horse,
                    "box",
                    coat,
                    0.52 * foot,
                    -0.28,
                    0.14 * side,
                    0.14,
                    0.53,
                    0.15,
                    foot * 0.53
                );
                place(
                    horse,
                    "box",
                    brass,
                    0.66 * foot,
                    -0.51,
                    0.14 * side,
                    0.17,
                    0.12,
                    0.16,
                    foot * 0.53
                );
            }
        }
        ticks.push((s) => {
            horse.position.y = saddle(s, a);
        });
    }
    for (let i = 0; i < 48; i++) {
        const a = (i * tau) / 48;
        place(deck, "glow", white, 4.28 * sin(a), 4.09, 4.28 * cos(a), 0.092);
    }
    place(deck, "crown", gold, 0, 6.11, 0, 0.52, 0.32);
    place(deck, "post", brass, 0, 6.8, 0, 0.042, 1.2);
    place(deck, "gem", red, 0.65, 7.04, 0, 0.86, 0.37, 0.07);
    place(deck, "light", bulb, 0, 7.48, 0, 0.16);
    ticks.push((s) => {
        deck.rotation.y = carouselTurn(s) - PI / 16;
    });
}

/** A bakery with a striped awning, or a prize stand full of plush toys. */
function stall(p: Painter, g: THREE.Group, color: Paint, carnival: boolean) {
    const { place } = p;
    place(g, "box", wood, 0, 0.5, 0, 3.75, 1, 2.5);
    place(g, "box", color, 0, 1.55, -1.18, 3.7, 2.8, 0.15);
    place(g, "box", cream, 0, 1.02, 0, 4, 0.16, 2.85);
    place(g, "box", wood, 0, 1.59, -0.93, 3.75, 0.13, 0.65);
    for (const x of [-1.76, 1.76]) {
        for (const z of [-1.13, 1.13]) {
            place(g, "box", brass, x, 1.78, z, 0.13, 1.74, 0.13);
            place(g, "light", bulb, x, 2.25, z, 0.19);
        }
        place(g, "post", gold, x, 3.42, 0, 0.055, 1.1);
        place(g, "gem", color, x + 0.36, 3.81, 0, 0.48, 0.2, 0.08);
    }
    for (let i = -4; i <= 4; i++) {
        const x = i * 0.45,
            stripe = i % 2 ? cream : color;
        place(g, "box", stripe, x, 0.5, 1.26, 0.452, 0.84, 0.035);
        for (const side of [-1, 1]) {
            place(
                g,
                "box",
                stripe,
                x,
                2.94,
                0.78 * side,
                0.452,
                0.14,
                1.86,
                0,
                side * 0.39
            );
        }
        place(g, "post", stripe, x, 2.56, 1.64, 0.225, 0.145, 0.225, 0, PI / 2);
        place(g, "glow", white, x, 2.55, 1.73, 0.085);
    }
    for (let i = -2; i <= 2; i++) {
        const x = i * 0.64,
            coat = [0xeba664, 0xaedcee, cream, 0xfe93b6, 0xffb852][i + 2];
        if (carnival) {
            place(g, "ball", coat, x, 1.95, -0.83, 0.25);
            for (const side of [-1, 1]) {
                place(g, "bud", coat, x + side * 0.19, 2.11, -0.83, 0.115);
                place(g, "glow", iron, x + side * 0.085, 1.98, -0.61, 0.04);
            }
            place(g, "bud", cream, x, 1.88, -0.61, 0.1);
            place(g, "bud", iron, x, 1.91, -0.53, 0.045);
        } else {
            place(g, "crown", teal, x, 1.92, -0.85, 0.19, 0.47);
        }
        place(g, "box", wood, x, 1.13, 1, 0.61, 0.095, 0.5);
        for (const side of [-1, 1])
            place(g, "bud", coat, x + 0.13 * side, 1.26, 1, 0.14);
    }
}

function gateway(p: Painter, g: THREE.Group, color: Paint) {
    const { frame, place } = p;
    for (const x of [-3.1, 3.1]) {
        place(g, "box", iron, x, 0.28, 0, 1, 0.56, 1);
        place(g, "box", cream, x, 2.48, 0, 0.68, 3.92, 0.7);
        for (let i = 0; i < 6; i++)
            place(g, "box", color, x, 1.02 + 0.61 * i, 0, 0.695, 0.29, 0.715);
        place(g, "box", gold, x, 4.37, 0, 1, 0.24, 1);
        place(g, "cone", color, x, 5.04, 0, 0.76, 1.2);
        place(g, "light", bulb, x, 5.7, 0, 0.2);
    }
    for (let i = -6; i <= 6; i++) {
        const post = frame(g, i * 0.44, 4.92 - i * i * 0.023, 0);
        post.rotation.z = -i * 0.098;
        place(post, "box", color, 0, 0, 0, 0.56, 1, 0.34 + 0.014 * (i & 1));
        for (const side of [-1, 1]) {
            place(
                post,
                "box",
                gold,
                0,
                0.5 * side,
                0,
                0.61,
                0.11,
                0.42 + 0.014 * (i & 1)
            );
            place(post, "light", white, 0, 0.33 * side, 0.18, 0.089);
            place(post, "light", white, 0, 0.33 * side, -0.18, 0.089);
        }
        place(post, "gem", cream, 0, 0, 0, 0.14, 0.18, 0.37);
    }
    place(g, "post", gold, 0, 4.91, 0, 0.96, 0.55, 0.96, 0, PI / 2);
    place(g, "post", teal, 0, 4.91, 0, 0.8, 0.61, 0.8, 0, PI / 2);
    for (let i = 0; i < 4; i++)
        place(g, "gem", bulb, 0, 4.91, 0, 0.23, 0.69, 0.58, (i * PI) / 4);
}

function house(p: Painter, g: THREE.Group, color: Paint) {
    const { place, beam } = p;
    place(g, "box", cream, 0, 1.66, 0, 4.75, 3.3, 4.28);
    place(g, "box", wood, 0, 0.27, 0, 4.8, 0.54, 4.35);
    place(g, "box", wood, 0, 2.95, 0, 4.83, 0.2, 4.4);
    place(g, "box", color, 0, 1.14, 2.19, 1.16, 2.28, 0.13);
    place(g, "bud", gold, 0.38, 1.12, 2.29, 0.085);
    place(g, "box", red, 1.56, 4.2, -1, 0.62, 2, 0.65);
    place(g, "box", iron, 1.56, 5.16, -1, 0.84, 0.2, 0.9);
    for (const side of [-1, 1]) {
        for (const z of [-2.15, 2.15])
            place(g, "box", wood, 2.33 * side, 1.64, z, 0.2, 3.25, 0.2);
        place(
            g,
            "box",
            color,
            1.32 * side,
            4.02,
            0,
            3.47,
            0.25,
            5.04,
            -side * 0.63
        );
        for (const z of [-2.16, 2.16]) {
            beam(g, wood, 2.67 * side, 3.07, z, 0, 5, z, 0.18);
            place(g, "box", wood, 1.63 * side, 1.71, z, 1.17, 1.31, 0.13);
            place(g, "pane", bulb, 1.63 * side, 1.71, z, 1, 1.13, 0.15);
            place(g, "box", wood, 1.63 * side, 1.71, z, 0.08, 1.13, 0.17);
            place(g, "box", wood, 1.63 * side, 1.71, z, 1, 0.08, 0.17);
            place(g, "box", color, 1.63 * side, 1.03, z, 1.24, 0.24, 0.47);
            for (let i = -2; i <= 2; i++)
                place(
                    g,
                    "bud",
                    i % 2 ? red : gold,
                    1.63 * side + 0.19 * i,
                    1.19,
                    z * 1.07,
                    0.13
                );
        }
    }
    // Gable infill follows the roof slope. Its front face sits behind the trim.
    place(g, "gable", cream, 0, 3.8, 0, 2.75, 4.23, 1.2, 0, -PI / 2);
    place(g, "post", wood, 0, 3.74, 0, 0.43, 4.34, 0.43, 0, PI / 2);
    place(g, "post", bulb, 0, 3.74, 0, 0.32, 4.38, 0.32, 0, PI / 2);
}

function water(
    p: Painter,
    g: THREE.Group,
    color: Paint,
    fountain: boolean,
    ticks: Tick[]
) {
    const { place, frame } = p;
    const radius = fountain ? 2.73 : 3.75;
    place(g, "platform", fountain ? cream : 0x4a9359, 0, 0.16, 0, radius, 0.32);
    place(g, "platform", 0x38c6cb, 0, 0.27, 0, radius - 0.22, 0.12);
    place(g, "platform", 0x289dab, 0, 0.3, 0, radius * 0.65, 0.08);
    const froth = frame(g, 0, 0, 0, 0, true);
    ticks.push((s) => {
        froth.rotation.y = s * 0.12;
    });
    for (let i = 0; i < 22; i++) {
        const t = (i * tau) / 22;
        place(
            froth,
            "box",
            0xa2f1ed,
            cos(t) * radius * 0.8,
            0.342,
            sin(t) * radius * 0.8,
            0.04,
            0.012,
            0.2 + t * 0.045,
            0,
            0,
            -t
        );
        if (fountain) continue;
        place(
            g,
            "bud",
            i % 2 ? 0x817581 : 0xb9aba0,
            radius * cos(t),
            0.17,
            radius * sin(t),
            0.5,
            0.44,
            0.52
        );
        if (i % 3 !== 0) continue;
        place(g, "post", 0x67ac52, 2 * cos(t), 0.363, 2 * sin(t), 0.36, 0.04);
        place(g, "crown", color, 2 * cos(t), 0.49, 2 * sin(t), 0.18, 0.25);
    }
    if (!fountain) return;
    place(g, "crown", cream, 0, 1.23, 0, 0.62, 2.05);
    place(g, "platform", color, 0, 1.65, 0, 1.23, 0.29);
    place(g, "platform", gold, 0, 1.82, 0, 1.3, 0.09);
    place(g, "platform", 0x71e6ee, 0, 1.9, 0, 1.24, 0.08);
    place(g, "crown", cream, 0, 2.28, 0, 0.41, 0.83);
    place(g, "ball", gold, 0, 2.9, 0, 0.41);
    for (let i = 0; i < 8; i++) {
        const jet = frame(g, 0, 0, 0, (i * PI) / 4);
        place(
            jet,
            "post",
            0x80e4ea,
            0,
            1.1,
            1.32,
            0.086,
            1.59,
            0.086,
            0,
            -0.16
        );
        for (let j = 0; j < 3; j++) {
            const spray = frame(jet, 0, 0, 0, 0, true);
            place(spray, "glow", 0xc3ffff, 0, 0, 0, 0.055, 0.12, 0.055);
            ticks.push((s) => {
                const t = (s * 1.13 + j / 3 + i * 0.17) % 1;
                spray.position.set(
                    0,
                    3.19 + t * (2.6 - 3.9 * t),
                    0.18 + t * 0.96
                );
            });
        }
    }
}

function planting(
    p: Painter,
    g: THREE.Group,
    color: Paint,
    tree: boolean,
    r: () => number
) {
    const { place } = p;
    if (tree) {
        const h = 3.5 + r() * 2.25;
        place(g, "crown", wood, 0, h * 0.27, 0, 0.37, h * 0.54);
        place(g, "ball", 0x348557, 0, h * 0.68, 0, 1.62, 1.7, 1.6);
        for (let i = 0; i < 6; i++) {
            const t = (i * tau) / 6;
            const blossom = h * (0.56 + r() * 0.23);
            place(
                g,
                "ball",
                i % 2 ? 0x77b744 : 0x54a94e,
                cos(t),
                blossom,
                sin(t),
                0.94,
                1.13,
                0.92
            );
            place(
                g,
                "bud",
                color,
                1.76 * cos(t),
                blossom - 0.18,
                1.76 * sin(t),
                0.18
            );
        }
        place(g, "ball", 0x92c849, 0, h * 0.91, 0, 1.18, 1.46, 1.32);
    } else {
        place(g, "platform", wood, 0, 0.19, 0, 1.88, 0.38);
        place(g, "platform", 0x437034, 0, 0.37, 0, 1.83, 0.17);
    }
    const count = tree ? 8 : 20;
    for (let i = 0; i < count; i++) {
        const t = i * 2.4,
            d = tree ? 0.88 : 1.65 * Math.sqrt(i / count);
        const x = d * sin(t),
            z = d * cos(t),
            y = tree ? 0.2 : 0.58 + r() * 0.23;
        place(g, "bud", i % 2 ? 0x468944 : 0x91b52e, x, y, z, 0.46, 0.4, 0.44);
        place(
            g,
            "bud",
            [color, white, gold][i % 3],
            x,
            y + 0.36,
            z,
            0.19,
            0.15,
            0.19
        );
    }
}

function lamp(p: Painter, g: THREE.Group, color: Paint) {
    const { place } = p;
    place(g, "crown", iron, 0, 0.37, 0, 0.32, 0.74);
    place(g, "post", iron, 0, 1.84, 0, 0.086, 2.5);
    place(g, "post", gold, 0, 2.8, 0, 0.15, 0.22);
    place(g, "crown", color, 0, 3.05, 0, 0.39, 0.18);
    place(g, "light", white, 0, 3.43, 0, 0.39, 0.52, 0.39);
    place(g, "cone", iron, 0, 3.94, 0, 0.48, 0.42);
    place(g, "bud", gold, 0, 4.19, 0, 0.12);
}

// Hang bunting along each side of a promenade. Skip spans that cross
// the avenue or would be hidden by a building or ride.
function bunting(p: Painter, plan: Plan) {
    const lamps = plan.items
        .filter((i) => i.kind === "lamp")
        .sort((a, b) => a.z - b.z);
    const { anchor, place, beam } = p;
    for (const a of lamps) {
        const b = lamps.find(
            (item) =>
                item.z > a.z + 2 &&
                item.z - a.z < 16 &&
                Math.abs(a.x - item.x) < 1.5 &&
                item.x * a.x > 0
        );
        if (
            !b ||
            plan.items.some(
                (item) =>
                    item !== a &&
                    item !== b &&
                    item.z > a.z &&
                    item.z < b.z &&
                    Math.abs(item.x - a.x) < 2.5
            )
        )
            continue;
        const n = Math.ceil((b.z - a.z) / 0.75);
        let x = a.x,
            y = 4.17,
            z = a.z;
        for (let j = 1; j <= n; j++) {
            const t = j / n;
            const u = a.x + (b.x - a.x) * t,
                v = 4.17 - 3.5 * t * (1 - t),
                w = a.z + (b.z - a.z) * t;
            beam(anchor, iron, x, y, z, u, v, w, 0.024);
            x = u;
            y = v;
            z = w;
            if (j === n) continue;
            if (j % 2) place(anchor, "light", bulb, x, y - 0.075, z, 0.1);
            else
                place(
                    anchor,
                    "cone",
                    [teal, gold, red][j % 3],
                    x,
                    y - 0.25,
                    z,
                    0.072,
                    0.5,
                    0.27,
                    PI
                );
        }
    }
}

const skies = {
    day: {
        low: 0xffefc8,
        mid: 0x72d6f8,
        high: 0x3283d8,
        haze: 0xb6eaff,
        sun: 0xffefd2,
        sky: 0xfffcfa,
    },
    sunset: {
        low: 0xffd293,
        mid: 0xf58c99,
        high: 0x575dbd,
        haze: 0xf6b8b7,
        sun: 0xffc485,
        sky: 0xffdedc,
    },
    night: {
        low: 0x814e94,
        mid: 0x2b3478,
        high: 0x0c123a,
        haze: 0x343061,
        sun: 0x8195ec,
        sky: 0x909ee8,
    },
};

/** The floor of games/empty-space/src/world.js, drawn by the preview's
 * WebGLRenderer. Both use metres in world XZ, including the stamp at the
 * centre of each five-metre tile. No texture or scenery is needed. */
function gridFloor(root: THREE.Group, time: Plan["time"]) {
    const material = new THREE.ShaderMaterial({
        uniforms: {
            base: { value: new THREE.Color(0x1b1b1b) },
            minor: { value: new THREE.Color(0x363636) },
            major: { value: new THREE.Color(0x666666) },
            stamp: { value: new THREE.Color(0xbdbdbd) },
        },
        vertexShader: `
            varying vec2 at;
            void main() {
                vec4 world = modelMatrix * vec4(position, 1.0);
                at = world.xz;
                gl_Position = projectionMatrix * viewMatrix * world;
            }
        `,
        fragmentShader: `
            varying vec2 at;
            uniform vec3 base, minor, major, stamp;

            float lines(float spacing, float width) {
                vec2 cell = at / spacing;
                vec2 wanted = vec2(width / spacing);
                vec2 pixel = vec2(length(vec2(dFdx(cell.x), dFdy(cell.x))),
                                  length(vec2(dFdx(cell.y), dFdy(cell.y))));
                vec2 drawn = clamp(wanted, pixel, vec2(0.5));
                vec2 soft = 1.5 * pixel;
                vec2 away = 1.0 - abs(fract(cell) * 2.0 - 1.0);
                vec2 line = (1.0 - smoothstep(drawn - soft, drawn + soft, away))
                          * clamp(wanted / drawn, 0.0, 1.0);
                vec2 shown = mix(line, wanted, clamp(pixel * 2.0 - 1.0, 0.0, 1.0));
                return max(shown.x, shown.y);
            }

            float mark() {
                vec2 tile = (fract(at / 5.0) - 0.5) * 5.0;
                vec2 p = abs(tile / (1.4 / 3.625) / vec2(1.0253, 1.0));
                float ring = distance(p, vec2(0.7678, 0.0));
                float hole = min(ring - 0.534, max(p.x - 0.7678, p.y - 0.1409));
                float edge = max(ring - 1.0, -hole);
                float soft = max(fwidth(edge), 0.0001);
                return 1.0 - smoothstep(-soft, soft, edge);
            }

            void main() {
                vec3 paint = mix(base, minor, lines(1.0, 0.02));
                paint = mix(paint, major, lines(5.0, 0.05));
                paint = mix(paint, stamp, mark());
                gl_FragColor = vec4(paint * (1.0 - smoothstep(1.0, 41.0, length(at))), 1.0);
                #include <colorspace_fragment>
            }
        `,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), material);
    floor.rotation.x = -PI / 2;
    // Light the visitor and any subsequent additions independently of
    // the grid so its greys hold under a change of time.
    const sky = new THREE.HemisphereLight(0xffffff, 0x9a9aa0, 1.2);
    const sun = new THREE.DirectionalLight(
        time === "day" ? 0xffffff : skies[time].sun,
        2.6
    );
    sun.position.set(6, 12, 8);
    root.add(floor, sky, sun, sun.target);
    return () => {
        floor.geometry.dispose();
        material.dispose();
    };
}

function landscape(p: Painter, root: THREE.Group, plan: Plan) {
    const { anchor, place } = p;
    const r = random(plan.seed);
    const { low, mid, high, sky, sun } = skies[plan.time];
    const night = plan.time === "night";
    const sphere = new THREE.SphereGeometry(138, 36, 48);
    const position = sphere.getAttribute("position");
    const colors = new THREE.BufferAttribute(
        new Float32Array(position.count * 3),
        3
    );
    const gradient = [low, mid, high].map((c) => new THREE.Color(c));
    const tint = new THREE.Color();
    for (let i = 0; i < position.count; i++) {
        const h = Math.max(0, position.getY(i) / 138);
        if (h < 0.16) tint.copy(gradient[0]).lerp(gradient[1], h / 0.16);
        else
            tint.copy(gradient[1]).lerp(
                gradient[2],
                Math.min(1, (h - 0.16) * 3.23)
            );
        colors.setXYZ(i, tint.r, tint.g, tint.b);
    }
    sphere.setAttribute("color", colors);
    const skyMat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.BackSide,
        fog: false,
    });
    const map = groundMap(plan);
    const floor = new THREE.PlaneGeometry(76.8, 76.8);
    const surface = new THREE.MeshLambertMaterial({
        map,
        color: map ? 0xffffff : 0x76b952,
    });
    const ground = new THREE.Mesh(floor, surface);
    ground.rotation.x = -PI / 2;
    root.add(ground, new THREE.Mesh(sphere, skyMat));
    const hemi = new THREE.HemisphereLight(
        sky,
        night ? 0x554378 : 0xb192aa,
        2.15
    );
    const key = new THREE.DirectionalLight(
        sun,
        plan.time === "day" ? 1.97 : 2.38
    );
    key.position.set(-19, 27, 15);
    root.add(hemi, key);
    const disc = new THREE.CircleGeometry(9, 48);
    const discMat = new THREE.MeshBasicMaterial({
        color: night ? 0xdcf3ff : 0xfff5b1,
        fog: false,
    });
    const star = new THREE.Mesh(disc, discMat);
    star.position.set(23, night ? 25 : 19, -94);
    star.lookAt(0, 0, 0);
    root.add(star);
    // A wooded ring closes the boundary, with two ranges beyond.
    for (let i = 0; i < 72; i++) {
        const a = (i * tau) / 72;
        const x = sin(a),
            z = cos(a);
        place(
            anchor,
            "cone",
            0x38677d,
            x * 76,
            2,
            z * 76,
            28,
            r() * 15 + 12,
            18
        );
        place(
            anchor,
            "ball",
            i % 2 ? 0x447c67 : 0x609463,
            x * 56,
            -4,
            z * 56,
            13,
            7 + r() * 7,
            13
        );
        if (i % 7 === 0) {
            for (let j = -2; j <= 2; j++) {
                place(
                    anchor,
                    "ball",
                    night ? 0x685d91 : cream,
                    x * 69 + j * 3.3,
                    17 + 5 * sin(i) + r() * 2,
                    z * 69,
                    5,
                    1.5 + r() * 2,
                    5
                );
            }
        }
        for (let j = 0; j < 3; j++) {
            const dist = (34 + r() * 4) / Math.max(Math.abs(x), Math.abs(z));
            const h = 2 + r() * 5;
            const t = a + j * 0.03;
            place(
                anchor,
                "cone",
                j % 2 ? 0x237456 : 0x305f52,
                sin(t) * dist,
                h * 0.46,
                cos(t) * dist,
                2.6,
                h,
                2.6
            );
        }
    }
    if (night) {
        for (let i = 0; i < 430; i++) {
            const t = r() * tau;
            if (Math.abs(t - 2.9) < 0.125) continue;
            place(
                anchor,
                "star",
                white,
                sin(t) * 57,
                6 + r() * 60,
                cos(t) * 57,
                0.05 + r() * 0.16
            );
        }
    } else if (plan.theme === "carnival") {
        for (const [x, y, z, color] of [
            [-29, 15, -28, red],
            [24, 12, -36, teal],
            [21, 16, 31, gold],
        ]) {
            place(anchor, "ball", color, x, y, z, 2.2, 2.52, 2.2);
            place(anchor, "crown", cream, x, y - 2.06, z, 0.75, 1.43, 0.75, PI);
            place(anchor, "box", wood, x, y - 3.57, z, 0.95, 0.7, 0.95);
            for (const sign of [-1, 1])
                place(
                    anchor,
                    "post",
                    iron,
                    x + 0.35 * sign,
                    y - 3,
                    z,
                    0.04,
                    0.86
                );
        }
    }
    return () => {
        map?.dispose();
        for (const resource of [floor, surface, skyMat, sphere, disc, discMat])
            resource.dispose();
    };
}

export function buildScene(scene: THREE.Scene, plan: Plan) {
    const p = palette(plan.time === "night");
    const root = new THREE.Group();
    const ticks: Tick[] = [];
    const previous = scene.fog;
    const background = scene.background;
    const grid = plan.theme === "empty";
    if (grid) scene.background = new THREE.Color(0x000000);
    scene.fog = grid ? null : new THREE.Fog(skies[plan.time].haze, 26, 97);
    const clear = grid ? gridFloor(root, plan.time) : landscape(p, root, plan);
    if (plan.theme === "carnival") bunting(p, plan);
    for (const item of plan.items) {
        const { x, z, turn, color, kind } = item;
        const g = p.frame(p.anchor, x, 0, z, (turn * PI) / 180);
        // Keep the same plant when other things are removed or it is moved.
        const seed = [...item.id].reduce(
            (n, s) => Math.imul(n, 31) + s.charCodeAt(0),
            plan.seed
        );
        switch (kind) {
            case "wheel":
                ferrisWheel(p, g, color, ticks);
                break;
            case "carousel":
                carousel(p, g, color, ticks);
                break;
            case "booth":
                stall(p, g, color, plan.theme === "carnival");
                break;
            case "cottage":
                house(p, g, color);
                break;
            case "pond":
            case "fountain":
                water(p, g, color, kind === "fountain", ticks);
                break;
            case "tree":
            case "garden":
                planting(p, g, color, kind === "tree", random(seed));
                break;
            case "lamp":
                lamp(p, g, color);
                break;
            case "arch":
                gateway(p, g, color);
                break;
        }
    }
    ticks.forEach((tick) => tick(0));
    p.finish(root);
    // Measure only placed objects. The floor extends beyond the camera.
    const objects = grid && plan.items.length ? new THREE.Box3() : undefined;
    if (objects) {
        for (const child of root.children)
            if (child instanceof THREE.InstancedMesh)
                objects.expandByObject(child);
    }
    scene.add(root);
    return {
        objects,
        update(seconds: number) {
            for (const tick of ticks) tick(seconds);
            p.update();
        },
        rideView(id: string, seconds: number) {
            const item = plan.items.find((i) => i.id === id);
            return item ? seatView(item, seconds) : null;
        },
        dispose() {
            scene.remove(root);
            scene.fog = previous;
            if (grid) scene.background = background;
            p.dispose();
            clear();
        },
    };
}
