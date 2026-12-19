// Chat lines over avatars: the kit says where each speaker's name tag is
// drawn and leaves that tag out while the page draws the line in its place
// (docs/games/voice-chat.md).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as THREE from "three";
import { createAvatarKit, tagPlace } from "../src/index.ts";
import {
    drawnDepth,
    emMetres,
    speechScale,
    TAG_PULL,
} from "../src/labels/index.ts";

const file = (path) => new URL(path, import.meta.url);
const locomotion = JSON.parse(
    readFileSync(file("../motion/locomotion.json"), "utf8")
);
// A canvas good enough for sprites in Node.
const canvas = (width, height) => ({
    width,
    height,
    getContext: () =>
        new Proxy(
            { measureText: (s) => ({ width: s.length * 28 }) },
            { get: (t, k) => t[k] ?? (() => {}), set: () => true }
        ),
});
const VIEW = { width: 1280, height: 720 };

function lens(fov = 50) {
    const camera = new THREE.PerspectiveCamera(fov, 16 / 9, 0.1, 100);
    camera.position.set(0, 0, 0);
    camera.lookAt(0, 0, -1);
    camera.updateMatrixWorld();
    return camera;
}

// The page's part, as `connectSpeech()` hands it to a game.
function page(...ids) {
    const said = new Set(ids);
    const sent = [];
    return {
        said,
        sent,
        speaking: (id) => said.has(id),
        get any() {
            return said.size > 0;
        },
        place(points) {
            sent.push([...points]);
        },
        get last() {
            return sent.at(-1);
        },
    };
}

function kitFor(overrides = {}) {
    let clock = 10;
    const kit = createAvatarKit({
        services: { identity: {} },
        motion: async () => locomotion,
        canvas,
        now: () => clock,
        onError() {},
        viewport: () => VIEW,
        ...overrides,
    });
    const scene = new THREE.Scene();
    scene.add(kit.self.root, kit.group);
    const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 100);
    camera.position.set(0, 2.3, 4.8);
    camera.lookAt(0, 1.25, 0);
    const frame = (seconds = 1 / 30) => {
        clock += seconds;
        kit.update(seconds, camera);
        scene.updateMatrixWorld(true);
    };
    const peers = (...list) =>
        kit.setPeers(
            list.map(([id, x]) => ({ id, name: id, x, y: 0, z: 0, h: 0, a: 0 }))
        );
    return { kit, scene, camera, frame, peers };
}
const gate = (player) => player.tag.object.parent;

test("a tag's place is the centre of the label the kit draws, at its size", () => {
    const camera = lens();
    const place = tagPlace(new THREE.Vector3(0, 0, -6), camera, 1280, 720);
    assert.equal(place.x, 0.5);
    assert.equal(place.y, 0.5);
    // The label is drawn 0.3 m toward the camera, and its em follows.
    const perUnit = 360 / Math.tan(THREE.MathUtils.degToRad(25));
    const depth = drawnDepth(6, 6, TAG_PULL);
    const em = (emMetres(depth, perUnit) * perUnit) / depth;
    assert.ok(Math.abs(place.scale - speechScale(em)) < 1e-9);
    assert.ok(em > 8 && em < 10, `a tag six metres away is small (${em})`);

    // To the right and above the middle: right of 0.5, and above it.
    const off = tagPlace(new THREE.Vector3(2, 1, -6), camera, 1280, 720);
    assert.ok(off.x > 0.6 && off.x < 1 && off.y < 0.4 && off.y > 0);
    // The pull is along the ray: it moves the label nowhere in the frame.
    const flat = new THREE.Vector3(2, 1, -6).project(camera);
    assert.ok(Math.abs(off.x - (flat.x + 1) / 2) < 1e-9);
    assert.ok(Math.abs(off.y - (1 - flat.y) / 2) < 1e-9);
});

test("near and far tags keep the sizes the kit's labels are clamped to", () => {
    const camera = lens();
    const near = tagPlace(new THREE.Vector3(0, 0, -1.5), camera, 1280, 720);
    const far = tagPlace(new THREE.Vector3(0, 0, -25), camera, 1280, 720);
    // 13.6 px and 7.2 px an em: the player tag's cap and floor.
    assert.ok(Math.abs(near.scale - speechScale(13.6)) < 1e-6);
    assert.ok(Math.abs(far.scale - speechScale(7.2)) < 1e-6);
});

test("no place where the kit draws no tag", () => {
    const camera = lens();
    const at = (x, y, z, w = 1280, h = 720) =>
        tagPlace(new THREE.Vector3(x, y, z), camera, w, h);
    assert.equal(at(0, 0, 6), null, "behind the camera");
    assert.equal(at(0, 0, -0.3), null, "closer than a tag is shown");
    assert.equal(at(0, 0, -31), null, "farther than a tag is shown");
    assert.equal(at(30, 0, -6), null, "off the side of the frame");
    assert.equal(at(0, 12, -6), null, "above the frame");
    assert.equal(at(0, 0, -6, 0, 0), null, "no picture to measure");
    assert.equal(at(0, 0, -6, NaN, NaN), null);
    // Just past an edge the label still shows: it is placed.
    const edge = at(5.2, 0, -6);
    assert.ok(edge && edge.x > 1 && edge.x < 1.25);
});

test("an orthographic camera places tags by its own scale", () => {
    const camera = new THREE.OrthographicCamera(-8, 8, 4.5, -4.5, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const place = tagPlace(new THREE.Vector3(4, 2.25, 0), camera, 1280, 720);
    assert.ok(Math.abs(place.x - 0.75) < 1e-9);
    assert.ok(Math.abs(place.y - 0.25) < 1e-9);
    // 80 px a metre: 0.0648 m an em is 5.2 px, held at the 7.2 px floor.
    assert.ok(Math.abs(place.scale - speechScale(7.2)) < 1e-6);
    // Distance does not hide a tag where nothing shrinks with it.
    assert.ok(tagPlace(new THREE.Vector3(0, 0, -40), camera, 1280, 720));
});

test("kit: a speaker's tag is reported and left out, and comes back", () => {
    const speech = page();
    const { kit, frame, peers } = kitFor({ speech });
    peers(["ada", 1.5], ["ben", -1.5]);
    frame();
    frame(0.2);
    const [ada, ben] = [kit.others.get("ada"), kit.others.get("ben")];
    assert.equal(speech.sent.length, 2, "asked every frame");
    assert.deepEqual(speech.last, [], "nobody speaks, nothing is placed");
    assert.equal(gate(ada).visible, true);

    speech.said.add("ada");
    frame();
    assert.deepEqual(
        speech.last.map((p) => p.id),
        ["ada"]
    );
    const [at] = speech.last;
    // Ada stands to the right of the middle; her tag is over her head.
    assert.ok(at.x > 0.55 && at.x < 0.8, `x ${at.x}`);
    assert.ok(at.y > 0.2 && at.y < 0.5, `y ${at.y}`);
    assert.ok(at.scale > 0);
    assert.equal(ada.said, true);
    assert.equal(gate(ada).visible, false, "the page draws its twin");
    assert.equal(ada.tag.object.visible, true, "the game's own switch");
    assert.equal(ben.said, false);
    assert.equal(gate(ben).visible, true);
    assert.equal(kit.inspect().avatarSpeech, 1);
    assert.equal(kit.inspect().avatarSpeechSelf, false);

    // The place is the tag's own: the object the label hangs on.
    const flat = ada.tag.object.getWorldPosition(new THREE.Vector3()).project(
        (() => {
            const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 100);
            camera.position.set(0, 2.3, 4.8);
            camera.lookAt(0, 1.25, 0);
            camera.updateMatrixWorld();
            return camera;
        })()
    );
    assert.ok(Math.abs(at.x - (flat.x + 1) / 2) < 1e-6);
    assert.ok(Math.abs(at.y - (1 - flat.y) / 2) < 1e-6);

    // The line goes: the tag is the kit's again.
    speech.said.clear();
    frame();
    assert.deepEqual(speech.last, []);
    assert.equal(ada.said, false);
    assert.equal(gate(ada).visible, true);
    assert.equal(kit.inspect().avatarSpeech, 0);
    kit.dispose();
});

test("kit: the visitor's own line stands over their own body", () => {
    const speech = page("me", "ada");
    let me = "";
    const { kit, frame, peers } = kitFor({ speech, selfId: () => me });
    peers(["ada", 1.5]);
    frame();
    frame();
    assert.deepEqual(
        speech.last.map((p) => p.id),
        ["ada"],
        "no room id yet: the visitor is not placed"
    );
    assert.equal(kit.selfSaid, false);
    me = "me";
    frame();
    assert.deepEqual(speech.last.map((p) => p.id).sort(), ["ada", "me"]);
    const mine = speech.last.find((p) => p.id === "me");
    // The visitor stands in the middle; the place is over their head.
    assert.ok(Math.abs(mine.x - 0.5) < 1e-6, `x ${mine.x}`);
    assert.ok(mine.y > 0.2 && mine.y < 0.5, `y ${mine.y}`);
    assert.equal(kit.selfSaid, true);
    assert.equal(kit.inspect().avatarSpeechSelf, true);

    // First person: the body is not drawn, so there is nowhere to stand.
    kit.self.root.visible = false;
    frame();
    assert.deepEqual(
        speech.last.map((p) => p.id),
        ["ada"]
    );
    assert.equal(kit.selfSaid, false);
    kit.self.root.visible = true;
    kit.self.root.removeFromParent();
    frame();
    assert.equal(kit.selfSaid, false, "a body in no scene is not drawn");
    // In a group of the game's own, as the starter holds it.
    const holder = new THREE.Group();
    holder.add(kit.self.root);
    frame();
    assert.equal(kit.selfSaid, false, "nor is one in a group in no scene");
    kit.group.parent.add(holder);
    holder.position.set(-1, 0, 0);
    frame();
    assert.equal(kit.selfSaid, true);
    assert.ok(speech.last.find((p) => p.id === "me").x < 0.45);
    kit.dispose();
});

test("kit: nobody is placed where their tag would not be drawn", () => {
    const speech = page("ada", "ben", "cy", "dee");
    const hidden = [];
    const { kit, camera, frame, peers } = kitFor({
        speech,
        tagHidden(point, id) {
            hidden.push(id);
            return id === "ben" && point.y > 1.9;
        },
    });
    // Cy is behind the camera, Dee past the distance tags are shown at.
    peers(["ada", 1.5], ["ben", -1.5]);
    kit.setPeers([
        { id: "ada", name: "ada", x: 1.5, z: 0 },
        { id: "ben", name: "ben", x: -1.5, z: 0 },
        { id: "cy", name: "cy", x: 0, z: 9 },
        { id: "dee", name: "dee", x: 0, z: -40 },
    ]);
    frame();
    frame();
    assert.deepEqual(
        speech.last.map((p) => p.id),
        ["ada"]
    );
    assert.ok(hidden.includes("ben"), "the game was asked about the wall");
    for (const id of ["ben", "cy", "dee"]) {
        const player = kit.others.get(id);
        assert.equal(player.said, false, id);
        assert.equal(gate(player).visible, true, `${id} keeps their tag`);
    }
    // A tag the game hides itself is not the page's to draw either.
    kit.others.get("ada").tag.object.visible = false;
    frame();
    assert.deepEqual(speech.last, []);
    assert.equal(kit.others.get("ada").said, false);
    kit.others.get("ada").tag.object.visible = true;
    // Everyone out of the scene: nothing is drawn, nothing is placed.
    kit.group.removeFromParent();
    frame();
    assert.deepEqual(speech.last, []);
    // The camera turns away from Ada: her tag leaves the frame.
    kit.group.visible = true;
    new THREE.Scene().add(kit.group);
    frame();
    assert.equal(speech.last.length, 1);
    camera.lookAt(-40, 1.25, 4.8);
    frame();
    assert.deepEqual(speech.last, []);
    kit.dispose();
});

test("kit: a paused game redrawn still says where the tags are, and dispose gives them back", () => {
    const speech = page();
    const { kit, camera, frame, peers } = kitFor({ speech });
    peers(["ada", 1.5]);
    frame();
    frame();
    const ada = kit.others.get("ada");
    const x = ada.avatar.root.position.x;
    // The page says who speaks while the game's clock is stopped.
    speech.said.add("ada");
    kit.placeSpeech(camera);
    assert.deepEqual(
        speech.last.map((p) => p.id),
        ["ada"]
    );
    assert.equal(gate(ada).visible, false);
    assert.equal(ada.avatar.root.position.x, x, "nobody moved");
    const sent = speech.sent.length;
    kit.dispose();
    assert.equal(speech.sent.length, sent + 1);
    assert.deepEqual(speech.last, [], "the page stops drawing over them");
    kit.placeSpeech(camera);
    assert.equal(speech.sent.length, sent + 1, "a disposed kit says nothing");
});

test("kit: without a picture size or a speech link, nothing is said and nothing breaks", () => {
    // Node has no window: without `viewport` there is nothing to measure.
    const speech = page("ada");
    const bare = kitFor({ speech, viewport: undefined });
    bare.peers(["ada", 1.5]);
    bare.frame();
    bare.frame();
    assert.deepEqual(speech.last, []);
    assert.equal(gate(bare.kit.others.get("ada")).visible, true);
    bare.kit.dispose();

    const none = kitFor({});
    none.peers(["ada", 1.5]);
    none.frame();
    none.kit.placeSpeech(none.camera);
    assert.equal(none.kit.others.get("ada").said, false);
    assert.equal(none.kit.inspect().avatarSpeech, 0);
    assert.equal(none.kit.selfSaid, false);
    none.kit.dispose();
});
