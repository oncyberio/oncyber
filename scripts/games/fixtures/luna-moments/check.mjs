// node check.mjs <patched game directory>. No browser, GPU or network.
import test from "node:test";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
const root = resolve(process.argv[2]);
const load = (path) => import(pathToFileURL(join(root, path)));
const requireGame = createRequire(join(root, "oncyber/package.json"));
const T = requireGame("three");
const { frameGallery, galleryPhoto } = await load(
    "oncyber/src/gallery-moment.js"
);
const { galleryPlan: g, laneOffsets } = await load("src/galleryPlan.ts");
const { CanPlace, spots, stance } = await load("src/canPlace.ts");
const { galleryPose } = await load("src/canPose.ts");
const { tip, bore } = await load("src/galleryToy.ts");
const { JSDOM } = createRequire(
    new URL("../../../../frontend/package.json", import.meta.url)
)("jsdom");

test("Flower Dial keeps one planted bed and eases the pose into the meadow", async () => {
    const { portraitFlowers, portraitMotion, portraitTime } = await load(
        "src/flowerField.ts"
    );
    const { root, frame, sites } = portraitFlowers();
    const flowers = root.getObjectByName("Meadow · portrait flowers");
    const camera = new T.PerspectiveCamera(62, 16 / 9, 0.025, 180);
    const head = new T.Vector3(0, 1.6, 0);
    const loose = root.getObjectByName("Flower Dial · loose petals");
    const initial = flowers.instanceMatrix.array.slice();
    const looseInitial = loose.instanceMatrix.array.slice();
    assert.equal(loose.geometry.attributes.uv.count, loose.geometry.attributes.position.count);
    assert.equal(sites.length, 184);
    assert.equal(flowers.count, sites.length);
    for (const age of [-1 / 24, 0, 0.3, 0.68, 1.5, 3.2, 8]) {
        frame(portraitTime + age, head, 0.27, camera);
        assert.deepEqual(flowers.instanceMatrix.array, initial);
        assert.deepEqual(loose.instanceMatrix.array, looseInitial);
        assert.equal(loose.visible, age <= 1.5);
    }
    const desktop = loose.count;
    camera.aspect = 0.48;
    frame(1.4, head, -1.45, camera);
    assert(loose.visible && loose.count > 0 && loose.count < desktop);
    assert.deepEqual(flowers.instanceMatrix.array, initial);
    const rest = portraitMotion(portraitTime);
    assert(Math.abs(rest - portraitMotion(portraitTime - 1 / 24)) < 0.002);
    assert(Math.abs(rest - portraitMotion(portraitTime + 0.68)) < 0.004);
    assert(portraitMotion(portraitTime + 2) > rest + 0.9);
    for (const mesh of [flowers, loose]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
        mesh.dispose();
    }
});

test("Flower Dial leaves clearance between fully open neighbours", async () => {
    const { portraitFlowers, flowerField } = await load("src/flowerField.ts");
    const { root, sites } = portraitFlowers();
    const field = flowerField(undefined, sites);
    const planted = root.getObjectByName("Meadow · portrait flowers");
    const meadow = field.scene.getObjectByName("Meadow · wildflowers");
    const m = new T.Matrix4(), axis = new T.Vector3();
    // Compare the footprint of the open heads. The wider meadow's stems
    // are tilted, so measuring the root distance alone misses collisions.
    const cups = [];
    function add(x, z, radius) {
        for (const other of cups) {
            const spacing = (x - other.x) ** 2 + (z - other.z) ** 2;
            if (spacing < (other.radius + radius) ** 2)
                assert.fail("Overlapping flower heads at " + x + ", " + z);
        }
        cups.push({ x, z, radius });
    }
    for (let i = 0; i < planted.count; i++) {
        planted.getMatrixAt(i, m);
        const radius = axis.setFromMatrixColumn(m, 0).length();
        assert(radius > 0.025);
        add(sites[i].x, -sites[i].y, 1.08 * radius);
    }
    assert(meadow.count > 1500);
    for (let i = 0; i < meadow.count; i++) {
        meadow.getMatrixAt(i, m);
        const radius = axis.setFromMatrixColumn(m, 0).length() * 0.072;
        const tip = new T.Vector3(0, 0.21, 0).applyMatrix4(m);
        add(tip.x, tip.z, radius + 0.02);
    }
    field.dispose();
    for (const group of [root, field.scene]) {
        group.traverse(mesh => {
            if (!mesh.isMesh) return;
            mesh.geometry.dispose();
            mesh.material.dispose();
            if (mesh.isInstancedMesh) mesh.dispose();
        });
    }
});

test("both profile avatars stay unlit, keep the print and cast shadows without affecting Summer", async () => {
    const { unlitProfile, profileMeshes } = await load(
        "oncyber/moment-runtime/profile-light.js"
    );
    const catalogue = requireGame(
        new URL(
            "../../../../frontend/components/_3DExhibit-v2/three/factory/player/vrms.json",
            import.meta.url
        ).pathname
    );
    for (const key of ["square", "check", "regulars-summer"]) {
        for (const ref of [catalogue[key].url, catalogue[key].urlCompressed]) {
            const paint = new T.MeshStandardMaterial({
                map: new T.Texture(),
                color: 0x435eaf,
            });
            const mesh = new T.SkinnedMesh(new T.BufferGeometry(), [
                paint,
                paint,
            ]);
            mesh.castShadow = mesh.receiveShadow = true;
            let released = 0;
            paint.addEventListener("dispose", () => released++);
            unlitProfile(ref, mesh);
            const profile = key !== "regulars-summer";
            assert.equal(profileMeshes.has(mesh), profile);
            assert.equal(!!mesh.material[0].isMeshBasicMaterial, profile);
            assert.equal(mesh.material[0], mesh.material[1]);
            assert.equal(mesh.material[0].map, paint.map);
            assert.equal(mesh.material[0].color.getHex(), paint.color.getHex());
            assert.equal(mesh.receiveShadow, !profile);
            assert(mesh.castShadow);
            assert.equal(released, Number(profile));
            mesh.material[0].dispose();
            paint.map.dispose();
            mesh.geometry.dispose();
        }
    }
});

test("the bottle starts once, only on the matching SDK receipt, and pops after half a second", async () => {
    const { bottleCounter } = await load("oncyber/src/bottle-counter.js");
    const { connectCommerce } = await load(
        "oncyber/moment-runtime/commerce.ts"
    );
    const { refreshment } = await load("src/refreshment.ts");
    const { commerce } = requireGame("./moment-runtime/lemonade.json");
    const { window } = new JSDOM();
    const controller = new AbortController();
    const orders = [];
    const store = connectCommerce(commerce, {
        location: { origin: "https://example.com" },
        parent: {
            postMessage(data, origin, [port]) {
                orders.push({ data, port });
            },
        },
    });
    const counter = bottleCounter(store, controller.signal);
    const answer = (body) => {
        const { data, port } = orders.at(-1);
        port.postMessage({
            type: "oncyber:game:purchase-result",
            request: data.request,
            ...body,
        });
    };
    let fizz = 0;
    let served = 0;
    const notices = [];
    globalThis.document = window.document;
    window.HTMLCanvasElement.prototype.getContext = () => ({
        fillRect() {},
        beginPath() {},
        ellipse() {},
        fill() {},
        fillText() {},
    });
    let drink;
    try {
        drink = refreshment(
            new T.Scene(),
            new T.PerspectiveCamera(),
            new T.Data3DTexture(),
            { fizz: () => fizz++ }
        );
        const press = () =>
            counter.order(
                drink,
                () => {
                    assert(drink.open());
                    served++;
                },
                (note) => notices.push(note)
            );
        assert.equal(counter.price, "2¢");
        const payment = press();
        await press();
        assert.equal(orders.length, 1);
        assert.equal(orders[0].data.cents, 2);
        assert.equal(orders[0].data.product, "lemonade");
        answer({ pending: true });
        answer({ bought: true, request: "other", order: "other" });
        await new Promise((r) => setTimeout(r, 10));
        assert.equal(drink.active, false);
        assert.equal(counter.pending, true);
        answer({ bought: true, order: orders[0].data.request });
        await payment;
        assert.equal(orders.length, 1);
        assert.equal(drink.active, true);
        await press();
        assert.equal(orders.length, 1);
        drink.tick(0.49);
        drink.pose();
        assert.equal(drink.bottle.visible, true);
        assert.equal(fizz, 0);
        drink.tick(0.02);
        assert.equal(fizz, 1);
        for (let i = 0; i < 140; i++) drink.tick(1 / 60);
        assert.equal(drink.active, false);
        for (const reason of ["cancelled", "failed", "busy"]) {
            const next = press();
            answer({ bought: false, reason });
            await next;
            assert.equal(drink.active, false);
        }
        assert.equal(notices.length, 1);
        const gone = press();
        controller.abort();
        answer({ bought: true, order: orders.at(-1).data.request });
        await gone;
        assert.equal(served, 1);
    } finally {
        counter.dispose();
        for (const { port } of orders) port.close();
        drink?.dispose();
        window.close();
        delete globalThis.document;
    }
});

for (const lane of laneOffsets) {
    const x = g.player + lane * g.laneStep;
    const c = Math.cos(g.yaw),
        s = Math.sin(g.yaw);
    const spot = new T.Vector3(
        g.x + x * c + g.distance * s,
        0,
        g.z - x * s + g.distance * c
    );
    for (const aspect of [390 / 844, 16 / 9, 5 / 4]) {
        test(
            "shooter in crop, counter in front of near plane " +
                lane +
                " / " +
                aspect.toFixed(2),
            () => {
                const cam = new T.PerspectiveCamera(60, aspect, 0.01, 140);
                frameGallery(cam, spot, aspect);
                function project(x, y, z) {
                    const p = new T.Vector3(x, y, z).project(cam);
                    assert(p.z > -1 && p.z < 1);
                    assert(Math.abs(p.x * Math.max(1, aspect / 1.25)) < 0.95);
                    const screenY = (1 - p.y * Math.max(1, 1.25 / aspect)) / 2;
                    assert(screenY > 0.04 && screenY < 0.96);
                    return screenY;
                }
                const head = project(spot.x, 1.88, spot.z);
                assert(cam.position.x < spot.x);
                if (head < 0.2) {
                    const face = project(spot.x, 1.55, spot.z);
                    assert(face > 0.22 && face < 0.43);
                    assert(project(spot.x, 0.84, spot.z) > 0.8);
                } else {
                    // Earlier park fixtures use a full-length photograph.
                    project(spot.x, 0, spot.z);
                    for (const sx of [-4.7, 4.7]) {
                        project(sx, 9.3, 17.7);
                        assert(project(sx, 7.49, 17.7) < head);
                    }
                }
                // The whole near plane of the final 5:4 print must clear
                // the counter, even on the oblique side of the photograph.
                for (const x of [-1, 1])
                    for (const y of [-1, 1]) {
                        const p = new T.Vector3(
                            x / Math.max(1, aspect / 1.25),
                            y / Math.max(1, 1.25 / aspect),
                            -1
                        ).unproject(cam);
                        assert((p.x - g.x) * s + (p.z - g.z) * c > 1.291);
                    }
                for (const dx of [-0.65, 0.65]) {
                    const lip = new T.Vector3(
                        g.x + (x + dx) * c + 1.291 * s,
                        1.063,
                        g.z - (x + dx) * s + 1.291 * c
                    );
                    assert(lip.project(cam).z < -1);
                }
            }
        );
    }
}

for (const fail of [false, true])
    test(
        "one pass restores view and bystanders on " +
            (fail ? "failure" : "success"),
        async () => {
            const camera = new T.PerspectiveCamera(48, 16 / 9, 0.025, 150);
            camera.position.set(1, 2, 3);
            camera.lookAt(1, 4, 7);
            camera.zoom = 1.3;
            camera.updateProjectionMatrix();
            camera.updateMatrixWorld(true);
            const original = camera.clone(false);
            const root = { visible: true };
            let draws = 0,
                restores = 0,
                redraws = 0;
            const game = {
                spot: { x: 0, z: 0 },
                state: { finished: true, shots: 14 },
                place: { local: { slot: 0 } },
                restore() {
                    restores++;
                },
            };
            const park = {
                canGame: game,
                draw(dt, _, portrait) {
                    draws++;
                    assert.equal(portrait, true);
                    assert.equal(root.visible, false);
                    if (fail) throw new Error("simulated GPU error");
                },
            };
            const saved = globalThis.document;
            const liveCanvas = { width: 1440, height: 900 };
            const copies = [];
            globalThis.document = {
                createElement: () => ({
                    getContext: () => ({
                        drawImage(...args) {
                            assert.equal(draws, 1);
                            assert.equal(restores, 0);
                            copies.push(args);
                        },
                    }),
                }),
            };
            globalThis.createImageBitmap = async (c) => [c.width, c.height];
            try {
                const shot = galleryPhoto({
                    park,
                    camera,
                    canvas: liveCanvas,
                    peers: new Map([[1, { avatar: { root } }]]),
                    pose() {
                        game.posed = true;
                    },
                    redraw() {
                        redraws++;
                    },
                });
                if (fail) await assert.rejects(shot, /simulated GPU error/);
                else assert.deepEqual(await shot, [1000, 800]);
                assert.equal(copies.length, fail ? 0 : 1);
                if (!fail) {
                    assert.equal(copies[0][0], liveCanvas);
                    assert.deepEqual(copies[0].slice(1), [
                        157.5, 0, 1125, 900, 0, 0, 1000, 800,
                    ]);
                }
                assert.deepEqual(
                    [draws, restores, redraws, root.visible],
                    [1, 1, 1, true]
                );
                assert(
                    camera.projectionMatrix.equals(original.projectionMatrix)
                );
                assert(camera.position.equals(original.position));
                assert(camera.quaternion.equals(original.quaternion));
                assert.equal(camera.near, original.near);
                game.watching = true;
                await assert.rejects(galleryPhoto({ park }), /local turn/);
            } finally {
                globalThis.document = saved;
                delete globalThis.createImageBitmap;
            }
        }
    );

test("real round, in-hand 3D card and keyboard in both lanes, replay and existing host fallback", async () => {
    const esbuild = requireGame("esbuild");
    // Stub the rack geometry, wall art and portable renderer. Use real scoring, seat claims, hand IK, paper, camera and controls.
    const built = await esbuild.build({
        entryPoints: [join(root, "src/canGame.ts")],
        bundle: true,
        write: false,
        format: "cjs",
        platform: "node",
        external: ["three"],
        loader: { ".css": "empty" },
        plugins: [
            {
                name: "no-gpu",
                setup(build) {
                    build.onResolve(
                        { filter: /^\.\/(canStage|galleryPaper|canPose)$/ },
                        (a) => ({ path: a.path, namespace: "stub" })
                    );
                    build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
                        contents: `
                    const empty = () => {};
                    const lane = stand => ({stand,aimed:{x:0,y:0},pose(player, human, painted, view){player.view=view},rack:empty,restore:empty,reset:empty,frame:empty,flash:empty,impact:empty,
                        screen:()=>[0,0],tumble:empty,dispose:empty,view:{centered:true,center:empty}});
                    export const canStages=()=>({lanes:${JSON.stringify(
                        spots
                    )}.map(lane),dispose:empty});
                    export const makeGalleryPaper=()=>({texture:null,refresh:empty,dispose:empty}); export const portableVisitor=empty;
                `,
                    }));
                },
            },
        ],
    });
    esbuild.stop();
    const mod = { exports: {} };
    new Function("module", "exports", "require", built.outputFiles[0].text)(
        mod,
        mod.exports,
        requireGame
    );
    const { window } = new JSDOM("<!doctype html>", {
        pretendToBeVisual: true,
        url: "http://localhost/",
    });
    globalThis.document = window.document;
    globalThis.matchMedia = () => ({ matches: false });
    let callback;
    globalThis.requestAnimationFrame = (cb) => {
        callback = cb;
        return 1;
    };
    globalThis.cancelAnimationFrame = () => {
        callback = null;
    };
    const proto = Object.getPrototypeOf(document.createElement("dialog"));
    proto.showModal = function () {
        this.open = true;
    };
    proto.close = function () {
        this.open = false;
        this.dispatchEvent(new window.Event("close"));
    };
    try {
        for (const slot of [0, 1, null]) {
            const scene = new T.Scene();
            const camera = new T.PerspectiveCamera(
                60,
                slot === 0 ? 16 / 9 : 390 / 844,
                0.05,
                100
            );
            const game = mod.exports.canGame(
                scene,
                camera,
                {},
                false,
                { cans() {} },
                { read: async () => ({ score: 0 }), merge: async (r) => r },
                true
            );
            const calls = [];
            const card = document.createElement("canvas");
            card.width = card.height = 1064;
            let printed;
            let supported = false;
            if (slot !== null)
                (game.setScorePhoto ?? game.setMoments)({
                    canPrint: true,
                    get available() {
                        return supported;
                    },
                    get canMint() {
                        return slot === 1 && supported;
                    },
                    print: async (score, cans) => {
                        const player = {};
                        game.beforeDraw(player);
                        assert.equal(player.view, "first");
                        game.beforeDraw(player, undefined, undefined, true);
                        assert.equal(player.view, "portrait");
                        printed = [score, cans];
                        return card;
                    },
                    open: async (...args) => {
                        calls.push(args);
                        return "closed";
                    },
                    cancel() {},
                });
            game.open(slot ?? 0);
            const mint = game.dialog.querySelector(".mint");
            const button = mint ?? game.dialog.querySelector(".souvenir");
            assert(!game.dialog.textContent.includes("Save PNG"));
            assert(button.hidden);
            game.key("Space");
            if (game.state.theatre) {
                for (let i = 0; i < 38; i++) game.tick(0.05);
                assert.equal(game.state.score, 0);
                game.key("ArrowRight");
                game.key("KeyI");
                assert(game.state.scoped);
                game.key("Space");
                for (let i = 0; i < 8; i++) game.tick(0.05);
                assert.equal(game.state.score, 10);
                game.key("KeyI");
            }
            callback = null;
            for (let i = 0; i < 800 && !game.state.finished; i++)
                game.tick(0.05);
            // The round has a short ending of its own before the photograph.
            for (let i = 0; i < 60 && !callback; i++)
                game.tick(0.05);
            const { score, cans, finished } = game.state;
            assert(finished && score > 0 && cans > 0);
            assert.equal(calls.length, 0);
            assert(button.hidden);
            if (slot !== null) {
                await callback();
                assert.deepEqual(printed, [score, cans]);
                assert(game.holding);
                assert(button.hidden);
                supported = true;
                game.tick(1 / 60);
                assert(!button.hidden);
                assert(!game.dialog.querySelector('[aria-keyshortcuts="P"]'));
                assert.equal(
                    button.lastChild.textContent,
                    mint
                        ? slot === 1
                            ? "Mint NFT"
                            : "Preview NFT"
                        : slot === 1
                        ? "Mint"
                        : "Collect"
                );
                supported = false;
                game.tick(1 / 60);
                assert(button.hidden);
                game.dialog.dispatchEvent(
                    new window.KeyboardEvent("keydown", { code: "KeyN" })
                );
                assert.equal(calls.length, 0);
                supported = true;
                const { actor, bones, human } = summerRig();
                actor.position.copy(game.spot);
                actor.position.y = -0.018;
                const page = scene.getObjectByName("Schießbude · score sheet");
                for (let i = 0; i < 40; i++) {
                    game.tick(1 / 60);
                    game.prepare();
                }
                game.dialog.dispatchEvent(
                    new window.KeyboardEvent("keydown", { code: "KeyP" })
                );
                assert.equal(calls.length, 0);
                assert.equal(page.visible, true);
                page.updateMatrixWorld(true);
                assert.equal(page.children[0].material.map.image, card);
                assert.equal(
                    page.children[0].material.map.colorSpace,
                    T.SRGBColorSpace
                );
                const attr = page.children[0].geometry.attributes.position;
                assert(attr.count > 80);
                for (let i = 0; i < attr.count; i++) {
                    const p = new T.Vector3()
                        .fromBufferAttribute(attr, i)
                        .applyMatrix4(page.matrixWorld)
                        .project(camera);
                    assert(
                        Math.max(Math.abs(p.x), Math.abs(p.y)) < 0.93 &&
                            p.z < 1 &&
                            p.z > -1
                    );
                }
                game.beforeDraw(actor, human);
                const head = bones.get("head");
                assert(head.scale.x < 0.001);
                const hand = bones
                    .get("rightMiddleProximal")
                    .getWorldPosition(new T.Vector3());
                const grip = (
                    mint
                        ? new T.Vector3(0.159, -0.009, -0.028)
                        : new T.Vector3(0.136, -0.117, 0)
                )
                    .applyQuaternion(page.quaternion)
                    .add(page.position);
                assert(
                    hand.distanceTo(grip) < 0.015,
                    "hand misses by " + hand.distanceTo(grip)
                );
                game.restore();
                assert.equal(head.scale.x, 1);
                const remote = new CanPlace();
                const packet = { ...game.packet(), id: "holder" };
                remote.receive("other", [packet]);
                assert.equal(remote.bySlot.get(slot).holding, true);
                assert.equal(Object.hasOwn(packet, "image"), false);
            }
            assert.equal(button.hidden, slot === null);
            if (slot !== null) {
                if (slot === 0) button.click();
                else
                    game.dialog.dispatchEvent(
                        new window.KeyboardEvent("keydown", { code: "KeyN" })
                    );
                await Promise.resolve();
                assert.deepEqual(calls, [[score, cans, card]]);
            }
            game.key(slot === 1 ? "KeyE" : "KeyR");
            if (slot !== null) {
                assert(game.paper.status.dropping);
                for (let i = 0; i < 65; i++) game.tick(1 / 60);
                assert(!game.holding);
                assert.equal(card.width, 0);
            }
            if (slot !== 1) assert.equal(game.state.finished, false);
            assert(button.hidden);
            game.key("KeyE");
            assert(!game.dialog.open);
            game.dispose();
        }
    } finally {
        window.close();
        delete globalThis.document;
    }
});

import { readFileSync } from "node:fs";
const { reader, sheetHeight, sheetWidth } = await load("src/galleryReader.ts");
function summerRig() {
    // Read only the GLB node hierarchy. VRM0 faces -Z, and the avatar
    // kit and its parent each supply one half-turn on the gallery axis.
    const bytes = readFileSync(join(root, "oncyber/public/helpers/summer.vrm"));
    const glb = JSON.parse(
        bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString()
    );
    const actor = new T.Group();
    const nodes = glb.nodes.map((n) => {
        const bone = new T.Bone();
        if (n.translation) bone.position.fromArray(n.translation);
        if (n.rotation) bone.quaternion.fromArray(n.rotation);
        if (n.scale) bone.scale.fromArray(n.scale);
        return bone;
    });
    glb.nodes.forEach((n, i) =>
        n.children?.forEach((index) => nodes[i].add(nodes[index]))
    );
    actor.add(...glb.scenes[0].nodes.map((i) => nodes[i]));
    actor.rotation.y = g.yaw;
    actor.position.set(spots[0].x, -0.018, spots[0].z);
    const bones = new Map(
        glb.extensions.VRM.humanoid.humanBones.map(({ bone, node }) => [
            bone,
            nodes[node],
        ])
    );
    const human = { getRawBoneNode: (name) => bones.get(name) ?? null };
    return { actor, bones, human };
}

for (const [lane, spot] of spots.entries()) {
    test(
        "Summer pocket, visible elbow and restored bones in lane " + lane,
        () => {
            const { actor, bones, human } = summerRig();
            const player = new T.Group();
            player.position.set(spot.x, -0.018, spot.z);
            player.rotation.y = stance + Math.PI;
            actor.position.set(0, 0, 0);
            actor.rotation.y = Math.PI;
            actor.scale.setScalar(1.75 / 1.97462);
            player.add(actor);
            const pose = galleryPose();
            const prop = new T.Group();
            prop.scale.setScalar(0.84);
            const camera = new T.PerspectiveCamera();
            frameGallery(camera, spot, 1.25);
            const target = new T.Vector3(
                laneOffsets[lane] * g.laneStep,
                g.shelf + g.spacing * 1.16,
                g.rack + 0.06
            )
                .applyAxisAngle(new T.Vector3(0, 1, 0), g.yaw)
                .add(new T.Vector3(g.x, 0, g.z));
            const at = (name) =>
                bones.get(name).getWorldPosition(new T.Vector3());
            for (const sway of [-0.06, 0, 0.06]) {
                bones.get("spine").rotation.z = sway;
                const before = Array.from(bones.values(), (b) =>
                    b.quaternion.clone()
                );
                assert(
                    pose.pose(
                        player,
                        human,
                        undefined,
                        target,
                        0,
                        prop,
                        false,
                        true
                    )
                );
                const hip = at("leftUpperLeg");
                const wrist = at("leftHand");
                const fingers = at("leftMiddleDistal");
                assert(wrist.y > hip.y && wrist.distanceTo(hip) < 0.09);
                assert(fingers.y < hip.y && fingers.y > hip.y - 0.1);
                assert(Math.hypot(fingers.x - hip.x, fingers.z - hip.z) < 0.04);
                const elbow = at("leftLowerArm").project(camera);
                assert((elbow.x - wrist.project(camera).x) * 500 > 18);
                const cap = prop.localToWorld(new T.Vector3(0, bore, tip));
                for (const point of [at("head"), at("rightHand"), cap]) {
                    const p = point.project(camera);
                    assert(Math.abs(p.x) < 0.92 && Math.abs(p.y) < 0.9);
                    assert(p.z > -1 && p.z < 1);
                }
                pose.restore();
                Array.from(bones.values()).forEach((b, i) =>
                    assert(b.quaternion.equals(before[i]))
                );
            }
        }
    );
}

test("Summer VRM bind skeleton lifts the card, grips both edges and releases", () => {
    const { human, bones } = summerRig();
    const paper = reader();
    paper.page.scale.set(0.272 / sheetWidth, 0.272 / sheetHeight, 1);
    paper.begin(false);
    for (let i = 0; i < 40; i++) {
        paper.advance(1 / 60, false);
        paper.arrange(spots[0], -0.018);
        paper.pose(human, undefined, true);
        if (i === 39)
            for (const side of [1, -1]) {
                const grip = new T.Vector3(side * 0.136, -0.117, 0);
                const finger = bones
                    .get(
                        side === 1
                            ? "rightMiddleProximal"
                            : "leftMiddleProximal"
                    )
                    .getWorldPosition(new T.Vector3());
                paper.page.worldToLocal(finger).multiply(paper.page.scale);
                // The older single-button fixture grips the lower corners.
                // The new photo uses thumbs in front and fingers behind.
                if (finger.z < -0.015) {
                    grip.set(side * 0.159, -side * 0.009, -0.028);
                    const thumb = bones
                        .get(
                            side === 1 ? "rightThumbDistal" : "leftThumbDistal"
                        )
                        .getWorldPosition(new T.Vector3());
                    paper.page.worldToLocal(thumb).multiply(paper.page.scale);
                    assert(thumb.y > -0.077 && thumb.z > 0);
                }
                assert(finger.distanceTo(grip) < 0.015);
            }
        paper.restore();
    }
    paper.pose(human, undefined, false);
    paper.restore();
    paper.drop();
    assert.equal(paper.advance(1.1, false), true);
    assert.equal(paper.page.visible, false);
});

if (requireGame("./game.json").hostFeatures?.includes("commerce")) {
    test("shared park enables the 2¢ offer and local receipt helper only for a matching host", async (t) => {
        const { connectCommerce } = await load("oncyber/moment-runtime/commerce.ts");
        const { listenForReceipt } = await load("oncyber/moment-runtime/receipt.js");
        const { commerce } = requireGame("./moment-runtime/lemonade.json");
        const frame = new EventTarget();
        frame.location = new URL("https://example.test/api/games/releases/park/");
        frame.parent = {};
        let requests = 0;
        for (const [key, value] of Object.entries({
            window: frame,
            parent: frame.parent,
            location: frame.location,
            document: { getElementById() { requests++; return null; } },
            HTMLCanvasElement: class {},
        })) {
            const old = Object.getOwnPropertyDescriptor(globalThis, key);
            Object.defineProperty(globalThis, key, { configurable: true, value });
            t.after(() => {
                if (old) Object.defineProperty(globalThis, key, old);
                else delete globalThis[key];
            });
        }
        const controller = new AbortController();
        const store = connectCommerce(commerce, frame);
        t.after(() => store.dispose());
        listenForReceipt(store, controller.signal);
        const emit = (data) => frame.dispatchEvent(Object.assign(new Event("message"), {
            data, origin: frame.location.origin, source: frame.parent,
            ports: [{ close() {} }],
        }));
        const capture = () => emit("oncyber:receipt-thumbnail");
        const ready = (cents) => emit({
            type: "oncyber:game:commerce-ready",
            prices: { lemonade: cents },
        });
        capture();
        ready(3);
        capture();
        assert.equal(requests, 0);
        ready(2);
        assert.equal(store.available, true);
        assert.equal(store.price("lemonade"), "2¢");
        capture();
        assert.equal(requests, 1);
        controller.abort();
        capture();
        assert.equal(requests, 1);
    });
}
