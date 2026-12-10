// Pictures of the built scene from chosen viewpoints, in headless
// Chromium with the site's own three.js build (WebGL), drawn the way the
// room is drawn in a space: unlit, vertex light, range fog, flat sky.
//
//   node tools/preview.mjs [out dir] [view ...]
//
// Views are named in VIEWS below; pictures go to <out dir>/<view>.jpg.
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const THREE_DIR = resolve(root, "node_modules/three");
const U = 1.9;

// [eye x, y, z], [target x, y, z] in metres; y is above the ground there.
export const VIEWS = {
    photo: [[-11.5, 1.8, 19], [1.5, 2.2, 1.5], 62],
    front: [[3, 1.7, 15], [3, 1.6, 2], 70],
    back: [[9, 1.7, -11], [1, 2, 0], 66],
    jeep: [[13.5, 1.5, 13], [9.4, 0.8, 9.2], 60],
    inside: [[2.6, 1.6, 1.3], [-3.6, 1.1, -0.5], 75],
    leanto: [[-0.2, 1.6, 4.3], [7, 1.2, 4.2], 75],
    glen: [[0, 1.7, 9], [-40, 3, 25], 70],
    above: [[-25, 22, 30], [3, 0, 2], 55],
};

const TYPES = {
    ".js": "text/javascript",
    ".glb": "model/gltf-binary",
    ".json": "application/json",
};

const PAGE = (views) => `<!doctype html><html><body style="margin:0">
<canvas id="c" width="1280" height="720"></canvas>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
const info = await (await fetch("/out/scene.json")).json();
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById("c"), antialias: true, preserveDrawingBuffer: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.background = new THREE.Color(info.background);
scene.fog = new THREE.Fog(info.background, info.fog.near, info.fog.far);
const gltf = await new GLTFLoader().loadAsync("/out/scene.raw.glb");
scene.add(gltf.scene);
gltf.scene.getObjectByName("collision_invisible").visible = false;
gltf.scene.getObjectByName("backdrop")?.traverse(o => { if (o.material) o.material.fog = false; o.renderOrder = -1; });
const ray = new THREE.Raycaster();
const floor = gltf.scene.getObjectByName("floor");
const groundAt = (x, z) => { ray.set(new THREE.Vector3(x, 1000, z), new THREE.Vector3(0, -1, 0)); const h = ray.intersectObject(floor, true)[0]; return h ? h.point.y : 0; };
const camera = new THREE.PerspectiveCamera(60, 1280 / 720, 0.1, 2000);
window.shoot = (name) => {
  const [eye, target, fov] = ${JSON.stringify(views)}[name];
  const e = eye.map(v => v * ${U}); const t = target.map(v => v * ${U});
  camera.position.set(e[0], e[1] + groundAt(e[0], e[2]), e[2]);
  camera.lookAt(t[0], t[1] + groundAt(t[0], t[2]), t[2]);
  camera.fov = fov; camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  return document.getElementById("c").toDataURL("image/jpeg", 0.9);
};
window.ready = true;
</script></body></html>`;

async function main() {
    const out = resolve(process.argv[2] || "out/shots");
    const names = process.argv.slice(3).length
        ? process.argv.slice(3)
        : Object.keys(VIEWS);
    await mkdir(out, { recursive: true });
    const server = createServer(async (req, res) => {
        const url = decodeURIComponent(req.url.split("?")[0]);
        try {
            if (url === "/") {
                res.setHeader("content-type", "text/html");
                return res.end(PAGE(VIEWS));
            }
            const file = url.startsWith("/three/")
                ? join(THREE_DIR, url.slice(7))
                : join(root, url);
            res.setHeader(
                "content-type",
                TYPES[extname(file)] || "application/octet-stream"
            );
            res.end(await readFile(file));
        } catch {
            res.statusCode = 404;
            res.end();
        }
    });
    await new Promise((r) => server.listen(0, r));
    const require = createRequire(import.meta.url);
    const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
    const browser = await chromium.launch({
        args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    });
    const page = await browser.newPage({
        viewport: { width: 1280, height: 720 },
    });
    page.on("console", (m) => m.type() === "error" && console.error(m.text()));
    await page.goto(`http://localhost:${server.address().port}/`);
    await page.waitForFunction(() => window.ready, null, { timeout: 120000 });
    const { writeFile } = await import("node:fs/promises");
    for (const name of names) {
        const data = await page.evaluate((n) => window.shoot(n), name);
        await writeFile(
            join(out, `${name}.jpg`),
            Buffer.from(data.split(",")[1], "base64")
        );
        console.log(name);
    }
    await browser.close();
    server.close();
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
