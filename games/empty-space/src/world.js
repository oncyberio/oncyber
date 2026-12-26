// The world: a grid floor with the Oncyber mark on every tile, under a
// black sky. The floor is one plane whose material draws the lines and the
// marks, so there is no picture to load. Add your own things to `group`,
// and keep src/rules.js saying where people may walk.
//
//   npx oncyber look src/world.js createWorld --span 24
import * as THREE from "three";
import { MeshLambertNodeMaterial } from "three/webgpu";
import {
    abs,
    clamp,
    color,
    dFdx,
    dFdy,
    distance,
    float,
    fract,
    fwidth,
    length,
    max,
    min,
    mix,
    positionWorld,
    smoothstep,
    uniform,
    vec2,
} from "three/tsl";
import { followShadow } from "@oncyber/kit-look/webgpu";
import { EDGE } from "./rules.js";

// The floor, in greys. A line every metre, a bold one round every tile.
const FLOOR = 0x1b1b1b;
const LINE = { color: 0x363636, every: 1, width: 0.02 };
const TILE = { color: 0x666666, every: 5, width: 0.05 };
const MARK = { color: 0xbdbdbd, width: 1.4 };
/** Metres from the visitor over which the floor fades into the sky. */
const FADE = { from: 1, to: 41 };

/**
 * 1 on a line, 0 between, for the floor point `at` (a TSL vec2, in metres).
 * A line thinner than a pixel gets fainter instead of breaking up, so the
 * floor stays calm far away.
 */
function lines(at, { every, width }) {
    const cell = at.div(every);
    const wanted = vec2(width / every);
    const pixel = vec2(
        length(vec2(dFdx(cell.x), dFdy(cell.x))),
        length(vec2(dFdx(cell.y), dFdy(cell.y)))
    );
    const drawn = clamp(wanted, pixel, vec2(0.5));
    const soft = pixel.mul(1.5);
    const away = float(1).sub(abs(fract(cell).mul(2).sub(1)));
    const line = smoothstep(drawn.sub(soft), drawn.add(soft), away)
        .oneMinus()
        .mul(clamp(wanted.div(drawn), 0, 1));
    const shown = mix(line, wanted, clamp(pixel.mul(2).sub(1), 0, 1));
    return max(shown.x, shown.y);
}

/** 1 on the Oncyber mark in the middle of each tile, 0 off it. */
function mark(at, { width }) {
    const tile = fract(at.div(TILE.every)).sub(0.5).mul(TILE.every);
    // Two rings joined in the middle, measured in the radius of a ring.
    const p = abs(tile.div(width / 3.625).div(vec2(1.0253, 1)));
    const ring = distance(p, vec2(0.7678, 0));
    const bar = max(p.x.sub(0.7678), p.y.sub(0.1409));
    const hole = min(ring.sub(0.534), bar);
    const edge = max(ring.sub(1), hole.negate());
    const soft = max(fwidth(edge), 0.0001);
    return smoothstep(soft.negate(), soft, edge).oneMinus();
}

/**
 * The floor: a plane with the grid drawn on it by its material. It is
 * brightest around `middle`, a TSL uniform with a point on the floor.
 */
export function createFloor(middle = uniform(new THREE.Vector2())) {
    const at = positionWorld.xz;
    const material = new MeshLambertNodeMaterial();
    let paint = color(FLOOR);
    paint = mix(paint, color(LINE.color), lines(at, LINE));
    paint = mix(paint, color(TILE.color), lines(at, TILE));
    paint = mix(paint, color(MARK.color), mark(at, MARK));
    material.colorNode = paint.mul(
        smoothstep(FADE.from, FADE.to, distance(middle, at)).oneMinus()
    );
    const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(EDGE * 2, EDGE * 2),
        material
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    return floor;
}

/** Everything in the world, and the light on it. */
export function createWorld() {
    const group = new THREE.Group();
    const middle = uniform(new THREE.Vector2());
    const floor = createFloor(middle);
    const sky = new THREE.HemisphereLight(0xffffff, 0x9a9aa0, 1.2);
    const sun = new THREE.DirectionalLight(0xffffff, 2.6);
    sun.position.set(6, 12, 8);
    // One small shadow map that goes where the visitor goes.
    const shadow = followShadow(sun, { size: 16, mapSize: 1024, distance: 20 });
    group.add(floor, sky, sun, sun.target);
    return {
        group,
        /** Once a frame, with where the visitor stands (a Vector3). */
        update(seconds, visitor) {
            middle.value.set(visitor.x, visitor.z);
            shadow.update(visitor);
        },
        dispose() {
            shadow.dispose();
            floor.geometry.dispose();
            floor.material.dispose();
        },
    };
}
