import { Vector3, Vector4, type Object3D } from "three";

export type Sport = "hoop3000" | "hotfoot";

// Diffuse estimates in the landing's world axes, in linear colour. The
// court has a warm key and purple bounce. The pitch has green ground fill.
// The game owns the actual sky, moving shadows and final tone mapping.
const looks = {
    hoop3000: {
        direction: new Vector3(0.52, 0.86, 0.5).normalize(),
        fill: new Vector3(0.17, 0.1, 0.125),
        sun: new Vector3(1.03, 0.7, 0.525),
    },
    hotfoot: {
        direction: new Vector3(0.4, 0.74, 0.62).normalize(),
        fill: new Vector3(0.305, 0.398, 0.31),
        sun: new Vector3(0.9, 0.87, 0.77),
    },
};

function createLight() {
    return {
        // xyz is the direction to the sun. w blends from the Home portrait.
        beam: new Vector4(0, 1, 0, 0),
        fill: new Vector3(),
        sun: new Vector3(),
    };
}

const lights = new WeakMap<Object3D, ReturnType<typeof createLight>>();

// Each rig owns its uniform values. Install them before the first draw,
// without touching the shared lighting of the lobby or compiling on Play.
export function arrivalLight(root: Object3D) {
    let light = lights.get(root);
    if (!light) {
        light = createLight();
        lights.set(root, light);
    }
    return light;
}

export function prepareArrivalLight(sport: Sport, roots: Object3D[]) {
    const { direction, fill, sun } = looks[sport];
    const beams: Vector4[] = [];
    for (const root of roots) {
        const light = lights.get(root);
        if (!light) continue;
        light.fill.copy(fill);
        light.sun.copy(sun);
        light.beam.set(direction.x, direction.y, direction.z, 0);
        beams.push(light.beam);
    }
    return (amount: number) => {
        for (const beam of beams) beam.w = amount;
    };
}
