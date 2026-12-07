/**
 * The page behind view.mjs. With a spec it draws one picture and says
 * when it is done; with none it is a viewer: drag to turn, and a small
 * panel changes who is shown.
 */
import * as THREE from "three/webgpu";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
    EYE_BLUE,
    EYE_BROWN,
    EYE_GREEN,
    buildPerson,
    loadPerson,
    randomWeights,
} from "../../../frontend/features/human-avatar";
import type { BuiltPerson } from "../../../frontend/features/human-avatar";
import { HAIR_STYLES } from "../../../frontend/features/human-avatar/hair";
import { RELAXED } from "../../../frontend/features/human-avatar/pose";
import { shapeOf } from "../make/shape";

interface Spec {
    name: string;
    width: number;
    height: number;
    /** A head of a kind, in place of the average one. */
    kind?: {
        gender: "female" | "male";
        ancestry: "middleEastern" | "asian" | "white" | "black";
    };
    expression?: Record<string, number>;
    /** Seeds for a made-up head and body; 0 is the average. */
    head?: number;
    body?: number;
    /** Body shape weights set by hand, ahead of the seeded ones. */
    bodyShape?: number[];
    /** Head shape weights added to the made-up head's. */
    headShape?: number[];
    headSpread?: number;
    bodySpread?: number;
    skin?: {
        melanin?: number;
        blood?: number;
        hair?: [number, number, number];
    };
    eyes?: "brown" | "blue" | "green";
    scalp?: number;
    clay?: boolean;
    /** As in the list of people: -1 lean to 1 heavy, 0 soft to 1 muscular. */
    weight?: number;
    muscle?: number;
    /** A style of hair by name, grown as strands. */
    hair?: string;
    hairAmount?: number;
    /** Arms at the sides in place of straight out. */
    armsDown?: boolean;
    /** Drawn this many times finer than the picture, then brought down. */
    ratio?: number;
    /** "face" or "body", or a camera of one's own. */
    view?:
        | "face"
        | "body"
        | {
              yaw: number;
              pitch: number;
              distance: number;
              target: [number, number, number];
          };
    yaw?: number;
}

const EYES = { brown: EYE_BROWN, blue: EYE_BLUE, green: EYE_GREEN };
const VIEWS = {
    face: {
        yaw: -25,
        pitch: 3,
        distance: 95,
        target: [0, 160, 5] as [number, number, number],
    },
    body: {
        yaw: 15,
        pitch: 3,
        distance: 600,
        target: [0, 88, 0] as [number, number, number],
    },
};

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
    const given: Spec | null = (window as any).__spec;
    const spec: Spec = given ?? {
        name: "viewer",
        width: window.innerWidth,
        height: window.innerHeight,
    };
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "display:block;width:100vw;height:100vh";
    document.body.style.cssText = "margin:0;background:#1b1d21;overflow:hidden";
    document.body.appendChild(canvas);
    // Pictures are taken with the fallback renderer, which a machine
    // with no graphics card can run; the viewer uses the best there is.
    const renderer = new THREE.WebGPURenderer({
        canvas,
        antialias: true,
        forceWebGL:
            !!given ||
            new URLSearchParams(location.search).get("renderer") === "webgl",
    });
    const ratio = given
        ? spec.ratio ?? 1
        : Math.min(window.devicePixelRatio, 2);
    renderer.setPixelRatio(ratio);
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

    const camera = new THREE.PerspectiveCamera(
        22,
        spec.width / spec.height,
        1,
        4000
    );
    const key = new THREE.DirectionalLight(0xfff1e0, 2.6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.05;
    key.shadow.radius = 3;
    const fill = new THREE.DirectionalLight(0xdde6ff, 0.5);
    const rim = new THREE.DirectionalLight(0xffffff, 1.2);
    scene.add(key, key.target, fill, fill.target, rim, rim.target);
    const target = new THREE.Vector3();

    const frame = (view: Spec["view"]) => {
        const v = typeof view === "object" ? view : VIEWS[view ?? "face"];
        target.set(...v.target);
        camera.position.copy(toward(v.yaw, v.pitch, v.distance)).add(target);
        camera.lookAt(target);
        // The key light's shadow covers what the camera sees.
        const reach = v.distance * 0.2;
        key.position.copy(toward(35, 30, reach * 4)).add(target);
        fill.position.copy(toward(-45, 5, 80)).add(target);
        rim.position.copy(toward(185, 25, 80)).add(target);
        for (const light of [key, fill, rim])
            light.target.position.copy(target);
        const shadow = key.shadow.camera as THREE.OrthographicCamera;
        shadow.left = shadow.bottom = -reach;
        shadow.right = shadow.top = reach;
        shadow.near = reach;
        shadow.far = reach * 8;
        shadow.updateProjectionMatrix();
    };

    const data = await loadPerson("/data");
    let person: BuiltPerson | null = null;
    /** Strand hair is lit by the scene's lights, told to it by hand. */
    const lightHair = () => {
        for (const hair of person?.strands ?? []) {
            hair.setLights(
                [key, fill, rim].map((light) => ({
                    direction: light.position
                        .clone()
                        .sub(light.target.position)
                        .toArray() as [number, number, number],
                    colour: light.color
                        .clone()
                        .multiplyScalar(light.intensity / Math.PI)
                        .toArray() as [number, number, number],
                })),
                [0.3, 0.3, 0.33]
            );
            hair.setView(camera, spec.height * ratio);
        }
    };
    const show = (s: Spec) => {
        if (person) {
            scene.remove(person.object);
            person.dispose();
        }
        // A person of a kind is made as the list of people makes them.
        const listed = s.kind ? shapeOf(data, s) : null;
        const head =
            listed?.head ??
            Array.from(
                s.head ? randomWeights(s.head, 60, s.headSpread ?? 0.9) : []
            );
        const body =
            listed?.body ??
            Array.from(
                s.body ? randomWeights(s.body, 20, s.bodySpread ?? 0.7) : []
            );
        if (!listed) {
            (s.headShape ?? []).forEach(
                (w, k) => (head[k] = (head[k] ?? 0) + w)
            );
            (s.bodyShape ?? []).forEach(
                (w, k) => (body[k] = (body[k] ?? 0) + w)
            );
        }
        person = buildPerson(data, {
            head,
            expression: s.expression,
            body,
            skin: s.skin,
            eyes: EYES[s.eyes ?? "brown"],
            scalp: s.scalp,
            clay: s.clay,
            hair: s.hair ? HAIR_STYLES[s.hair] : undefined,
            hairAmount: s.hairAmount,
            seed: s.head || 1,
            pose: s.armsDown ? RELAXED : undefined,
        });
        lightHair();
        scene.add(person.object);
    };
    show(spec);
    frame(spec.view);
    lightHair();

    if (given) {
        renderer.render(scene, camera);
        await new Promise((done) => setTimeout(done, 50));
        renderer.render(scene, camera);
        (window as any).__done = {
            triangles: person!.triangles,
            strands: person!.strands.map((hair) =>
                hair.setView(camera, spec.height * ratio)
            ),
        };
        return;
    }

    const controls = new OrbitControls(camera, canvas);
    controls.target.copy(target);
    controls.update();
    window.addEventListener("resize", () => {
        renderer.setSize(window.innerWidth, window.innerHeight, false);
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
    });
    panel(spec, (change) => {
        Object.assign(spec, change);
        if ("view" in change) {
            frame(spec.view);
            controls.target.copy(target);
            controls.update();
        } else show(spec);
    });
    let frames = 0;
    let since = performance.now();
    const rate = document.getElementById("rate")!;
    renderer.setAnimationLoop(() => {
        controls.update();
        renderer.render(scene, camera);
        if (++frames === 30) {
            const now = performance.now();
            rate.textContent = `${Math.round(
                30000 / (now - since)
            )} frames a second, ${
                (renderer.backend as any).isWebGPUBackend ? "WebGPU" : "WebGL"
            }, ${person!.triangles} triangles`;
            frames = 0;
            since = now;
        }
    });
}

/** The viewer's controls: plain buttons and sliders, nothing more. */
function panel(spec: Spec, change: (c: Partial<Spec>) => void) {
    const box = document.createElement("div");
    box.style.cssText =
        "position:fixed;left:12px;top:12px;padding:12px;background:#0009;color:#eee;font:13px system-ui;border-radius:8px;display:grid;gap:8px;width:230px";
    const button = (label: string, act: () => void) => {
        const b = document.createElement("button");
        b.textContent = label;
        b.style.cssText =
            "font:inherit;padding:4px 8px;border-radius:6px;border:1px solid #777;background:#222;color:#eee;cursor:pointer";
        b.onclick = act;
        return b;
    };
    const row = (...items: HTMLElement[]) => {
        const r = document.createElement("div");
        r.style.cssText =
            "display:flex;gap:6px;flex-wrap:wrap;align-items:center";
        r.append(...items);
        box.append(r);
    };
    const slider = (label: string, value: number, act: (v: number) => void) => {
        const l = document.createElement("label");
        l.textContent = label;
        l.style.cssText = "display:grid;gap:2px";
        const s = document.createElement("input");
        s.type = "range";
        s.min = "0";
        s.max = "1";
        s.step = "0.01";
        s.value = String(value);
        s.onchange = () => act(Number(s.value));
        l.append(s);
        box.append(l);
    };
    const anyone = () => 1 + Math.floor(Math.random() * 100000);
    row(
        button("New head", () => change({ head: anyone() })),
        button("New body", () => change({ body: anyone() })),
        button("Average", () => change({ head: 0, body: 0 }))
    );
    slider("Melanin", spec.skin?.melanin ?? 0.22, (v) =>
        change({ skin: { ...spec.skin, melanin: v } })
    );
    slider("Blood", spec.skin?.blood ?? 0.45, (v) =>
        change({ skin: { ...spec.skin, blood: v } })
    );
    row(
        button("Brown eyes", () => change({ eyes: "brown" })),
        button("Blue", () => change({ eyes: "blue" })),
        button("Green", () => change({ eyes: "green" }))
    );
    row(
        button("Face", () => change({ view: "face" })),
        button("Body", () => change({ view: "body" })),
        button("Clay", () => change({ clay: !spec.clay })),
        button("Hair", () => change({ scalp: spec.scalp === 0 ? 1 : 0 }))
    );
    const rate = document.createElement("div");
    rate.id = "rate";
    rate.style.opacity = "0.7";
    box.append(rate);
    document.body.append(box);
}

main().catch((error) => {
    (window as any).__error = String(error?.stack || error);
    document.body.append(String(error));
});
