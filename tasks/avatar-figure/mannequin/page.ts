/**
 * The page the mannequin command draws in: one view of a mannequin
 * character, then `window.__mannequin` says what it drew.
 */
import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mannequinBase } from "../../../frontend/features/procedural-avatar/mannequin/base";
import {
    createMannequin,
    createMannequinCrowd,
} from "../../../frontend/features/procedural-avatar/mannequin/create";
import type { MannequinStyle } from "../../../frontend/features/procedural-avatar/mannequin/look";
import { createMannequinLooks } from "../../../frontend/features/procedural-avatar/mannequin/look";
import { createMannequinMaterial } from "../../../frontend/features/procedural-avatar/mannequin/material";
import { mannequinMesh } from "../../../frontend/features/procedural-avatar/mannequin/mesh";
import {
    MANNEQUIN_STYLES,
    variedStyle,
} from "../../../frontend/features/procedural-avatar/mannequin/styles";
import { VIEWS, type View } from "./views";

const params = new URLSearchParams(location.search);
type Status = Record<string, unknown> & { status: string };
const report = (status: Status) =>
    ((window as unknown as { __mannequin: Status }).__mannequin = status);

/** The style asked for, with any `set=path=json` changes made to it. */
function askedStyle(): MannequinStyle {
    const style = structuredClone(
        MANNEQUIN_STYLES[params.get("style") || "aura"]
    );
    if (!style) throw new Error(`No mannequin style ${params.get("style")}`);
    for (const change of params.getAll("set")) {
        const at = change.indexOf("=");
        const keys = change.slice(0, at).split(".");
        let into: Record<string, unknown> = style as never;
        for (const key of keys.slice(0, -1))
            into = into[key] as Record<string, unknown>;
        into[keys.at(-1)] = JSON.parse(change.slice(at + 1));
    }
    return style;
}

async function main() {
    const view: View = VIEWS[params.get("view") || "bust"];
    if (!view) throw new Error(`No view ${params.get("view")}`);
    const renderer = new THREE.WebGPURenderer({
        antialias: true,
        forceWebGL: params.get("renderer") !== "webgpu",
    });
    renderer.setPixelRatio(1);
    renderer.setSize(innerWidth, innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    document.body.append(renderer.domElement);
    await renderer.init();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(params.get("background") || "#ffffff");

    const style = askedStyle();
    const base = mannequinBase();
    const started = performance.now();
    const mesh = await mannequinMesh(base);
    const makeMs = performance.now() - started;
    const level = Number(params.get("level") || 0);

    let figures = 1;
    let triangles = mesh.levels.map((list) => list.length / 3);
    const glb = params.get("glb");
    if (glb) {
        // Another model in the mannequin's place, with the same skin.
        const { turn = 0, scale, offset } = JSON.parse(glb);
        const gltf = await new GLTFLoader().loadAsync("/model.glb");
        gltf.scene.updateMatrixWorld(true);
        const looks = createMannequinLooks(base, 1);
        looks.set(0, style);
        const material = createMannequinMaterial(base, looks);
        const fitted = new THREE.Matrix4()
            .makeTranslation(offset[0], offset[1], offset[2])
            .multiply(new THREE.Matrix4().makeScale(scale, scale, scale))
            .multiply(new THREE.Matrix4().makeRotationY(turn));
        triangles = [0];
        gltf.scene.traverse((object) => {
            const part = object as THREE.Mesh;
            if (!part.isMesh) return;
            const geometry = new THREE.BufferGeometry();
            for (const name of ["position", "normal"]) {
                const attribute = part.geometry.getAttribute(name);
                if (attribute) geometry.setAttribute(name, attribute);
            }
            if (part.geometry.index) geometry.setIndex(part.geometry.index);
            geometry.applyMatrix4(fitted.clone().multiply(part.matrixWorld));
            if (!geometry.getAttribute("normal"))
                geometry.computeVertexNormals();
            triangles[0] += (geometry.index?.count ?? 0) / 3;
            scene.add(new THREE.Mesh(geometry, material));
        });
        if (view.crowd) throw new Error("Draw a model in single views only");
    } else if (view.crowd) {
        const count = view.crowd;
        const styles = Array.from({ length: count }, (_, i) =>
            variedStyle(style, i)
        );
        const { crowd } = createMannequinCrowd(base, mesh, styles, level);
        const [wide, deep] = view.spacing ?? [1.4, 1.2];
        // In rows, or one row staggered front and back.
        const across = deep ? Math.ceil(Math.sqrt(count)) : count;
        const place = new THREE.Object3D();
        for (let i = 0; i < count; i++) {
            const [col, row] = [i % across, Math.floor(i / across)];
            place.position.set(
                (col - (across - 1) / 2) * wide,
                0,
                deep ? -row * deep : (i % 2) * -0.35
            );
            place.updateMatrix();
            crowd.setMatrixAt(i, place.matrix);
        }
        crowd.computeBoundingSphere();
        scene.add(crowd);
        figures = count;
    } else {
        const made = await createMannequin(style, { base, mesh, level });
        if (view.pose) {
            const { bones } = made;
            const turn = (name: string, x: number, y: number, z: number) =>
                bones[name as keyof typeof bones].rotation.set(
                    (x * Math.PI) / 180,
                    (y * Math.PI) / 180,
                    (z * Math.PI) / 180
                );
            turn("leftUpperArm", 0, 0, -32);
            turn("rightUpperArm", 0, 0, 32);
            turn("leftLowerArm", 0, -40, 0);
            turn("rightLowerArm", 0, 40, 0);
            turn("head", 6, 22, 0);
            turn("neck", 0, 8, 0);
            turn("leftUpperLeg", -20, 0, 0);
            turn("leftLowerLeg", 30, 0, 0);
        }
        scene.add(made.mesh);
    }

    const camera = new THREE.PerspectiveCamera(
        view.fov,
        innerWidth / innerHeight,
        0.05,
        50
    );
    camera.position.set(...view.from);
    camera.lookAt(...view.at);

    // Count the draws the browser is asked for: wrap WebGL's own calls.
    let draws = 0;
    const gl = (renderer.backend as { gl?: WebGL2RenderingContext }).gl;
    if (gl)
        for (const name of [
            "drawElements",
            "drawElementsInstanced",
            "drawArrays",
            "drawArraysInstanced",
        ] as const) {
            const real = gl[name].bind(gl) as (...args: unknown[]) => void;
            (gl as unknown as Record<string, unknown>)[name] = (
                ...args: unknown[]
            ) => {
                draws++;
                real(...args);
            };
        }
    for (let frame = 0; frame < 2; frame++) {
        draws = 0;
        renderer.render(scene, camera);
        await new Promise((done) => setTimeout(done, 300));
    }
    report({
        status: "ready",
        // The renderer draws once more to put the picture on the page.
        draws: Math.max(0, draws - 1),
        figures,
        triangles,
        vertices: mesh.positions.length / 3,
        makeMs: Math.round(makeMs),
    });
}

main().catch((error) =>
    report({ status: "failed", message: String(error?.stack || error) })
);
