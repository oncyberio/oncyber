import {
    DataTexture,
    LinearFilter,
    MathUtils,
    Mesh,
    MeshBasicMaterial,
    PlaneGeometry,
    Vector3,
    type Object3D,
    type PerspectiveCamera,
    type Scene,
} from "three";

const size = 32;
let pixels: Uint8Array;
// Reuse CPU data, never a texture belonging to a retired renderer.
export function warmTravelContacts() {
    if (pixels) return;
    const n = size;
    pixels = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
            const r = Math.hypot(
                ((x + 0.5) * 2) / n - 1,
                ((y + 0.5) * 2) / n - 1
            );
            pixels[(y * n + x) * 4 + 3] =
                255 * (1 - MathUtils.smoothstep(r, 0.16, 1));
        }
}

function contactMap() {
    warmTravelContacts();
    const map = new DataTexture(pixels, size, size);
    map.minFilter = map.magFilter = LinearFilter;
    map.needsUpdate = true;
    return map;
}

/** Take the ankle and toe from the live rig, even if it belongs to the
 * companion renderer. Both renderers already share the same world marks. */
export function travelContacts(
    scene: Scene,
    local: Object3D,
    guests: Object3D[],
    scale: number
) {
    const map = contactMap();
    const plane = new PlaneGeometry(0.41, 0.65);
    plane.rotateX(-Math.PI / 2);
    const foot = new Vector3(),
        tip = new Vector3();
    const marks = [local, ...guests].flatMap((root) => {
        // Raw Regulars, Mixamo and VRoid each use different joint names.
        // Resolve once. The normalized duplicates need no separate shadows.
        const joints = new Map<string, Object3D>();
        root.traverse((part) => {
            const name = part.name.replace(/[^a-z]/gi, "");
            const match = /(left|right|L|R)(foot|toes?|toebase)$/i.exec(name);
            if (!match) return;
            const key = match[1][0].toLowerCase() + match[2][0].toLowerCase();
            if (!joints.has(key) || !name.startsWith("Normalized"))
                joints.set(key, part);
        });
        return ["l", "r"].flatMap((side) => {
            const ankle = joints.get(side + "f");
            if (!ankle) return [];
            const toes = joints.get(side + "t");
            const material = new MeshBasicMaterial({
                map,
                transparent: true,
                depthWrite: false,
                toneMapped: false,
                fog: false,
            });
            const mark = new Mesh(plane, material);
            mark.name = "travel-contact-" + side;
            mark.renderOrder = 4;
            mark.visible = false;
            scene.add(mark);
            return [{ root, ankle, toes, mark }];
        });
    });
    let disposed = false;
    return {
        update(
            rising: boolean,
            fade: number,
            lens?: PerspectiveCamera,
            guestLens?: PerspectiveCamera
        ) {
            if (disposed) return;
            for (const { root, ankle, toes, mark } of marks) {
                const alpha = root === local ? (rising ? 0 : 1) : 1 - fade;
                mark.visible = root.visible && alpha > 0;
                if (!mark.visible) continue;
                ankle.getWorldPosition(foot);
                if (toes) toes.getWorldPosition(tip);
                else {
                    // A rigid boot without a toe joint still has an ankle.
                    tip.set(0, 0, -1)
                        .transformDirection(ankle.matrixWorld)
                        .multiplyScalar(0.135 * scale)
                        .add(foot);
                }
                const floor = root === local ? 0 : root.position.y;
                const gap = Math.min(
                    (foot.y - floor) / scale - 0.09,
                    (tip.y - floor) / scale
                );
                const lift = MathUtils.smoothstep(gap, 0.015, 0.19);
                mark.visible = lift < 1;
                if (!mark.visible) continue;
                mark.rotation.y = Math.atan2(tip.x - foot.x, tip.z - foot.z);
                mark.position.lerpVectors(foot, tip, 0.46);
                mark.position.y = floor + 0.004 * scale;
                mark.scale.setScalar(scale * (1 + 0.32 * lift));
                // Both shadows draw on the floor in the primary scene.
                // Keep the companion's contact under its own lens until
                // the portrait frusta agree. Preserve its original depth.
                if (root !== local && lens && guestLens && guestLens !== lens) {
                    const z = foot.copy(mark.position).project(lens).z;
                    mark.position.project(guestLens).setZ(z).unproject(lens);
                    mark.scale.multiplyScalar(guestLens.zoom / lens.zoom);
                }
                mark.material.opacity = alpha * (1 - lift) * 0.91;
            }
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            for (const { mark } of marks) {
                mark.removeFromParent();
                mark.material.dispose();
            }
            plane.dispose();
            map.dispose();
        },
    };
}
