import {
    PlaneGeometry,
    Vector2,
    type Mesh,
    type NodeMaterial,
} from "three/webgpu";
import {
    distance,
    dot,
    float as tslFloat,
    modelWorldMatrix,
    positionLocal,
    sin,
    smoothstep,
    uniform,
    vec2,
    vec3,
    vec4,
} from "three/tsl";
import type { Wave } from "./waves";

/** waveHeight (waves.ts) as a shader node: the same swell, on the GPU. */
export function waveHeightNode(waves: readonly Wave[], xz: any, time: any) {
    let height: any = tslFloat(0);
    for (const wave of waves) {
        const k = (2 * Math.PI) / wave.length;
        const along = dot(xz, vec2(Math.cos(wave.angle), Math.sin(wave.angle)));
        height = height.add(
            sin(along.sub(time.mul(wave.speed)).mul(k)).mul(wave.amplitude)
        );
    }
    return height;
}

export type OpenWaterOptions = {
    /** The side of the whole sheet of water, in world units. */
    size: number;
    /** The side of a cell where the swell is drawn, around the viewer. */
    cell: number;
    /** How many such cells across; the rest of the sheet is coarse. */
    fineCells: number;
    /** Cells from the fine patch out to each edge. */
    coarseCells: number;
};

/**
 * Where the grid lines of the open water fall along one axis (world units
 * from the sheet's middle): evenly spaced in the middle, then each cell a
 * fixed ratio wider than the one before, out to the edge.
 */
export function openWaterLines({
    size,
    cell,
    fineCells,
    coarseCells,
}: OpenWaterOptions): number[] {
    const fineHalf = (fineCells * cell) / 2;
    const left = Math.max(0, size / 2 - fineHalf);
    // the growth that makes `coarseCells` cells add up to what is left
    const sum = (growth: number) => {
        let total = 0;
        let width = cell;
        for (let i = 0; i < coarseCells; i++) total += width *= growth;
        return total;
    };
    let low = 1;
    let high = 8;
    for (let i = 0; i < 48; i++) {
        const middle = (low + high) / 2;
        if (sum(middle) < left) low = middle;
        else high = middle;
    }
    const growth = (low + high) / 2;
    const outer: number[] = [];
    let width = cell;
    let edge = fineHalf;
    for (let i = 0; i < coarseCells; i++) outer.push((edge += width *= growth));
    const lines: number[] = [];
    for (let i = coarseCells - 1; i >= 0; i--) lines.push(-outer[i]);
    for (let i = 0; i <= fineCells; i++) lines.push(-fineHalf + i * cell);
    lines.push(...outer);
    return lines;
}

/**
 * Turns the engine's water plane into open water that reaches the horizon
 * wherever the viewer goes: a sheet `size` across that follows them, fine
 * enough to bend with the swell near them and flat and coarse far away.
 * The water's look depends only on where a point is in the world, so the
 * sheet moving under it cannot be seen. Call `follow` each frame with the
 * viewer's position. Returns the swell's clock too, and a function that
 * puts the plane back as it was.
 */
export function openWater(
    water: Mesh,
    waves: readonly Wave[],
    options: OpenWaterOptions
): {
    time: { value: number };
    follow: (x: number, z: number) => void;
    undo: () => void;
} {
    const time = uniform(0);
    const viewer = uniform(new Vector2());
    const material = water.material as NodeMaterial;
    const flat = water.geometry;
    const before = material.positionNode;
    const scale = water.scale.clone();
    const position = water.position.clone();

    const lines = openWaterLines(options);
    const cells = lines.length - 1;
    const geometry = new PlaneGeometry(1, 1, cells, cells);
    const points = geometry.getAttribute("position");
    for (let row = 0; row <= cells; row++)
        for (let column = 0; column <= cells; column++)
            points.setXY(
                row * (cells + 1) + column,
                lines[column] / options.size,
                -lines[row] / options.size
            );
    water.geometry = geometry;
    water.scale.set(options.size, options.size, 1);

    const world = modelWorldMatrix.mul(vec4(positionLocal, 1));
    const fineHalf = (options.fineCells * options.cell) / 2;
    const calm = smoothstep(
        fineHalf * 0.65,
        fineHalf * 0.95,
        distance(world.xz, viewer)
    ).oneMinus();
    material.positionNode = positionLocal.add(
        vec3(0, 0, waveHeightNode(waves, world.xz, time).mul(calm))
    );
    material.needsUpdate = true;
    return {
        time,
        follow(x, z) {
            viewer.value.set(x, z);
            // moved a whole cell at a time, so the swell's points stay put
            water.position.x = Math.round(x / options.cell) * options.cell;
            water.position.z = Math.round(z / options.cell) * options.cell;
        },
        undo() {
            water.geometry.dispose();
            water.geometry = flat;
            water.scale.copy(scale);
            water.position.copy(position);
            material.positionNode = before;
            material.needsUpdate = true;
        },
    };
}
