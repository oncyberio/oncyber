import type {
    Mesh,
    MeshBasicNodeMaterial,
    MeshLambertNodeMaterial,
    Object3D,
} from "three/webgpu";
import {
    diffuseColor,
    mix,
    normalWorldGeometry,
    output,
    uniform,
    vec4,
} from "three/tsl";
import { arrivalLight } from "./arrivalLight";

// The profile and companion renderers use node materials, even on WebGL.
// Blend only the skinned surfaces, keeping custom shaders, photo planes,
// the existing shirt tint and alpha coverage intact.
export function bindArrivalLight(root: Object3D) {
    const light = arrivalLight(root);
    const beam = uniform(light.beam);
    const direct = normalWorldGeometry.dot(beam.xyz).max(0);
    const lit = diffuseColor.rgb.mul(
        uniform(light.fill).add(uniform(light.sun).mul(direct))
    );
    const combined = vec4(mix(output.rgb, lit, beam.w), output.a);
    root.traverse((node) => {
        const mesh = node as Mesh;
        if (!("isSkinnedMesh" in mesh) || !mesh.isSkinnedMesh) return;
        const surfaces = Array.isArray(mesh.material)
            ? mesh.material
            : [mesh.material];
        for (const surface of surfaces) {
            const material = surface as
                | MeshBasicNodeMaterial
                | MeshLambertNodeMaterial;
            if (
                !material.outputNode &&
                (material.type === "MeshBasicNodeMaterial" ||
                    material.type === "MeshLambertNodeMaterial")
            )
                material.outputNode = combined;
        }
    });
}
