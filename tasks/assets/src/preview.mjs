// Pictures of a GLB from where a visitor would stand: inside a room at eye
// height, or around a picture-built scene from near its camera. (The
// `oncyber look` sheet shows a thing from outside; a room needs the
// inside.) Headless Chromium, WebGL, the site's own three.js build.
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const THREE = resolve(here, "../node_modules/three");
const TYPES = {
    ".js": "text/javascript",
    ".glb": "model/gltf-binary",
    ".html": "text/html",
};

const PAGE = `<!doctype html><html><body style="margin:0;background:#111">
<canvas id="c" width="960" height="640"></canvas>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById("c"), antialias: true, preserveDrawingBuffer: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1a1a);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const hemi = new THREE.HemisphereLight(0xffffff, 0x404040, 0.6);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1.2);
sun.position.set(3, 8, 4);
scene.add(sun);
const camera = new THREE.PerspectiveCamera(70, 960 / 640, 0.02, 200);
const gltf = await new GLTFLoader().loadAsync("/model.glb");
scene.add(gltf.scene);
const box = new THREE.Box3().setFromObject(gltf.scene);
window.box = { min: box.min.toArray(), max: box.max.toArray() };
window.view = (from, to, fov) => {
  camera.fov = fov; camera.updateProjectionMatrix();
  camera.position.fromArray(from); camera.lookAt(new THREE.Vector3().fromArray(to));
  renderer.render(scene, camera);
  return document.getElementById("c").toDataURL("image/png");
};
// One thing on its own: light mostly from the surroundings, so metal has
// something to reflect, and one key light for shape.
window.studio = () => {
  scene.environmentIntensity = 0.9;
  hemi.intensity = 0;
  sun.intensity = 1.1;
  sun.position.set(2, 5, 3);
};
// A view's own light: { env, sun, hemi } strengths, { emissive } how much
// of the light the model carries is kept (0: lights out), and { lamps }
// [{ at, color, power, reach }] point lights to add.
const lamps = [];
const base = { env: scene.environmentIntensity, sun: sun.intensity, hemi: hemi.intensity };
window.light = (setup) => {
  for (const lamp of lamps.splice(0)) scene.remove(lamp);
  if (!setup) setup = {};
  scene.environmentIntensity = setup.env ?? base.env;
  sun.intensity = setup.sun ?? base.sun;
  hemi.intensity = setup.hemi ?? base.hemi;
  scene.traverse((o) => {
    if (o.isMesh && o.material.emissiveMap) o.material.emissiveIntensity = setup.emissive ?? 1;
  });
  for (const l of setup.lamps ?? []) {
    const lamp = new THREE.PointLight(new THREE.Color(...(l.color ?? [1, 1, 1])), l.power ?? 10, l.reach ?? 0, 2);
    lamp.position.fromArray(l.at);
    scene.add(lamp);
    lamps.push(lamp);
  }
};
window.ready = true;
</script></body></html>`;

function views(mode, box) {
    const [min, max] = [box.min, box.max];
    const c = min.map((v, k) => (v + max[k]) / 2);
    if (mode === "inside") {
        const eye = min[1] + 1.6;
        const inset = (a, b) => a + (b - a) * 0.12;
        const corners = [
            [inset(min[0], max[0]), inset(min[2], max[2])],
            [inset(max[0], min[0]), inset(min[2], max[2])],
            [inset(max[0], min[0]), inset(max[2], min[2])],
            [inset(min[0], max[0]), inset(max[2], min[2])],
        ];
        return corners.map(([x, z], i) => ({
            label: `inside, corner ${i + 1}`,
            from: [x, eye, z],
            to: [c[0], eye - 0.3, c[2]],
            fov: 75,
        }));
    }
    if (mode === "object") {
        // Four views around one thing, framed to fit it.
        const r = Math.hypot(...max.map((v, k) => v - min[k])) / 2;
        const fov = 35;
        const d = (r / Math.sin((fov / 2) * (Math.PI / 180))) * 1.05;
        const from = (yaw, pitch) => {
            const [a, b] = [yaw, pitch].map((v) => (v * Math.PI) / 180);
            return [
                c[0] + d * Math.cos(b) * Math.sin(a),
                c[1] + d * Math.sin(b),
                c[2] + d * Math.cos(b) * Math.cos(a),
            ];
        };
        return [
            ["front, three quarters", 35, 20],
            ["side", 90, 8],
            ["back, three quarters", 215, 25],
            ["close, from below", 20, -35],
        ].map(([label, yaw, pitch], i) => ({
            label,
            from:
                i === 3
                    ? from(yaw, pitch).map((v, k) => c[k] + (v - c[k]) * 0.6)
                    : from(yaw, pitch),
            to: c,
            fov,
        }));
    }
    // Around the camera that took the picture (at the origin before
    // levelling; near x = z = 0 at eye height after).
    const eye = Math.max(min[1] + 1.2, 1.4);
    const ahead = [c[0], c[1], c[2]];
    return [
        {
            label: "where the picture was taken",
            from: [0, eye, 0],
            to: ahead,
            fov: 65,
        },
        { label: "a step left", from: [-1.2, eye, 0.3], to: ahead, fov: 65 },
        { label: "a step right", from: [1.2, eye, 0.3], to: ahead, fov: 65 },
        { label: "from above", from: [0, eye + 2.5, 1.5], to: ahead, fov: 65 },
    ];
}

/** Writes a 2 x 2 sheet of views of `glb` to `out` (PNG). */
export async function preview(glb, out, options = {}) {
    const mode = options.mode ?? "inside";
    const model = await readFile(glb);
    const server = createServer(async (req, res) => {
        const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
        try {
            if (url === "/")
                return res
                    .writeHead(200, { "content-type": "text/html" })
                    .end(PAGE);
            if (url === "/model.glb")
                return res
                    .writeHead(200, { "content-type": TYPES[".glb"] })
                    .end(model);
            if (url.startsWith("/three/")) {
                const file = join(THREE, url.slice("/three/".length));
                if (!file.startsWith(THREE)) throw new Error("outside");
                return res
                    .writeHead(200, {
                        "content-type":
                            TYPES[extname(file)] || "application/octet-stream",
                    })
                    .end(await readFile(file));
            }
        } catch {}
        res.writeHead(404).end();
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    // Playwright comes from the machine (cloud sessions have it), not from
    // this package.
    const { chromium } = createRequire(import.meta.url)("playwright");
    const browser = await chromium.launch({
        args: [
            "--use-gl=angle",
            "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader",
        ],
    });
    try {
        const page = await browser.newPage({
            viewport: { width: 960, height: 640 },
        });
        const errors = [];
        page.on("pageerror", (e) => errors.push(e.message));
        await page.goto(`http://127.0.0.1:${server.address().port}/`);
        await page
            .waitForFunction(() => window.ready || false, null, {
                timeout: 60_000,
            })
            .catch(() => {
                throw new Error(
                    `the preview page did not load the model: ${errors.join(
                        "; "
                    )}`
                );
            });
        const box = await page.evaluate(() => window.box);
        if (mode === "object") await page.evaluate(() => window.studio());
        const shots = [];
        let lit = false;
        for (const v of options.views ?? views(mode, box)) {
            if (v.light !== undefined || lit) {
                await page.evaluate((setup) => window.light(setup), v.light);
                lit = v.light !== undefined;
            }
            const data = await page.evaluate(
                ([f, t, fov]) => window.view(f, t, fov),
                [v.from, v.to, v.fov]
            );
            const label = Buffer.from(
                `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="640"><rect x="10" y="10" width="${
                    v.label.length * 9 + 20
                }" height="28" fill="rgba(0,0,0,0.6)"/><text x="20" y="30" font-family="sans-serif" font-size="16" fill="white">${
                    v.label
                }</text></svg>`
            );
            shots.push(
                await sharp(Buffer.from(data.split(",")[1], "base64"))
                    .composite(v.label ? [{ input: label }] : [])
                    .png()
                    .toBuffer()
            );
        }
        await sharp({
            create: {
                width: 1920,
                height: 1280,
                channels: 3,
                background: "#000",
            },
        })
            .composite(
                shots.map((input, i) => ({
                    input,
                    left: (i % 2) * 960,
                    top: Math.floor(i / 2) * 640,
                }))
            )
            .jpeg({ quality: 88 })
            .toFile(out);
        return { out, box };
    } finally {
        await browser.close();
        server.close();
    }
}
