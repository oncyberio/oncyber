import {
    BufferGeometry,
    Color,
    DoubleSide,
    Float32BufferAttribute,
    Mesh,
    MeshBasicNodeMaterial,
} from "three/webgpu";
import {
    attribute,
    color,
    exp,
    floor,
    fract,
    fwidth,
    max,
    min,
    mix,
    sin,
    smoothstep,
    step,
    vec3,
} from "three/tsl";

/**
 * The city on Kongtopia's far shore: a ring of coast around the bay with a
 * lit quay and rows of towers behind it, taller toward the back. It stands
 * where the sky image had a painted skyline, so a boat can sail up to it.
 *
 * Everything is one mesh made here from a seed: boxes with a few numbers
 * per corner, and a shader that draws the windows. No files, one draw.
 */
export type NeonCityOptions = {
    centre: { x: number; z: number };
    /** Where the water ends and the quay begins. */
    radius: number;
    waterLevel: number;
    /** A lit channel from here out to the quay: [x, z] of its start. */
    channelFrom?: [number, number];
    /** Fewer, wider-spaced towers. */
    mobile?: boolean;
    seed?: number;
};

/** How far the land reaches behind the quay. */
export const CITY_DEPTH = 340;
/** Height of the quay above the water. */
const QUAY = 2.2;
const WINDOW = { width: 6, height: 5.5 };
const PALETTE = [0x35c8e6, 0x466ef0, 0xdc46c8, 0xff9650, 0x9a5cff, 0xff5f8f];
const WARM = 0xffd9a0;

/** Small, fast, repeatable random numbers (mulberry32). */
export function seeded(seed: number) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

type Vec3 = [number, number, number];

/**
 * Collects quads. Each corner carries where it is on its wall (`facade`:
 * across, up, the wall's width, the building's height), its building's
 * colour and a seed; a seed of -1 means "this colour, lit, no windows" and
 * -2 "this colour, unlit".
 */
class CityBuilder {
    positions: number[] = [];
    facades: number[] = [];
    tints: number[] = [];
    seeds: number[] = [];
    indices: number[] = [];
    private tint = new Color();

    quad(
        corners: [Vec3, Vec3, Vec3, Vec3],
        facade: [number, number, number, number][],
        tint: number,
        seed: number
    ) {
        const first = this.positions.length / 3;
        this.tint.set(tint);
        for (let i = 0; i < 4; i++) {
            this.positions.push(...corners[i]);
            this.facades.push(...facade[i]);
            this.tints.push(this.tint.r, this.tint.g, this.tint.b);
            this.seeds.push(seed);
        }
        this.indices.push(
            first,
            first + 1,
            first + 2,
            first,
            first + 2,
            first + 3
        );
    }

    /**
     * A box standing on `base`, turned so its `across` axis (unit, on the
     * ground) runs along its front. Windows on its four walls when `seed`
     * is 0 or more.
     */
    box(
        base: Vec3,
        across: [number, number],
        width: number,
        depth: number,
        height: number,
        tint: number,
        seed: number
    ) {
        const [ax, az] = across;
        // the box's other ground axis
        const bx = -az;
        const bz = ax;
        const corner = (s: number, d: number, y: number): Vec3 => [
            base[0] + ax * s * (width / 2) + bx * d * (depth / 2),
            base[1] + y,
            base[2] + az * s * (width / 2) + bz * d * (depth / 2),
        ];
        const walls: [number, number, number, number, number][] = [
            [-1, -1, 1, -1, width],
            [1, -1, 1, 1, depth],
            [1, 1, -1, 1, width],
            [-1, 1, -1, -1, depth],
        ];
        for (const [s0, d0, s1, d1, span] of walls)
            this.quad(
                [
                    corner(s0, d0, 0),
                    corner(s1, d1, 0),
                    corner(s1, d1, height),
                    corner(s0, d0, height),
                ],
                [
                    [0, 0, span, height],
                    [span, 0, span, height],
                    [span, height, span, height],
                    [0, height, span, height],
                ],
                tint,
                seed
            );
        // the roof: unlit when the walls have windows
        const roof = seed >= 0 ? -2 : seed;
        this.quad(
            [
                corner(-1, -1, height),
                corner(1, -1, height),
                corner(1, 1, height),
                corner(-1, 1, height),
            ],
            [0, 1, 2, 3].map(() => [0, 0, 1, 1]) as any,
            seed >= 0 ? 0x05030a : tint,
            roof
        );
    }

    build() {
        const geometry = new BufferGeometry();
        geometry.setAttribute(
            "position",
            new Float32BufferAttribute(this.positions, 3)
        );
        geometry.setAttribute(
            "facade",
            new Float32BufferAttribute(this.facades, 4)
        );
        geometry.setAttribute(
            "tint",
            new Float32BufferAttribute(this.tints, 3)
        );
        geometry.setAttribute(
            "citySeed",
            new Float32BufferAttribute(this.seeds, 1)
        );
        geometry.setIndex(this.indices);
        geometry.computeBoundingSphere();
        return geometry;
    }
}

const SOLID = -1;
const UNLIT = -2;

/** The city's geometry; also what tests read. */
export function buildNeonCity(options: NeonCityOptions) {
    const { centre, radius, waterLevel, mobile } = options;
    const random = seeded(options.seed ?? 20261207);
    const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];
    const city = new CityBuilder();
    const ground = waterLevel + QUAY;
    const at = (angle: number, distance: number, y: number): Vec3 => [
        centre.x + Math.cos(angle) * distance,
        y,
        centre.z + Math.sin(angle) * distance,
    ];

    // the land, the quay's wall and the lit line along its top
    const sectors = mobile ? 72 : 120;
    for (let i = 0; i < sectors; i++) {
        const a0 = (i / sectors) * Math.PI * 2;
        const a1 = ((i + 1) / sectors) * Math.PI * 2;
        const flat: [number, number, number, number][] = [
            [0, 0, 1, 1],
            [0, 0, 1, 1],
            [0, 0, 1, 1],
            [0, 0, 1, 1],
        ];
        city.quad(
            [
                at(a0, radius, ground),
                at(a1, radius, ground),
                at(a1, radius + CITY_DEPTH, ground),
                at(a0, radius + CITY_DEPTH, ground),
            ],
            flat,
            0x07040e,
            UNLIT
        );
        city.quad(
            [
                at(a0, radius, waterLevel - 3),
                at(a1, radius, waterLevel - 3),
                at(a1, radius, ground - 0.5),
                at(a0, radius, ground - 0.5),
            ],
            flat,
            0x0b0716,
            UNLIT
        );
        city.quad(
            [
                at(a0, radius, ground - 0.5),
                at(a1, radius, ground - 0.5),
                at(a1, radius, ground),
                at(a0, radius, ground),
            ],
            flat,
            PALETTE[(i >> 2) % 3 === 0 ? 2 : 0],
            SOLID
        );
    }

    // street lamps along the waterfront
    const lamps = mobile ? 90 : 180;
    for (let i = 0; i < lamps; i++) {
        const angle = (i / lamps) * Math.PI * 2;
        const across: [number, number] = [-Math.sin(angle), Math.cos(angle)];
        city.box(
            at(angle, radius + 4, ground),
            across,
            0.5,
            0.5,
            7,
            0x120a22,
            UNLIT
        );
        city.box(
            at(angle, radius + 4, ground + 7),
            across,
            1.6,
            1.6,
            1,
            WARM,
            SOLID
        );
    }

    // rows of towers: low along the quay, tall at the back
    const rows = mobile
        ? [
              { out: 34, spacing: 62, low: 40, high: 120 },
              { out: 120, spacing: 70, low: 90, high: 240 },
              { out: 230, spacing: 84, low: 150, high: 330 },
          ]
        : [
              { out: 32, spacing: 46, low: 34, high: 110 },
              { out: 86, spacing: 48, low: 60, high: 170 },
              { out: 146, spacing: 52, low: 90, high: 230 },
              { out: 212, spacing: 58, low: 120, high: 290 },
              { out: 286, spacing: 66, low: 150, high: 340 },
          ];
    let towers = 0;
    rows.forEach((row, rowIndex) => {
        const distance = radius + row.out;
        const count = Math.floor((Math.PI * 2 * distance) / row.spacing);
        for (let i = 0; i < count; i++) {
            // a few empty lots keep the rows from reading as walls
            if (random() < 0.08) continue;
            const angle = ((i + random() * 0.35) / count) * Math.PI * 2;
            const width = row.spacing * (0.5 + random() * 0.3);
            const depth = row.spacing * (0.5 + random() * 0.35);
            const tall = random();
            let height = row.low + (row.high - row.low) * tall * tall;
            // now and then, a landmark
            const landmark = rowIndex >= 2 && random() < 0.035;
            if (landmark) height = 380 + random() * 120;
            const tint = pick(PALETTE);
            const across: [number, number] = [
                -Math.sin(angle),
                Math.cos(angle),
            ];
            const base = at(angle, distance + (random() - 0.5) * 14, ground);
            const seed = 1 + Math.floor(random() * 4000);
            city.box(base, across, width, depth, height, tint, seed);
            towers++;
            if (landmark || random() < 0.12) {
                // a stepped crown, and a mast with a light on tall ones
                const crown = height * (0.12 + random() * 0.1);
                city.box(
                    [base[0], base[1] + height, base[2]],
                    across,
                    width * 0.55,
                    depth * 0.55,
                    crown,
                    tint,
                    seed + 7
                );
                if (height > 200) {
                    const top: Vec3 = [
                        base[0],
                        base[1] + height + crown,
                        base[2],
                    ];
                    city.box(top, across, 1.6, 1.6, 34, 0x120a22, UNLIT);
                    city.box(
                        [top[0], top[1] + 34, top[2]],
                        across,
                        3,
                        3,
                        3,
                        0xff3350,
                        SOLID
                    );
                }
            }
            if (rowIndex < 2 && random() < 0.16) {
                // a sign on the wall that faces the bay
                const signHeight = Math.min(height * 0.5, 26 + random() * 30);
                const signWidth = 5 + random() * 6;
                const lift = height * (0.25 + random() * 0.3);
                const side = (random() - 0.5) * (width - signWidth - 2);
                city.box(
                    [
                        base[0] +
                            across[0] * side -
                            Math.cos(angle) * (depth / 2 + 0.4),
                        base[1] + lift,
                        base[2] +
                            across[1] * side -
                            Math.sin(angle) * (depth / 2 + 0.4),
                    ],
                    across,
                    signWidth,
                    0.8,
                    signHeight,
                    pick(PALETTE),
                    SOLID
                );
            }
        }
    });

    // channel markers from the pier to the quay: red to port going out,
    // green to starboard
    if (options.channelFrom) {
        const [fromX, fromZ] = options.channelFrom;
        const dx = fromX - centre.x;
        const dz = fromZ - centre.z;
        const length = Math.hypot(dx, dz) || 1;
        const out: [number, number] = [dx / length, dz / length];
        const right: [number, number] = [-out[1], out[0]];
        for (let along = 70; length + along < radius - 30; along += 90) {
            for (const side of [-1, 1]) {
                const x = fromX + out[0] * along + right[0] * side * 16;
                const z = fromZ + out[1] * along + right[1] * side * 16;
                city.box(
                    [x, waterLevel - 1, z],
                    out,
                    0.7,
                    0.7,
                    4.2,
                    0x1a1030,
                    UNLIT
                );
                city.box(
                    [x, waterLevel + 3.2, z],
                    out,
                    1.1,
                    1.1,
                    0.9,
                    side < 0 ? 0xff3350 : 0x3dff8a,
                    SOLID
                );
            }
        }
    }

    return { geometry: city.build(), towers };
}

const hash = (n: any) => fract(sin(n.mul(12.9898)).mul(43758.5453));

/** Draws the walls: lit windows by the building's seed, or a flat colour. */
export function createNeonCityMaterial() {
    const material = new MeshBasicNodeMaterial();
    material.name = "NeonCityMaterial";
    // walls are listed without minding which way they wind
    material.side = DoubleSide;
    const facade = attribute("facade", "vec4");
    const tint = attribute("tint", "vec3");
    // whole numbers; rounding takes out what interpolation adds
    const seed = floor(attribute("citySeed", "float").add(0.5));

    const across = facade.x.div(WINDOW.width);
    const up = facade.y.div(WINDOW.height);
    const id = floor(across)
        .mul(7.13)
        .add(floor(up).mul(3.71))
        .add(seed.mul(0.618));
    // how many of a building's windows are lit differs from one to the next
    const share = hash(seed.mul(1.37)).mul(0.4).add(0.3);
    const lit = step(share.oneMinus(), hash(id));
    // soften the panes by how much of a window a pixel covers, and past
    // that fade to the wall's average so far towers do not shimmer
    const blurAcross = fwidth(across);
    const blurUp = fwidth(up);
    const pane = (value: any, from: number, to: number, blur: any) =>
        smoothstep(tslSub(from, blur), tslAdd(from, blur), value).mul(
            smoothstep(tslAdd(to, blur), tslSub(to, blur), value)
        );
    const window = pane(fract(across), 0.2, 0.8, blurAcross).mul(
        pane(fract(up), 0.28, 0.78, blurUp)
    );
    const glass = mix(tint, color(WARM), hash(id.add(3.3)).mul(0.7));
    const detail = smoothstep(0.7, 0.3, max(blurAcross, blurUp));
    const average = mix(tint, color(WARM), 0.35).mul(share).mul(0.3);
    const windows = mix(average, glass.mul(lit).mul(window), detail);

    // a lit line round the roof on some, down the corners on others
    const roofLine = step(facade.w.sub(1.6), facade.y).mul(
        step(0.45, hash(seed.mul(2.11)))
    );
    const corners = step(min(facade.x, facade.z.sub(facade.x)), 0.9).mul(
        step(0.7, hash(seed.mul(3.07)))
    );
    // the glow of the streets on the lowest storeys, and shopfronts
    const street = exp(facade.y.div(-14)).mul(0.22);
    const shops = pane(facade.y, 0.9, 4.4, fwidth(facade.y)).mul(
        pane(fract(facade.x.div(9)), 0.08, 0.92, fwidth(facade.x.div(9)))
    );
    const storeys = step(WINDOW.height, facade.y);
    const wall = vec3(0.012, 0.008, 0.022)
        .add(windows.mul(storeys))
        .add(mix(color(WARM), tint, 0.5).mul(shops).mul(0.9))
        .add(tint.mul(max(roofLine, corners)).mul(0.9))
        .add(mix(color(0xff8a70), tint, 0.4).mul(street));

    material.colorNode = mix(
        mix(tint.mul(0.6), tint, step(-1.5, seed)),
        wall,
        step(0, seed)
    );
    return material;
}

// plain numbers with a node: keeps the pane helper readable
const tslSub = (value: number, node: any) => node.negate().add(value);
const tslAdd = (value: number, node: any) => node.add(value);

export function createNeonCity(options: NeonCityOptions) {
    const { geometry, towers } = buildNeonCity(options);
    const material = createNeonCityMaterial();
    const mesh = new Mesh(geometry, material);
    mesh.name = "neonCity";
    // a ring round the whole bay: some of it is always in view
    mesh.frustumCulled = false;
    return {
        mesh,
        towers,
        dispose() {
            mesh.removeFromParent();
            geometry.dispose();
            material.dispose();
        },
    };
}
