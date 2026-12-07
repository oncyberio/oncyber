/**
 * Loads an avatar file the way any other viewer would (the common VRM
 * loader, standard materials) and draws one picture of it, posed and
 * with expressions set by name: the check that the file stands alone.
 */
import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { VRMLoaderPlugin } from "@pixiv/three-vrm";
import type { VRM } from "@pixiv/three-vrm";

interface Spec {
    name: string;
    width: number;
    height: number;
    /** Address of the file. */
    vrm: string;
    expression?: Record<string, number>;
    /** Turns of humanoid bones in degrees: x, y, z. */
    pose?: Record<string, [number, number, number]>;
    /** Where the eyes look, in metres. */
    lookAt?: [number, number, number];
    /** "face" or "body" (found from the avatar's own bones), or a camera. */
    view:
        | "face"
        | "body"
        | {
              yaw: number;
              pitch: number;
              distance: number;
              target: [number, number, number];
          };
    yaw?: number;
    plain?: boolean;
}

function toward(yaw: number, pitch: number, distance: number) {
    const a = (yaw * Math.PI) / 180;
    const b = (pitch * Math.PI) / 180;
    return new THREE.Vector3(
        Math.sin(a) * Math.cos(b),
        Math.sin(b),
        Math.cos(a) * Math.cos(b)
    ).multiplyScalar(distance);
}

async function main() {
    const spec: Spec = (window as any).__spec;
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "display:block;width:100vw;height:100vh";
    document.body.style.cssText = "margin:0;background:#1b1d21;overflow:hidden";
    document.body.appendChild(canvas);
    const renderer = new THREE.WebGPURenderer({
        canvas,
        antialias: true,
        forceWebGL: true,
    });
    renderer.setPixelRatio(1);
    renderer.setSize(spec.width, spec.height, false);
    await renderer.init();
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = true;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1b1d21);
    scene.environment = new THREE.PMREMGenerator(renderer as any).fromScene(
        new RoomEnvironment(),
        0.04
    ).texture;
    scene.environmentIntensity = 0.5;
    const loader = new GLTFLoader();
    loader.register((parser: any) => new VRMLoaderPlugin(parser));
    const gltf = await loader.loadAsync(spec.vrm);
    const vrm: VRM = gltf.userData.vrm;
    if (!vrm) throw new Error("the file did not load as an avatar");
    scene.add(vrm.scene);
    let triangles = 0;
    let draws = 0;
    vrm.scene.traverse((o: any) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
        draws++;
        triangles += o.geometry.index.count / 3;
        if (spec.plain)
            o.material = new THREE.MeshStandardMaterial({
                color: 0xb0b0b0,
                roughness: 0.6,
            });
    });
    const camera = new THREE.PerspectiveCamera(
        22,
        spec.width / spec.height,
        0.01,
        40
    );
    const bone = (name: string) =>
        vrm.humanoid
            .getNormalizedBoneNode(name as any)!
            .getWorldPosition(new THREE.Vector3());
    vrm.scene.updateMatrixWorld(true);
    const v =
        spec.view === "face"
            ? {
                  yaw: spec.yaw ?? -25,
                  pitch: 3,
                  distance: 1.05,
                  target: bone("head")
                      .add(new THREE.Vector3(0, 0.075, 0.03))
                      .toArray(),
              }
            : spec.view === "body"
            ? {
                  yaw: spec.yaw ?? 15,
                  pitch: 3,
                  distance: spec.pose ? 5.2 : 6.6,
                  target: [0, bone("head").y * 0.56, 0] as [
                      number,
                      number,
                      number
                  ],
              }
            : spec.view;
    const target = new THREE.Vector3(...v.target);
    camera.position.copy(toward(v.yaw, v.pitch, v.distance)).add(target);
    camera.lookAt(target);
    const key = new THREE.DirectionalLight(0xfff1e0, 2.6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.0005;
    key.shadow.radius = 3;
    const reach = v.distance * 0.2;
    key.position.copy(toward(35, 30, reach * 4)).add(target);
    const shadow = key.shadow.camera as THREE.OrthographicCamera;
    shadow.left = shadow.bottom = -reach;
    shadow.right = shadow.top = reach;
    shadow.near = reach;
    shadow.far = reach * 8;
    shadow.updateProjectionMatrix();
    const fill = new THREE.DirectionalLight(0xdde6ff, 0.5);
    fill.position.copy(toward(-45, 5, 0.8)).add(target);
    const rim = new THREE.DirectionalLight(0xffffff, 1.2);
    rim.position.copy(toward(185, 25, 0.8)).add(target);
    for (const light of [key, fill, rim]) light.target.position.copy(target);
    scene.add(key, key.target, fill, fill.target, rim, rim.target);

    for (const [bone, turn] of Object.entries(spec.pose ?? {})) {
        const node = vrm.humanoid.getNormalizedBoneNode(bone as any);
        if (!node) throw new Error("no bone " + bone);
        node.rotation.set(
            ...(turn.map((d) => (d * Math.PI) / 180) as [
                number,
                number,
                number
            ])
        );
    }
    for (const [name, weight] of Object.entries(spec.expression ?? {})) {
        if (!vrm.expressionManager?.getExpression(name))
            throw new Error("no expression " + name);
        vrm.expressionManager.setValue(name, weight);
    }
    if (spec.lookAt && vrm.lookAt) {
        const at = new THREE.Object3D();
        at.position.set(...spec.lookAt);
        scene.add(at);
        vrm.lookAt.target = at;
    }
    vrm.update(1 / 60);
    renderer.render(scene, camera);
    await new Promise((done) => setTimeout(done, 80));
    renderer.render(scene, camera);
    (window as any).__done = {
        triangles,
        draws,
        bones: Object.keys(vrm.humanoid.humanBones).length,
        expressions: vrm.expressionManager?.expressions.map(
            (e) => e.expressionName
        ),
        meta: (vrm.meta as any).name,
    };
}

main().catch((error) => {
    (window as any).__error = String(error?.stack || error);
    document.body.append(String(error));
});
