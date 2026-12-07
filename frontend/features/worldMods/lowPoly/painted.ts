import {
    BufferGeometry,
    Color,
    DoubleSide,
    Float32BufferAttribute,
    MeshBasicNodeMaterial,
    Vector3,
} from "three/webgpu";
import {
    attribute,
    mix,
    modelWorldMatrix,
    normalGeometry,
    normalize,
    vec4,
} from "three/tsl";

export type Point = [number, number, number];

const ab = new Vector3();
const ac = new Vector3();
const normal = new Vector3();
const middle = new Vector3();

/**
 * Builds a faceted mesh out of flat-coloured triangles: one geometry, one
 * draw, no textures. A face is either shaded by which way it points or, with
 * `glow`, drawn at its full colour like a lit sign.
 *
 * `facing(point)` makes the faces added after it turn their fronts away
 * from that point (`facing(point, true)`: towards it), so parts can be
 * listed without minding the order of their corners.
 */
export class Painted {
    private positions: number[] = [];
    private colors: number[] = [];
    private glows: number[] = [];
    private reference: Vector3 | null = null;
    private inward = false;
    private color = new Color();

    facing(point: Point | null, inward = false) {
        this.reference = point ? new Vector3(...point) : null;
        this.inward = inward;
        return this;
    }

    tri(a: Point, b: Point, c: Point, color: number, glow = 0) {
        if (this.reference) {
            ab.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
            ac.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
            normal.crossVectors(ab, ac);
            middle
                .set(
                    (a[0] + b[0] + c[0]) / 3,
                    (a[1] + b[1] + c[1]) / 3,
                    (a[2] + b[2] + c[2]) / 3
                )
                .sub(this.reference);
            if (normal.dot(middle) < 0 !== this.inward) [b, c] = [c, b];
        }
        this.positions.push(...a, ...b, ...c);
        this.color.set(color);
        for (let i = 0; i < 3; i++) {
            this.colors.push(this.color.r, this.color.g, this.color.b);
            this.glows.push(glow);
        }
        return this;
    }

    /** A four-cornered face; the corners go round it. */
    quad(a: Point, b: Point, c: Point, d: Point, color: number, glow = 0) {
        return this.tri(a, b, c, color, glow).tri(a, c, d, color, glow);
    }

    /** An axis-aligned box. `top` paints its upper face another colour. */
    box(
        min: Point,
        max: Point,
        color: number,
        glow = 0,
        top?: { color: number; glow?: number }
    ) {
        const [x0, y0, z0] = min;
        const [x1, y1, z1] = max;
        const before = [this.reference, this.inward] as const;
        this.facing([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]);
        const p = (x: number, y: number, z: number): Point => [x, y, z];
        this.quad(
            p(x0, y0, z0),
            p(x1, y0, z0),
            p(x1, y0, z1),
            p(x0, y0, z1),
            color,
            glow
        );
        this.quad(
            p(x0, y1, z0),
            p(x1, y1, z0),
            p(x1, y1, z1),
            p(x0, y1, z1),
            top?.color ?? color,
            top?.glow ?? glow
        );
        this.quad(
            p(x0, y0, z0),
            p(x1, y0, z0),
            p(x1, y1, z0),
            p(x0, y1, z0),
            color,
            glow
        );
        this.quad(
            p(x0, y0, z1),
            p(x1, y0, z1),
            p(x1, y1, z1),
            p(x0, y1, z1),
            color,
            glow
        );
        this.quad(
            p(x0, y0, z0),
            p(x0, y0, z1),
            p(x0, y1, z1),
            p(x0, y1, z0),
            color,
            glow
        );
        this.quad(
            p(x1, y0, z0),
            p(x1, y0, z1),
            p(x1, y1, z1),
            p(x1, y1, z0),
            color,
            glow
        );
        this.reference = before[0];
        this.inward = before[1];
        return this;
    }

    /** A square bar from one point to another. */
    beam(from: Point, to: Point, thickness: number, color: number, glow = 0) {
        const axis = new Vector3(
            to[0] - from[0],
            to[1] - from[1],
            to[2] - from[2]
        );
        const side = new Vector3()
            .crossVectors(
                axis,
                Math.abs(axis.y) > Math.abs(axis.x)
                    ? new Vector3(1, 0, 0)
                    : new Vector3(0, 1, 0)
            )
            .setLength(thickness / 2);
        const other = new Vector3()
            .crossVectors(axis, side)
            .setLength(thickness / 2);
        const corner = (end: Point, s: number, o: number): Point => [
            end[0] + side.x * s + other.x * o,
            end[1] + side.y * s + other.y * o,
            end[2] + side.z * s + other.z * o,
        ];
        const before = [this.reference, this.inward] as const;
        this.facing([
            (from[0] + to[0]) / 2,
            (from[1] + to[1]) / 2,
            (from[2] + to[2]) / 2,
        ]);
        const ring: [number, number][] = [
            [1, 1],
            [-1, 1],
            [-1, -1],
            [1, -1],
        ];
        for (let i = 0; i < 4; i++) {
            const [s0, o0] = ring[i];
            const [s1, o1] = ring[(i + 1) % 4];
            this.quad(
                corner(from, s0, o0),
                corner(from, s1, o1),
                corner(to, s1, o1),
                corner(to, s0, o0),
                color,
                glow
            );
        }
        this.quad(
            corner(from, 1, 1),
            corner(from, -1, 1),
            corner(from, -1, -1),
            corner(from, 1, -1),
            color,
            glow
        );
        this.quad(
            corner(to, 1, 1),
            corner(to, -1, 1),
            corner(to, -1, -1),
            corner(to, 1, -1),
            color,
            glow
        );
        this.reference = before[0];
        this.inward = before[1];
        return this;
    }

    get triangles() {
        return this.positions.length / 9;
    }

    build(): BufferGeometry {
        const geometry = new BufferGeometry();
        geometry.setAttribute(
            "position",
            new Float32BufferAttribute(this.positions, 3)
        );
        geometry.setAttribute(
            "color",
            new Float32BufferAttribute(this.colors, 3)
        );
        geometry.setAttribute(
            "glow",
            new Float32BufferAttribute(this.glows, 1)
        );
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        return geometry;
    }
}

/**
 * The material for a Painted geometry: unlit, so it looks the same under
 * any world's lighting. Faces are shaded by how far they turn upwards.
 */
export function paintedMaterial(name = "PaintedMaterial") {
    const material = new MeshBasicNodeMaterial();
    material.name = name;
    material.side = DoubleSide;
    const facing = normalize(modelWorldMatrix.mul(vec4(normalGeometry, 0)).xyz);
    const shade = mix(0.42, 1.0, facing.y.mul(0.5).add(0.5));
    material.colorNode = attribute("color", "vec3").mul(
        mix(shade, 1.0, attribute("glow", "float"))
    );
    return material;
}
