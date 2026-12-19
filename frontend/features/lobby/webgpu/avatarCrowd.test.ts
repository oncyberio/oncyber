/** @jest-environment jsdom */
import * as THREE from "three/webgpu";
import {
    LobbyAvatarCrowd,
    crowdClipFrames,
    crowdRevealFront,
    fitCrowdMotion,
} from "./avatarCrowd";
import { readGlb } from "../../regulars/avatarFiles.jest";
import {
    REGULARS_KIT_URL,
    regularChoices,
    regularParts,
    type RegularsKit,
} from "../../regulars/kit";
import { REGULAR_FILES } from "../../regulars/recipes";
import { loadRegularsSheets } from "../../regulars/sheets";
import { createLobbyLocomotion, type LobbyMotionInput } from "../locomotion";
import {
    createAvatar,
    type LobbyAvatar,
    type LobbyBakedClip,
} from "./avatarAdapter";

jest.mock("./avatarAdapter", () => ({
    createAvatar: jest.fn(),
    LOBBY_EMOTES: [{ name: "WAVING" }, { name: "SITTALKING" }],
}));
// The kit's sheets come over the network; the tests hand over blank ones.
jest.mock("../../regulars/sheets", () => ({
    loadRegularsSheets: jest.fn(),
}));

const URL = "/avatars/square.glb";
type Source = LobbyAvatar & { dispose: jest.Mock; bakeClip: jest.Mock };
let scene: THREE.Scene;
let camera: THREE.PerspectiveCamera;
let crowd: LobbyAvatarCrowd;
let sources: Source[];
let contexts: Array<{
    fillRect: jest.Mock;
    drawImage: jest.Mock;
    fillStyle: string;
}>;
let images: Array<{
    src: string;
    onload: (() => void) | null;
    onerror: (() => void) | null;
    crossOrigin: string;
}>;
const originalImage = globalThis.Image;
const renderer = {
    coordinateSystem: THREE.WebGPUCoordinateSystem,
    backend: {
        isWebGPUBackend: true,
        device: { limits: { maxTextureDimension2D: 4096 } },
    },
};

function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<T>((yes, no) => {
        resolve = yes;
        reject = no;
    });
    return { promise, resolve, reject };
}

function makeClip(name: string, boneCounts = [2, 1]): LobbyBakedClip {
    const frameCount = 31;
    return {
        name,
        duration: 1,
        frameCount,
        fps: 30,
        timeScale: name === "RUN" ? 1.5 : name === "JUMP" ? 0.66 : 1,
        loop: name !== "WAVING",
        parts: boneCounts.map((count) => {
            const matrices = new Float32Array(frameCount * count * 16);
            for (let frame = 0; frame < frameCount; frame++) {
                for (let bone = 0; bone < count; bone++) {
                    new THREE.Matrix4()
                        .makeTranslation(frame / 30, bone, 0)
                        .toArray(matrices, (frame * count + bone) * 16);
                }
            }
            return matrices;
        }),
    };
}

function makeSource(url = URL): Source {
    const body = new THREE.BoxGeometry(1, 2, 1);
    const vertexCount = body.getAttribute("position").count;
    body.setAttribute(
        "skinIndex",
        new THREE.Uint16BufferAttribute(new Uint16Array(vertexCount * 4), 4)
    );
    const weights = new Float32Array(vertexCount * 4);
    for (let i = 0; i < weights.length; i += 4) weights[i] = 1;
    body.setAttribute(
        "skinWeight",
        new THREE.Float32BufferAttribute(weights, 4)
    );
    const root = new THREE.Group();
    root.scale.setScalar(0.5);
    const source: Source = {
        root,
        height: 1.8,
        sourceUrl: url,
        motionClips: Object.fromEntries(
            ["IDLE", "WALK", "RUN", "JUMP"].map((name) => [
                name,
                { duration: 1 },
            ])
        ),
        update: jest.fn(),
        playEmote: jest.fn(),
        dispose: jest.fn(),
        bakeParts: [
            {
                geometry: body,
                material: new THREE.MeshLambertNodeMaterial(),
                boneCount: 2,
                isPfp: false,
            },
            {
                geometry: new THREE.PlaneGeometry(1, 1),
                material: new THREE.MeshBasicNodeMaterial(),
                boneCount: 1,
                isPfp: true,
            },
        ],
        bakeClip: jest.fn(async (name: string) => makeClip(name)),
    };
    sources.push(source);
    return source;
}

/** The WGSL three writes for a batch, built without a GPU. */
function buildWgsl(mesh: THREE.Mesh) {
    const gpu = new THREE.WebGPURenderer({
        canvas: document.createElement("canvas"),
    });
    gpu.hasFeature = () => false;
    const backend = gpu.backend as any;
    // Building WGSL does not need a GPU, but r187 queries the device's
    // portable uniform-buffer limit while choosing instance-matrix storage.
    backend.device = { limits: { maxUniformBufferBindingSize: 65536 } };
    (gpu as any)._bindings = { getSharedBindGroup: (group: unknown) => group };
    backend.utils.getTextureSampleData = () => ({ primarySamples: 1 });
    const builder = backend.createNodeBuilder(mesh, gpu);
    builder.camera = camera;
    builder.scene = scene;
    builder.build();
    return builder as {
        vertexShader: string;
        fragmentShader: string;
        getAttributesArray(): Array<{
            name: string;
            node?: { attribute?: THREE.BufferAttribute };
        }>;
    };
}

function batches() {
    return scene.children.filter(
        (child) => (child as THREE.InstancedMesh).isInstancedMesh
    ) as THREE.InstancedMesh[];
}
function firstModel() {
    return [...(crowd as any).entries.values()][0].model;
}
function atlasTextures(): THREE.DataTexture[] {
    return firstModel().atlases.map((atlas: any) => atlas.texture);
}
function place(avatar: LobbyAvatar, x = 0, z = 0) {
    avatar.root.position.set(x, 0, z);
    scene.add(avatar.root);
}
async function settle() {
    for (let i = 0; i < 8; i++) await Promise.resolve();
}

beforeEach(() => {
    sources = [];
    contexts = [];
    images = [];
    (createAvatar as jest.Mock)
        .mockReset()
        .mockImplementation(async (url: string) => makeSource(url));
    (loadRegularsSheets as jest.Mock).mockReset();
    jest.spyOn(Math, "random").mockReturnValue(0.5);
    jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
        () => {
            const context = {
                fillRect: jest.fn(),
                drawImage: jest.fn(),
                fillStyle: "",
            };
            contexts.push(context);
            return context as any;
        }
    );
    globalThis.Image = class {
        src = "";
        crossOrigin = "";
        onload = null;
        onerror = null;
        constructor() {
            images.push(this);
        }
    } as any;
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    camera.coordinateSystem = THREE.WebGPUCoordinateSystem;
    camera.updateProjectionMatrix();
    camera.position.set(0, 2, 10);
    camera.lookAt(0, 1, 0);
    camera.updateMatrixWorld(true);
    crowd = new LobbyAvatarCrowd(scene, renderer as any);
});
afterEach(async () => {
    crowd.dispose();
    await settle();
    globalThis.Image = originalImage;
    jest.restoreAllMocks();
});

test("256 independently owned visitors share one source and two draw batches; the next page stays bounded", async () => {
    const visitors = await Promise.all(
        Array.from({ length: 256 }, () => crowd.create(URL))
    );
    visitors.forEach((visitor) => place(visitor));
    crowd.flush(camera);
    expect(createAvatar).toHaveBeenCalledTimes(1);
    expect(sources[0].bakeClip).toHaveBeenCalledTimes(1);
    expect(crowd.stats).toMatchObject({
        instances: 256,
        visible: 256,
        batches: 2,
        models: 1,
    });
    expect(batches().map((mesh) => mesh.count)).toEqual([256, 256]);
    expect(new Set(visitors.map((visitor) => visitor.root)).size).toBe(256);
    const extra = await crowd.create(URL);
    place(extra);
    crowd.flush(camera);
    expect(crowd.stats).toMatchObject({
        instances: 257,
        visible: 257,
        batches: 4,
        models: 1,
    });
    expect(batches().map((mesh) => mesh.count)).toEqual([256, 256, 1, 1]);
    expect(createAvatar).toHaveBeenCalledTimes(1);
});

test("portraits occupy separate inset tiles and survive visible-instance compaction", async () => {
    const a = await crowd.create(URL, { profilePhoto: "/alice.png" });
    const b = await crowd.create(URL, { profilePhoto: "/bob.png" });
    place(a);
    place(b, 1);
    images[0].onload!();
    images[1].onload!();
    expect(
        contexts[0].drawImage.mock.calls.map((call) => call.slice(1))
    ).toEqual([
        [1, 1, 126, 126],
        [129, 1, 126, 126],
    ]);
    crowd.flush(camera);
    const attribute = batches()[0].geometry.getAttribute("lobbyPortrait");
    const bobTile = [
        attribute.getX(1),
        attribute.getY(1),
        attribute.getZ(1),
        attribute.getW(1),
    ];
    expect(attribute.getX(0)).toBeGreaterThan(0);
    expect(bobTile[0] - attribute.getX(0)).toBeCloseTo(1 / 2);
    expect(attribute.getZ(0)).toBeLessThan(1 / 2);
    a.root.position.x = 10000;
    crowd.flush(camera);
    expect(batches()[0].count).toBe(1);
    expect([
        attribute.getX(0),
        attribute.getY(0),
        attribute.getZ(0),
        attribute.getW(0),
    ]).toEqual(bobTile);
});

test("animation timing and crossfades are per visitor while clip matrices are shared", async () => {
    const a = await crowd.create(URL);
    const b = await crowd.create(URL);
    place(a);
    place(b, 1);
    a.update(0.1, "WALK");
    b.update(0.02, "IDLE");
    await settle();
    a.update(0.05, "WALK");
    b.update(0.02, "IDLE");
    crowd.flush(camera);
    const geometry = batches()[0].geometry;
    const current = geometry.getAttribute("lobbyFrameB");
    const prior = geometry.getAttribute("lobbyFrameA");
    const blend = geometry.getAttribute("lobbyBlend");
    expect(current.getX(0)).toBeGreaterThanOrEqual(31);
    expect(current.getX(1)).toBeLessThan(31);
    expect(prior.getX(0)).toBeLessThan(31);
    expect(blend.getX(0)).toBeCloseTo(0.05 / 0.18);
    expect(blend.getX(1)).toBe(1);
    expect(
        sources[0].bakeClip.mock.calls.filter((call) => call[0] === "WALK")
    ).toHaveLength(1);
    expect(sources[0].update).not.toHaveBeenCalled();
    a.update(0.1);
    a.update(0.1);
    crowd.flush(camera);
    expect(blend.getX(0)).toBe(1);
});

test("native emote index zero selects waving and concurrent requests bake it only once", async () => {
    const a = await crowd.create(URL);
    const b = await crowd.create(URL);
    await Promise.all([a.playEmote(0), b.playEmote(0)]);
    expect(
        sources[0].bakeClip.mock.calls.filter((call) => call[0] === "WAVING")
    ).toHaveLength(1);
    a.update(0.1);
    b.update(0.03);
    place(a);
    place(b);
    crowd.flush(camera);
    const frames = batches()[0].geometry.getAttribute("lobbyFrameB");
    expect(frames.getX(0)).toBeGreaterThan(frames.getX(1));
});

test("animation frames and new visitors never re-upload the baked bone texture", async () => {
    const a = await crowd.create(URL);
    place(a);
    const textures = atlasTextures();
    const versions = textures.map((texture) => texture.version);
    const bytes = textures.map((texture) => texture.image.data.slice());
    for (let i = 0; i < 60; i++) {
        a.update(1 / 60);
        crowd.flush(camera);
    }
    const b = await crowd.create(URL);
    place(b);
    crowd.flush(camera);
    expect(atlasTextures()).toEqual(textures);
    expect(textures.map((texture) => texture.version)).toEqual(versions);
    expect(textures.map((texture) => texture.image.data)).toEqual(bytes);
    expect(crowd.stats.textureBytes).toBeLessThan(32 * 1024 * 1024);
});

test("world transforms and clamped account scale are applied once, including parent transforms", async () => {
    const avatar = await crowd.create(URL, { scale: 1.5 });
    const parent = new THREE.Group();
    parent.position.set(2, 0, 0);
    parent.rotation.y = Math.PI / 4;
    parent.scale.setScalar(1.2);
    avatar.root.position.set(1, 0, 0);
    parent.add(avatar.root);
    scene.add(parent);
    crowd.flush(camera);
    const matrix = new THREE.Matrix4();
    batches()[0].getMatrixAt(0, matrix);
    matrix.elements.forEach((value, i) =>
        expect(value).toBeCloseTo(avatar.root.matrixWorld.elements[i], 5)
    );
    expect(avatar.root.scale.x).toBeCloseTo(0.75);
    expect(avatar.height).toBeCloseTo(2.7);
    const huge = await crowd.create(URL, { scale: 100 });
    const invalid = await crowd.create(URL, { scale: NaN });
    expect(huge.root.scale.x).toBe(2);
    expect(invalid.root.scale.x).toBe(0.5);
});

test("culling removes distant visitors from draws without dropping their animation state", async () => {
    const a = await crowd.create(URL);
    const b = await crowd.create(URL);
    place(a);
    place(b, 10000);
    crowd.flush(camera);
    expect(crowd.stats).toMatchObject({ instances: 2, visible: 1, batches: 2 });
    b.update(0.1);
    b.root.position.x = 1;
    crowd.flush(camera);
    expect(crowd.stats.visible).toBe(2);
    const frame = batches()[0].geometry.getAttribute("lobbyFrameB");
    expect(frame.getX(1)).toBeGreaterThan(frame.getX(0));
    a.root.position.x = b.root.position.x = 10000;
    crowd.flush(camera);
    expect(crowd.stats).toMatchObject({ instances: 2, visible: 0, batches: 0 });
    expect(batches().map((mesh) => mesh.count)).toEqual([0, 0]);
});

test("leaving keeps a shared model alive until its final visitor leaves and releases it exactly once", async () => {
    const a = await crowd.create(URL, { profilePhoto: "/alice.png" });
    const b = await crowd.create(URL, { profilePhoto: "/bob.png" });
    const textures = atlasTextures();
    const releases = textures.map((texture) => jest.fn());
    textures.forEach((texture, i) =>
        texture.addEventListener("dispose", releases[i])
    );
    a.dispose();
    a.dispose();
    await settle();
    expect(sources[0].dispose).not.toHaveBeenCalled();
    expect(images[0].onload).toBeNull();
    b.dispose();
    b.dispose();
    await settle();
    crowd.flush(camera);
    expect(sources[0].dispose).toHaveBeenCalledTimes(1);
    releases.forEach((release) => expect(release).toHaveBeenCalledTimes(1));
    expect(batches()).toHaveLength(0);
    expect(crowd.stats).toMatchObject({
        instances: 0,
        models: 0,
        textureBytes: 0,
    });
    expect(images[1].onload).toBeNull();
    crowd.dispose();
    await settle();
    expect(sources[0].dispose).toHaveBeenCalledTimes(1);
});

test("a late portrait from a removed visitor cannot overwrite a reused tile", async () => {
    const a = await crowd.create(URL, { profilePhoto: "/alice.png" });
    const keep = await crowd.create(URL);
    const staleLoad = images[0].onload!;
    a.dispose();
    const b = await crowd.create(URL, { profilePhoto: "/bob.png" });
    staleLoad();
    expect(contexts[0].drawImage).not.toHaveBeenCalled();
    images[1].onload!();
    expect(contexts[0].drawImage).toHaveBeenCalledTimes(1);
    expect(contexts[0].drawImage.mock.calls[0].slice(1)).toEqual([
        1, 1, 126, 126,
    ]);
    b.dispose();
    keep.dispose();
});

test("disposing a crowd during preparation rejects arrivals and releases the pending source", async () => {
    const pending = deferred<LobbyAvatar>();
    (createAvatar as jest.Mock).mockImplementationOnce(() => pending.promise);
    const request = crowd.create(URL);
    const result = expect(request).rejects.toMatchObject({
        name: "AbortError",
    });
    crowd.dispose();
    const source = makeSource();
    pending.resolve(source);
    await result;
    await settle();
    expect(source.dispose).toHaveBeenCalledTimes(1);
    expect(batches()).toHaveLength(0);
    expect(createAvatar).toHaveBeenCalledTimes(1);
});

test("one cancelled arrival does not cancel the shared source needed by another visitor", async () => {
    const pending = deferred<LobbyAvatar>();
    (createAvatar as jest.Mock).mockImplementationOnce(() => pending.promise);
    const controller = new AbortController();
    const first = crowd.create(URL, { signal: controller.signal });
    const rejected = expect(first).rejects.toMatchObject({
        name: "AbortError",
    });
    const second = crowd.create(URL);
    controller.abort();
    const source = makeSource();
    pending.resolve(source);
    await rejected;
    const visitor = await second;
    place(visitor);
    crowd.flush(camera);
    expect(crowd.stats.instances).toBe(1);
    expect(source.dispose).not.toHaveBeenCalled();
    expect(createAvatar).toHaveBeenCalledTimes(1);
    visitor.dispose();
    await settle();
    expect(source.dispose).toHaveBeenCalledTimes(1);
});

test("unsupported models and devices use the native avatar path with identity options preserved", async () => {
    const unsupported = makeSource();
    unsupported.bakeParts = undefined;
    (createAvatar as jest.Mock).mockResolvedValueOnce(unsupported);
    const options = { scale: 1.4, profilePhoto: "/alice.png" };
    const avatar = await crowd.create(URL, options);
    expect(unsupported.dispose).toHaveBeenCalledTimes(1);
    expect(createAvatar).toHaveBeenLastCalledWith(URL, options);
    expect(avatar).toBe(sources[1]);
    const oldDevice = new LobbyAvatarCrowd(scene, {
        backend: { isWebGPUBackend: false },
    } as any);
    const live = await oldDevice.create(URL, options);
    expect(createAvatar).toHaveBeenLastCalledWith(URL, options);
    expect(live).toBe(sources[2]);
    expect(batches()).toHaveLength(0);
    oldDevice.dispose();
});

test("clip frame sampling preserves terminal one-shot poses and loops at exact duration", () => {
    const oneShot = { ...makeClip("WAVING"), offset: 40 };
    expect(crowdClipFrames(oneShot, 100)).toEqual([70, 70, 0]);
    expect(crowdClipFrames(oneShot, -1)).toEqual([40, 41, 0]);
    expect(crowdClipFrames(oneShot, 0.25)).toEqual([47, 48, 0.5]);
    const loop = { ...makeClip("RUN"), offset: 80 };
    expect(crowdClipFrames(loop, 1 / 1.5)).toEqual([80, 81, 0]);
    expect(
        crowdClipFrames({ ...oneShot, duration: 0, frameCount: 1 }, 100)
    ).toEqual([40, 40, 0]);
});

test("an oversized animation is rejected before replacing the working bounded atlas", async () => {
    const avatar = await crowd.create(URL);
    place(avatar);
    const textures = atlasTextures();
    const versions = textures.map((texture) => texture.version);
    sources[0].bakeClip.mockImplementationOnce(async () => ({
        ...makeClip("WAVING"),
        frameCount: 1_000_000,
    }));
    await expect(avatar.playEmote(0)).rejects.toThrow("atlas is full");
    avatar.update(0.1, "IDLE");
    crowd.flush(camera);
    expect(atlasTextures()).toEqual(textures);
    expect(textures.map((texture) => texture.version)).toEqual(versions);
    expect(crowd.stats).toMatchObject({ instances: 1, visible: 1, batches: 2 });
    expect(crowd.stats.textureBytes).toBeLessThan(32 * 1024 * 1024);
});

test("a clip finishing after the last visitor leaves cannot resurrect textures or draw batches", async () => {
    const avatar = await crowd.create(URL);
    const pending = deferred<LobbyBakedClip>();
    sources[0].bakeClip.mockImplementationOnce(() => pending.promise);
    const motion = avatar.playEmote(0);
    const rejected = expect(motion).rejects.toMatchObject({
        name: "AbortError",
    });
    avatar.dispose();
    await settle();
    pending.resolve(makeClip("WAVING"));
    await rejected;
    crowd.flush(camera);
    expect(crowd.stats).toMatchObject({
        instances: 0,
        models: 0,
        textureBytes: 0,
    });
    expect(batches()).toHaveLength(0);
    expect(sources[0].dispose).toHaveBeenCalledTimes(1);
});

test("growing an atlas retargets every TSL texture binding and releases the old GPU texture", async () => {
    const avatar = await crowd.create(URL);
    const atlas = firstModel().atlases[0];
    const binding = atlas.node;
    const original = atlas.texture;
    const released = jest.fn();
    original.addEventListener("dispose", released);
    await avatar.playEmote(0);
    expect(atlas.node).toBe(binding);
    expect(binding.value).toBe(atlas.texture);
    expect(atlas.texture).not.toBe(original);
    expect(released).toHaveBeenCalledTimes(1);
    expect(atlas.texture.type).toBe(THREE.HalfFloatType);
    expect(atlas.texture.colorSpace).toBe(THREE.NoColorSpace);
});

test("generated WGSL skins positions before applying the visitor transform and samples portraits", async () => {
    // Node cache keys use generated UUIDs; deterministic phase randomness must not
    // accidentally make every shader node share the same identity in this test.
    (Math.random as jest.Mock).mockRestore();
    const avatar = await crowd.create(URL, { profilePhoto: "/alice.png" });
    place(avatar);
    crowd.flush(camera);
    for (const mesh of batches()) {
        const builder = buildWgsl(mesh);
        expect(builder.vertexShader).toContain("textureLoad(");
        expect(builder.vertexShader).toContain("mat4x4<f32>");
        expect(builder.vertexShader).toContain("lobbyFrameA");
        expect(builder.vertexShader).toContain("lobbyBlend");
        expect(builder.vertexShader).not.toContain("boneMatrices");
        // Bone texels are integer addresses, never transformed as normalized UVs.
        expect(builder.vertexShader).not.toMatch(
            /textureLoad\([^\n]+object\.nodeUniform/
        );
        const positions = builder.vertexShader
            .split("\n")
            .filter((line) => line.trim().startsWith("positionLocal ="));
        expect(positions).toHaveLength(3);
        expect(positions[0]).toContain("positionLocal = position;");
        expect(positions[1]).toContain("vec4<f32>( positionLocal, 1.0 )");
        expect(positions[2]).toMatch(
            /\[ instanceIndex \] \* vec4<f32>\( positionLocal, 1\.0 \)/
        );
        if (
            (mesh.material as THREE.MeshBasicNodeMaterial)
                .isMeshBasicNodeMaterial
        ) {
            expect(builder.fragmentShader).toContain("textureSample(");
            expect(builder.vertexShader).toContain("lobbyPortrait");
        }
    }
});

test("the modern WebGL fallback retains the same crowd batching and coordinate system", async () => {
    crowd.dispose();
    const gl = {
        MAX_TEXTURE_SIZE: 1,
        MAX_VERTEX_TEXTURE_IMAGE_UNITS: 2,
        MAX_VERTEX_ATTRIBS: 3,
        getParameter: (key: number) => (key === 1 ? 4096 : 16),
    };
    crowd = new LobbyAvatarCrowd(scene, {
        coordinateSystem: THREE.WebGLCoordinateSystem,
        backend: { isWebGLBackend: true, gl },
    } as any);
    camera.coordinateSystem = THREE.WebGLCoordinateSystem;
    camera.updateProjectionMatrix();
    const a = await crowd.create(URL);
    const b = await crowd.create(URL);
    place(a);
    place(b, 10000);
    crowd.flush(camera);
    expect(crowd.stats).toMatchObject({ instances: 2, visible: 1, batches: 2 });
    expect(createAvatar).toHaveBeenCalledTimes(1);
});

test("all per-visitor shader fields share one vertex buffer within WebGPU's portable limit", async () => {
    const avatar = await crowd.create(URL);
    place(avatar);
    const geometry = batches()[0].geometry;
    const fields = [
        "lobbyFrameA",
        "lobbyFrameB",
        "lobbyBlend",
        "lobbyPortrait",
        "lobbyReveal",
    ].map(
        (name) =>
            geometry.getAttribute(name) as THREE.InterleavedBufferAttribute
    );
    expect(new Set(fields.map((field) => field.data)).size).toBe(1);
    expect(fields.map((field) => field.offset)).toEqual([0, 3, 6, 7, 11]);
    // The fourteenth number says which look a Regular wears.
    expect(fields[0].data.stride).toBe(14);
    expect(geometry.getAttribute("lobbyLook")).toBeUndefined();
    expect(fields[0].data).toBeInstanceOf(THREE.InstancedInterleavedBuffer);
    expect(
        (fields[0].data as THREE.InstancedInterleavedBuffer).meshPerAttribute
    ).toBe(1);
    const before = fields[0].data.version;
    crowd.flush(camera);
    expect(fields[0].data.version).toBe(before + 1);
    expect(fields[2].getX(0)).toBe(1);
});

test("the GPU batch preserves its source avatar's authored body texture and color", async () => {
    const source = makeSource();
    const material = source.bakeParts[0]
        .material as THREE.MeshLambertNodeMaterial;
    material.map = new THREE.Texture();
    material.color.setHex(0x3279ad);
    material.emissive.setHex(0x142536);
    (createAvatar as jest.Mock).mockResolvedValueOnce(source);
    await crowd.create(URL);
    const rendered = batches()[0].material as THREE.MeshLambertNodeMaterial;
    expect(rendered.map).toBe(material.map);
    expect(rendered.color.equals(material.color)).toBe(true);
    expect(rendered.color).not.toBe(material.color);
    expect(rendered.emissive.equals(material.emissive)).toBe(true);
    expect(rendered.setupPosition).not.toBe(material.setupPosition);
});

test("a full page of visitors sharing one portrait keeps one 128px tile and one image request", async () => {
    const visitors = await Promise.all(
        Array.from({ length: 256 }, () =>
            crowd.create(URL, { profilePhoto: "/same.png" })
        )
    );
    visitors.forEach((visitor) => place(visitor));
    crowd.flush(camera);
    expect(images).toHaveLength(1);
    expect(crowd.stats).toMatchObject({
        instances: 256,
        crowdPages: 1,
        batches: 2,
        portraitBytes: 128 * 128 * 4,
    });
    const pictureLoad = images[0].onload;
    visitors[0].dispose();
    expect(images[0].onload).toBe(pictureLoad);
    visitors.slice(1).forEach((visitor) => visitor.dispose());
    expect(images[0].onload).toBeNull();
});

test("portrait atlas growth preserves loaded 128px tiles and updates the shader texture binding", async () => {
    const a = await crowd.create(URL, { profilePhoto: "/one.png" });
    images[0].onload();
    const page = firstModel().pages[0];
    const original = page.texture;
    const retired = jest.fn();
    original.addEventListener("dispose", retired);
    const b = await crowd.create(URL, { profilePhoto: "/two.png" });
    expect(page.canvas.width).toBe(256);
    expect(page.portraitNode.value).toBe(page.texture);
    expect(page.texture).not.toBe(original);
    expect(retired).toHaveBeenCalledTimes(1);
    expect(
        contexts[0].drawImage.mock.calls.some(
            (call) => call.length === 9 && call[3] === 128 && call[7] === 128
        )
    ).toBe(true);
    place(a);
    place(b, 1);
    crowd.flush(camera);
    const uv = batches()[0].geometry.getAttribute("lobbyPortrait");
    expect(uv.getZ(0) * page.canvas.width).toBeCloseTo(125);
    expect(uv.getX(1) - uv.getX(0)).toBeCloseTo(0.5);
});

test("stationary visitors share transform storage and never dirty it just to animate", async () => {
    const avatar = await crowd.create(URL);
    place(avatar);
    crowd.flush(camera);
    const [body, portrait] = batches();
    expect(body.instanceMatrix).toBe(portrait.instanceMatrix);
    const matricesVersion = body.instanceMatrix.version;
    const data = (
        body.geometry.getAttribute(
            "lobbyFrameA"
        ) as THREE.InterleavedBufferAttribute
    ).data;
    const animationVersion = data.version;
    avatar.update(1 / 60);
    crowd.flush(camera);
    expect(body.instanceMatrix.version).toBe(matricesVersion);
    expect(data.version).toBe(animationVersion + 1);
    expect(crowd.stats).toMatchObject({
        transformUploads: 0,
        animationUploads: 1,
    });
    crowd.flush(camera);
    expect(crowd.stats).toMatchObject({
        transformUploads: 0,
        animationUploads: 0,
    });
    avatar.root.position.x = 1;
    crowd.flush(camera);
    expect(crowd.stats.transformUploads).toBe(1);
});

test("a completed one-shot emote stops uploading frame data without changing its final pose", async () => {
    const avatar = await crowd.create(URL);
    place(avatar);
    await avatar.playEmote(0);
    for (let i = 0; i < 20; i++) avatar.update(0.1);
    crowd.flush(camera);
    const geometry = batches()[0].geometry;
    const frame = geometry.getAttribute("lobbyFrameB");
    const terminal = [frame.getX(0), frame.getY(0), frame.getZ(0)];
    avatar.update(0.1);
    crowd.flush(camera);
    expect(crowd.stats.animationUploads).toBe(0);
    expect([frame.getX(0), frame.getY(0), frame.getZ(0)]).toEqual(terminal);
});

test("4096 identical visitors use sixteen pages and one shared native source", async () => {
    const visitors = await Promise.all(
        Array.from({ length: 4096 }, () =>
            crowd.create(URL, { profilePhoto: "/same.png" })
        )
    );
    visitors.forEach((visitor) => place(visitor));
    crowd.flush(camera);
    expect(createAvatar).toHaveBeenCalledTimes(1);
    expect(crowd.stats).toMatchObject({
        instances: 4096,
        visible: 4096,
        crowdPages: 16,
        batches: 32,
        portraitBytes: 16 * 128 * 128 * 4,
    });
    expect(images).toHaveLength(16);
    visitors.forEach((visitor) => visitor.dispose());
    await settle();
    expect(sources[0].dispose).toHaveBeenCalledTimes(1);
});

test("semantic movement shares controller phases and native-rate-independent samples without adding batches", async () => {
    const avatar = await crowd.create(URL);
    place(avatar);
    const model = firstModel();
    for (const name of ["WALK", "RUN", "JUMP"])
        await (crowd as any).ensureClip(model, name);
    const textures = atlasTextures();
    const versions = textures.map((texture) => texture.version);
    const expected = createLobbyLocomotion(
        sources[0].motionClips!,
        Math.random()
    );
    const motion: LobbyMotionInput = {
        speed: 4.5,
        grounded: true,
        quality: "full",
    };
    let pose: ReturnType<typeof expected.update>;
    for (let frame = 0; frame < 90; frame++) {
        pose = expected.update(1 / 60, motion);
        avatar.update(1 / 60, undefined, motion);
    }
    crowd.flush(camera);
    const geometry = batches()[0].geometry;
    const checkSample = (
        attribute: string,
        sample: { name: string; time: number }
    ) => {
        const clip = model.clips.get(sample.name);
        const frames = geometry.getAttribute(attribute);
        const sampledFrame = frames.getX(0) - clip.offset + frames.getZ(0);
        // Authored seconds must not receive RUN's native 1.5x rate a second time.
        expect(sampledFrame).toBeCloseTo((sample.time % clip.duration) * 30, 4);
    };
    if (pose!.blend > 0 && pose!.primary.name !== pose!.secondary.name) {
        checkSample("lobbyFrameA", pose!.primary);
        checkSample("lobbyFrameB", pose!.secondary);
        expect(geometry.getAttribute("lobbyBlend").getX(0)).toBeCloseTo(
            pose!.blend
        );
    } else {
        checkSample("lobbyFrameB", pose!.primary);
        expect(geometry.getAttribute("lobbyBlend").getX(0)).toBe(1);
    }
    const airborne: LobbyMotionInput = {
        ...motion,
        grounded: false,
        height: 0.8,
        verticalVelocity: 0,
    };
    for (let frame = 0; frame < 15; frame++) {
        pose = expected.update(1 / 60, airborne);
        avatar.update(1 / 60, undefined, airborne);
    }
    crowd.flush(camera);
    expect(pose!.primary.name).toBe("JUMP");
    // The baked JUMP's slower native 0.66x playback must not distort physics time.
    checkSample("lobbyFrameB", pose!.primary);
    expect(crowd.stats).toMatchObject({ instances: 1, visible: 1, batches: 2 });
    expect(atlasTextures()).toEqual(textures);
    expect(textures.map((texture) => texture.version)).toEqual(versions);
    expect(sources[0].update).not.toHaveBeenCalled();
});

test("a lazily baked gait joins the advanced phase through a fade instead of restarting", async () => {
    const avatar = await crowd.create(URL);
    place(avatar);
    const pending = deferred<LobbyBakedClip>();
    sources[0].bakeClip.mockImplementation((name: string) =>
        name === "WALK" ? pending.promise : Promise.resolve(makeClip(name))
    );
    const expected = createLobbyLocomotion(
        sources[0].motionClips!,
        Math.random()
    );
    const motion: LobbyMotionInput = {
        speed: 2,
        grounded: true,
        quality: "crowd",
    };
    for (let frame = 0; frame < 30; frame++) {
        expected.update(1 / 60, motion);
        avatar.update(1 / 60, undefined, motion);
    }
    expect(
        sources[0].bakeClip.mock.calls.filter((call) => call[0] === "WALK")
    ).toHaveLength(1);
    crowd.flush(camera);
    expect(
        batches()[0].geometry.getAttribute("lobbyFrameB").getX(0)
    ).toBeLessThan(31);
    pending.resolve(makeClip("WALK"));
    await settle();
    const pose = expected.update(0.01, motion);
    avatar.update(0.01, undefined, motion);
    crowd.flush(camera);
    const instance = firstModel().pages[0].instances.values().next().value;
    expect(instance.previous.name).toBe("IDLE");
    expect(instance.current.name).toBe(pose.primary.name);
    expect(instance.currentTime * instance.current.timeScale).toBeCloseTo(
        pose.primary.time
    );
    expect(instance.fade / 0.18).toBeCloseTo(0.01 / 0.18);
});

test("late motion and emote bakes cannot replace the newer animation intent", async () => {
    const avatar = await crowd.create(URL);
    const walk = deferred<LobbyBakedClip>();
    sources[0].bakeClip.mockImplementation((name: string) =>
        name === "WALK" ? walk.promise : Promise.resolve(makeClip(name))
    );
    const motion: LobbyMotionInput = {
        speed: 2,
        grounded: true,
        quality: "crowd",
    };
    for (let frame = 0; frame < 30; frame++)
        avatar.update(1 / 60, undefined, motion);
    await avatar.playEmote(0);
    walk.resolve(makeClip("WALK"));
    await settle();
    avatar.update(0.05);
    const instance = firstModel().pages[0].instances.values().next().value;
    expect(instance.current.name).toBe("WAVING");
    expect(instance.requested).toBe("WAVING");

    const sit = deferred<LobbyBakedClip>();
    sources[0].bakeClip.mockImplementationOnce(() => sit.promise);
    const olderEmote = avatar.playEmote(1);
    for (let frame = 0; frame < 30; frame++)
        avatar.update(1 / 60, undefined, motion);
    expect(instance.requested).toBe("@locomotion");
    sit.resolve(makeClip("SITTALKING"));
    await olderEmote;
    expect(instance.current.name).toBe("WALK");
    expect(instance.requested).toBe("@locomotion");
});

test("an emote fades from the dominant semantic pose instead of promoting its minor layer", async () => {
    const avatar = await crowd.create(URL);
    await (crowd as any).ensureClip(firstModel(), "WALK");
    await (crowd as any).ensureClip(firstModel(), "RUN");
    const motion: LobbyMotionInput = {
        speed: 2.4,
        grounded: true,
        quality: "full",
    };
    for (let frame = 0; frame < 60; frame++)
        avatar.update(1 / 60, undefined, motion);
    const instance = firstModel().pages[0].instances.values().next().value;
    expect(instance.previous.name).toBe("WALK");
    expect(instance.current.name).toBe("RUN");
    expect(instance.fade).toBeLessThan(0.09);
    await avatar.playEmote(0);
    expect(instance.previous.name).toBe("WALK");
    expect(instance.current.name).toBe("WAVING");
});

test("a rejected secondary gait degrades to loaded motion without retrying each frame", async () => {
    const avatar = await crowd.create(URL);
    await (crowd as any).ensureClip(firstModel(), "WALK");
    sources[0].bakeClip.mockImplementation(async (name: string) => {
        if (name === "RUN") throw new Error("Atlas full");
        return makeClip(name);
    });
    const motion: LobbyMotionInput = {
        speed: 3,
        grounded: true,
        quality: "full",
    };
    for (let frame = 0; frame < 90; frame++) {
        avatar.update(1 / 60, undefined, motion);
        await settle();
    }
    const instance = firstModel().pages[0].instances.values().next().value;
    expect(instance.current.name).toBe("WALK");
    expect(instance.fade).toBe(0.18);
    expect(
        sources[0].bakeClip.mock.calls.filter((call) => call[0] === "RUN")
    ).toHaveLength(1);
    const time = instance.currentTime;
    avatar.update(0.01, undefined, motion);
    expect(instance.currentTime).not.toBe(time);
});

test("moving turns bake once on demand without freezing gait playback or adding batches", async () => {
    const avatar = await crowd.create(URL);
    place(avatar);
    const model = firstModel();
    for (const name of ["WALK", "RUN"])
        await (crowd as any).ensureClip(model, name);
    sources[0].motionClips.TURN_RUN_L = {
        duration: 1,
        loop: true,
        turn: {
            kind: "arc",
            gait: "RUN",
            direction: 1,
            angle: 0,
            entryPhase: 0,
            phaseSpan: 1,
        },
    };
    const pending = deferred<LobbyBakedClip>();
    sources[0].bakeClip.mockImplementation((name) =>
        name === "TURN_RUN_L"
            ? pending.promise
            : Promise.resolve(makeClip(name))
    );
    const motion: LobbyMotionInput = {
        speed: 4.5,
        grounded: true,
        quality: "full",
        turnRate: 0.9,
        turnIntent: 0.2,
    };
    for (let f = 0; f < 90; f++) avatar.update(1 / 60, undefined, motion);
    crowd.flush(camera);
    const geometry = batches()[0].geometry;
    const before = geometry.getAttribute("lobbyFrameB").getX(0);
    for (let f = 0; f < 6; f++) avatar.update(1 / 60, undefined, motion);
    crowd.flush(camera);
    expect(geometry.getAttribute("lobbyFrameB").getX(0)).not.toBe(before);
    expect(
        sources[0].bakeClip.mock.calls.filter((c) => c[0] === "TURN_RUN_L")
    ).toHaveLength(1);
    pending.resolve(makeClip("TURN_RUN_L"));
    await settle();
    for (let f = 0; f < 60; f++) avatar.update(1 / 60, undefined, motion);
    crowd.flush(camera);
    const turn = model.clips.get("TURN_RUN_L");
    expect(geometry.getAttribute("lobbyFrameB").getX(0)).toBeGreaterThanOrEqual(
        turn.offset
    );
    expect(geometry.getAttribute("lobbyFrameB").getX(0)).toBeLessThan(
        turn.offset + turn.frameCount
    );
    expect(crowd.stats).toMatchObject({ instances: 1, visible: 1, batches: 2 });
    expect(crowd.stats.textureBytes).toBeLessThan(32 * 1024 * 1024);
});

test("idle variants bake once per shared model and preserve the crowd draw budget", async () => {
    const first = await crowd.create(URL);
    const source = sources[0];
    source.motionClips.IDLE_ONCYBER = { duration: 1, loop: true };
    source.motionClips.IDLE_CC0 = { duration: 1, loop: true };
    let seed = 0;
    jest.spyOn(Math, "random").mockImplementation(
        () => ((seed++ % 3) + 0.1) / 3
    );
    const visitors = [
        first,
        ...(await Promise.all(
            Array.from({ length: 62 }, () => crowd.create(URL))
        )),
    ];
    visitors.forEach((v) => {
        place(v);
        v.update(1 / 60, undefined, { speed: 0, grounded: true });
    });
    await settle();
    // Start with the ready idle, then allow the 4–6s confirmed-rest clock
    // and the 0.85s relaxed-idle fade to finish for every phase seed.
    for (let frame = 0; frame < 420; frame++)
        visitors.forEach((v) =>
            v.update(1 / 60, undefined, { speed: 0, grounded: true })
        );
    await settle();
    for (let frame = 0; frame < 12; frame++)
        visitors.forEach((v) =>
            v.update(1 / 60, undefined, { speed: 0, grounded: true })
        );
    crowd.flush(camera);
    for (const name of ["IDLE", "IDLE_ONCYBER", "IDLE_CC0"])
        expect(
            source.bakeClip.mock.calls.filter((call) => call[0] === name)
        ).toHaveLength(1);
    const clips = new Set(
        [...firstModel().pages[0].instances].map(
            (instance: any) => instance.current.name
        )
    );
    expect(clips).toEqual(new Set(["IDLE", "IDLE_ONCYBER"]));
    expect(crowd.stats).toMatchObject({ instances: 63, models: 1, batches: 2 });
    expect(crowd.stats.textureBytes).toBeLessThan(32 * 1024 * 1024);
});

test("an unavailable idle variant falls back to idle instead of walking in place", async () => {
    jest.spyOn(Math, "random").mockReturnValue(0.8);
    const visitor = await crowd.create(URL);
    sources[0].motionClips.IDLE_CC0 = { duration: 1, loop: true };
    sources[0].bakeClip.mockImplementation((name: string) =>
        name === "IDLE_CC0"
            ? Promise.reject(new Error("atlas budget"))
            : Promise.resolve(makeClip(name))
    );
    place(visitor);
    visitor.update(1 / 60, undefined, { speed: 0, grounded: true });
    await settle();
    for (let f = 0; f < 60; f++)
        visitor.update(1 / 60, undefined, { speed: 0, grounded: true });
    const instance: any = [...firstModel().pages[0].instances][0];
    expect(instance.current.name).toBe("IDLE");
    expect(instance.previous.name).toBe("IDLE");
});

test("other people's arrival front rises from below the feet to above the head", () => {
    const [hiddenFront, band] = crowdRevealFront(0, 2, 1.8);
    expect(band).toBeCloseTo(0.396);
    // Every dithered cell sits at or above front - band, i.e. below the feet.
    expect(hiddenFront - band).toBeLessThan(2);
    const [fullFront] = crowdRevealFront(0.9998, 2, 1.8);
    expect(fullFront).toBeGreaterThan(2 + 1.8);
    expect(crowdRevealFront(1, 2, 1.8)).toEqual([1e5, 0]);
    // Unknown heights fall back to a person-sized front.
    expect(crowdRevealFront(0.5, 0, NaN)[1]).toBeCloseTo(1.8 * 0.22);
});

const regular = (name: string) => `/models/regulars/${name}.vrm`;
/** The real kit's table: which parts there are and how tall each stands. */
const kitTable: RegularsKit =
    readGlb("kit.glb").json.meshes[0].primitives[0].extras.regulars;
type Sheets = Awaited<ReturnType<typeof loadRegularsSheets>> & {
    dispose: jest.Mock;
};
let kitSheets: Sheets[];
/** How tall the whole kit stands, every part of it at once. */
const KIT_HEIGHT =
    Math.max(...kitTable.parts.map((part) => part.max[1])) -
    Math.min(...kitTable.parts.map((part) => part.min[1]));
/** How tall a Regular's own file stands, read from the file. */
function standing(name: string) {
    const { json } = readGlb(`${name}.vrm`);
    const { min, max } =
        json.accessors[json.meshes[0].primitives[0].attributes.POSITION];
    return max[1] - min[1];
}

/** A stand-in for the kit's file: one mesh that knows its parts. */
function makeKit(table: RegularsKit) {
    const source = makeSource(REGULARS_KIT_URL);
    const [body] = source.bakeParts;
    body.geometry.setAttribute(
        "_part",
        new THREE.Uint8BufferAttribute(
            new Uint8Array(body.geometry.getAttribute("position").count * 4),
            4
        )
    );
    body.geometry.userData.regulars = table;
    source.bakeParts = [body];
    // The loader sizes the whole kit, its tallest part included, to 1.8.
    source.root.scale.setScalar(1.8 / KIT_HEIGHT);
    return source;
}

/** Answer the kit's address with the kit, and hand over blank sheets. */
function serveKit(table = kitTable) {
    kitSheets = [];
    (loadRegularsSheets as jest.Mock)
        .mockReset()
        .mockImplementation(async () => {
            const sheet = () => new THREE.DataTexture(new Uint8Array(4), 1, 1);
            const sheets = {
                fabric: sheet(),
                prints: sheet(),
                paint: sheet(),
                bytes: 4096,
                dispose: jest.fn(),
            };
            kitSheets.push(sheets);
            return sheets;
        });
    (createAvatar as jest.Mock).mockImplementation(async (url: string) =>
        url === REGULARS_KIT_URL ? makeKit(table) : makeSource(url)
    );
}
const asked = () =>
    (createAvatar as jest.Mock).mock.calls.map(([url]) => url as string);
/** A crowd on a page that asks for every Regular in one draw. */
function inOneDraw() {
    window.history.replaceState({}, "", "/?regulars=one");
    const one = new LobbyAvatarCrowd(scene, renderer as any);
    window.history.replaceState({}, "", "/");
    return one;
}

test("asked for one draw, every Regular draws from the kit together: one source, one batch, a row per look", async () => {
    serveKit();
    const one = inOneDraw();
    const urls = ["summer", "haze", "luna-entrance", "summer", "pip"].map(
        regular
    );
    const visitors = await Promise.all(urls.map((url) => one.create(url)));
    visitors.forEach((visitor, index) => place(visitor, index - 2));
    one.flush(camera);
    expect(asked()).toEqual([REGULARS_KIT_URL]);
    expect(loadRegularsSheets).toHaveBeenCalledTimes(1);
    expect(one.stats).toMatchObject({
        instances: 5,
        visible: 5,
        batches: 1,
        models: 1,
        regulars: 5,
        looks: 4,
    });
    expect(batches().map((mesh) => mesh.count)).toEqual([5]);
    // Which look each wears rides in the buffer the other per-visitor
    // fields share, so the kit costs no vertex buffer of its own.
    const geometry = batches()[0].geometry;
    const look = geometry.getAttribute(
        "lobbyLook"
    ) as THREE.InterleavedBufferAttribute;
    const frames = geometry.getAttribute(
        "lobbyFrameA"
    ) as THREE.InterleavedBufferAttribute;
    expect(look.data).toBe(frames.data);
    expect(look.offset).toBe(13);
    // Both Summers read the same row.
    expect([0, 1, 2, 3, 4].map((index) => look.getX(index))).toEqual([
        0, 1, 2, 0, 3,
    ]);
    const buffers = new Set(
        Object.values(geometry.attributes).map(
            (attribute) =>
                (attribute as THREE.InterleavedBufferAttribute).data ||
                attribute
        )
    );
    expect(buffers.size).toBeLessThanOrEqual(8);
    // Each answers to its own address, as if it had a file to itself.
    expect(visitors.map((visitor) => visitor.sourceUrl)).toEqual(urls);
    // And all of them count as one model, which other avatars do not join.
    expect(new Set(urls.map((url) => one.modelOf(url))).size).toBe(1);
    expect(one.modelOf(URL)).toBe(URL);
    expect(one.modelOf(regular("summer") + "?file")).toBe(
        regular("summer") + "?file"
    );
    visitors.forEach((visitor) => visitor.dispose());
    one.dispose();
});

test("each Regular stands as tall as its own file made it, at the visitor's size", async () => {
    serveKit();
    const summer = await crowd.create(regular("summer"));
    const tide = await crowd.create(regular("tide"), { scale: 1.5 });
    const giant = await crowd.create(regular("luna"), { scale: 99 });
    // A file is sized to 1.8 by its own height, and so is its look here:
    // not by the kit's, which holds the tallest of them.
    expect(summer.root.scale.toArray()).toEqual(
        new Array(3).fill(1.8 / standing("summer"))
    );
    expect(tide.root.scale.y).toBe((1.8 / standing("tide")) * 1.5);
    expect(giant.root.scale.y).toBe((1.8 / standing("luna")) * 4);
    expect(standing("luna")).toBeLessThan(standing("tide") - 0.1);
    expect(1.8 / KIT_HEIGHT).toBeLessThan(summer.root.scale.y - 0.01);
    expect([summer, tide, giant].map((visitor) => visitor.height)).toEqual([
        1.8,
        1.8 * 1.5,
        1.8 * 4,
    ]);
    // All of them stand on the ground.
    expect(summer.root.position.y).toBe(0);
});

test("a Regular's stride is fitted to how tall it stands", async () => {
    serveKit();
    (createAvatar as jest.Mock).mockImplementation(async (url: string) => {
        const source =
            url === REGULARS_KIT_URL ? makeKit(kitTable) : makeSource(url);
        // Ground speeds as they are measured on the kit at its own size.
        source.motionClips = {
            IDLE: { duration: 1 },
            WALK: { duration: 1, speed: 1.4 },
            RUN: { duration: 1, speed: 4.2 },
            JUMP: { duration: 1 },
        };
        return source;
    });
    const luna = await crowd.create(regular("luna"));
    place(luna);
    const model = firstModel();
    for (const name of ["WALK", "RUN"])
        await (crowd as any).ensureClip(model, name);
    // Luna stands shorter than the kit, is scaled up more to reach the
    // same height, and so covers more ground with each stride.
    const factor = KIT_HEIGHT / standing("luna");
    expect(factor).toBeGreaterThan(1.05);
    const fitted = createLobbyLocomotion(
        fitCrowdMotion(sources[0].motionClips!, factor),
        Math.random()
    );
    const unfitted = createLobbyLocomotion(
        sources[0].motionClips!,
        Math.random()
    );
    const motion: LobbyMotionInput = {
        speed: 1.4,
        grounded: true,
        quality: "full",
    };
    let pose: ReturnType<typeof fitted.update>;
    let plain: ReturnType<typeof unfitted.update>;
    for (let frame = 0; frame < 90; frame++) {
        pose = fitted.update(1 / 60, motion);
        plain = unfitted.update(1 / 60, motion);
        luna.update(1 / 60, undefined, motion);
    }
    crowd.flush(camera);
    expect(pose!.primary.name).toBe("WALK");
    // The same walk at the kit's size would be visibly further along.
    expect(Math.abs(plain!.primary.time - pose!.primary.time)).toBeGreaterThan(
        0.05
    );
    const geometry = batches()[0].geometry;
    const clip = model.clips.get("WALK");
    const frames = geometry.getAttribute(
        pose!.blend > 0 && pose!.primary.name !== pose!.secondary.name
            ? "lobbyFrameA"
            : "lobbyFrameB"
    );
    expect(frames.getX(0) - clip.offset + frames.getZ(0)).toBeCloseTo(
        (pose!.primary.time % clip.duration) * 30,
        4
    );
});

test("without the kit each Regular draws from its own file, and the kit is not asked for again", async () => {
    (createAvatar as jest.Mock).mockImplementation(async (url: string) => {
        if (url === REGULARS_KIT_URL) throw new Error("offline");
        return makeSource(url);
    });
    const summer = await crowd.create(regular("summer"));
    const haze = await crowd.create(regular("haze"));
    expect(asked()).toEqual([
        REGULARS_KIT_URL,
        regular("summer"),
        regular("haze"),
    ]);
    expect(summer.sourceUrl).toBe(regular("summer"));
    expect(haze.sourceUrl).toBe(regular("haze"));
    // From here on they are models of their own again.
    expect(crowd.modelOf(regular("summer"))).toBe(regular("summer"));
    [summer, haze].forEach((visitor) => place(visitor));
    crowd.flush(camera);
    expect(crowd.stats).toMatchObject({ instances: 2, models: 2, regulars: 0 });
});

test("a stand-in answered in place of the kit is refused and released", async () => {
    // The loader answers a missing file with a default avatar.
    const summer = await crowd.create(regular("summer"));
    await settle();
    expect(asked()).toEqual([REGULARS_KIT_URL, regular("summer")]);
    expect(sources[0].dispose).toHaveBeenCalledTimes(1);
    expect(sources[1].dispose).not.toHaveBeenCalled();
    expect(summer.sourceUrl).toBe(regular("summer"));
    expect(loadRegularsSheets).not.toHaveBeenCalled();
});

test("a look the kit does not hold draws from its file without turning the kit off", async () => {
    serveKit({ ...kitTable, figures: {} });
    const summer = await crowd.create(regular("summer"));
    const pip = await crowd.create(regular("pip"));
    const haze = await crowd.create(regular("haze"));
    expect(asked()).toEqual([REGULARS_KIT_URL, regular("pip")]);
    [summer, pip, haze].forEach((visitor) => place(visitor));
    crowd.flush(camera);
    expect(crowd.stats).toMatchObject({
        instances: 3,
        models: 2,
        regulars: 2,
        looks: 2,
    });
    expect(pip.sourceUrl).toBe(regular("pip"));
});

test("the last Regular to leave releases the kit, its sheets and its looks", async () => {
    serveKit();
    const summer = await crowd.create(regular("summer"));
    const haze = await crowd.create(regular("haze"));
    summer.dispose();
    await settle();
    crowd.flush(camera);
    expect(sources[0].dispose).not.toHaveBeenCalled();
    expect(crowd.stats).toMatchObject({ instances: 1, looks: 1 });
    haze.dispose();
    haze.dispose();
    await settle();
    crowd.flush(camera);
    expect(sources[0].dispose).toHaveBeenCalledTimes(1);
    expect(kitSheets).toHaveLength(1);
    expect(kitSheets[0].dispose).toHaveBeenCalledTimes(1);
    expect(batches()).toHaveLength(0);
    expect(crowd.stats).toMatchObject({
        instances: 0,
        models: 0,
        regulars: 0,
        looks: 0,
        textureBytes: 0,
    });
    // The next Regular asks for the kit afresh.
    await crowd.create(regular("orbit"));
    expect(asked()).toEqual([REGULARS_KIT_URL, REGULARS_KIT_URL]);
});

test("one cancelled Regular neither cancels the others nor turns the kit off", async () => {
    serveKit();
    const kit = deferred<Source>();
    (createAvatar as jest.Mock).mockImplementation(() => kit.promise);
    const stop = new AbortController();
    const leaving = crowd.create(regular("summer"), { signal: stop.signal });
    const staying = crowd.create(regular("haze"));
    stop.abort();
    kit.resolve(makeKit(kitTable));
    await expect(leaving).rejects.toMatchObject({ name: "AbortError" });
    const haze = await staying;
    expect(haze.sourceUrl).toBe(regular("haze"));
    expect(asked()).toEqual([REGULARS_KIT_URL]);
    expect(crowd.modelOf(regular("summer"))).toBe(
        crowd.modelOf(regular("haze"))
    );
});

test("a kit load called off from outside is not held against the kit", async () => {
    serveKit();
    (createAvatar as jest.Mock).mockImplementationOnce(async () => {
        throw new DOMException("The request was let go", "AbortError");
    });
    // The visitor who was waiting draws from the file of its own...
    const summer = await crowd.create(regular("summer"));
    expect(asked()).toEqual([REGULARS_KIT_URL, regular("summer")]);
    expect(summer.sourceUrl).toBe(regular("summer"));
    // ...and the next Regular asks for the kit again, and gets it.
    const haze = await crowd.create(regular("haze"));
    expect(asked()).toEqual([
        REGULARS_KIT_URL,
        regular("summer"),
        REGULARS_KIT_URL,
    ]);
    expect(haze.sourceUrl).toBe(regular("haze"));
    [summer, haze].forEach((visitor) => place(visitor));
    crowd.flush(camera);
    expect(crowd.stats).toMatchObject({ instances: 2, regulars: 1, looks: 1 });
});

test("a page that asks for the files draws each Regular from its own", async () => {
    serveKit();
    window.history.replaceState({}, "", "/?regulars=files");
    const fromFiles = new LobbyAvatarCrowd(scene, renderer as any);
    window.history.replaceState({}, "", "/");
    const summer = await fromFiles.create(regular("summer"));
    expect(asked()).toEqual([regular("summer")]);
    expect(fromFiles.modelOf(regular("summer"))).toBe(regular("summer"));
    summer.dispose();
    fromFiles.dispose();
});

test("a gait's ground speed follows the body's size, within the gait's own limits", () => {
    const clips = {
        IDLE: { duration: 2 },
        WALK: { duration: 1, speed: 1.4 },
        RUN: { duration: 1, speed: 5.8 },
    } as never as Parameters<typeof fitCrowdMotion>[0];
    // The kit's own height: the table itself, untouched.
    expect(fitCrowdMotion(clips, 1)).toBe(clips);
    const fitted = fitCrowdMotion(clips, 1.1);
    expect(fitted.WALK.speed).toBeCloseTo(1.54, 9);
    // A run cannot be fitted past what a run is.
    expect(fitted.RUN.speed).toBe(6);
    expect(fitted.IDLE).toBe(clips.IDLE);
    expect(fitted.WALK).toBe(fitted.WALK);
    expect(clips.WALK.speed).toBe(1.4);
    // A clip that finishes loading later is seen through the same table.
    (clips as never as Record<string, unknown>).SPRINT = {
        duration: 1,
        speed: 8,
    };
    expect(fitted.SPRINT.speed).toBeCloseTo(8.8, 9);
    expect(fitted.NOTHING).toBeUndefined();
});

test("in one draw the kit's shader reads each visitor's look, folds what is not worn and stays within eight vertex buffers", async () => {
    // Node cache keys use generated UUIDs, as in the WGSL test above.
    (Math.random as jest.Mock).mockRestore();
    serveKit();
    const one = inOneDraw();
    const visitors = await Promise.all(
        ["summer", "luna-entrance", "pip"].map((name) =>
            one.create(regular(name))
        )
    );
    visitors.forEach((visitor, index) => place(visitor, index));
    one.flush(camera);
    const [mesh] = batches();
    const builder = buildWgsl(mesh);
    const vertex = builder.vertexShader.split("\n").map((line) => line.trim());
    const line = (pattern: RegExp) =>
        vertex.findIndex((text) => pattern.test(text));
    // What the vertex's slot wears is read from its visitor's row.
    const worn = line(
        /textureLoad\( \w+, vec2<i32>\( vec2<u32>\( \( 16u \+ _part\.x \), u32\( lobbyLook \) \) \)/
    );
    expect(worn).toBeGreaterThan(-1);
    // A part that is not worn keeps a matrix of zeros: all of it lands on
    // one point and draws nothing, and no bone is read for it.
    const folded = line(/^(\w+) = mat4x4<f32>\( 0\.0(, 0\.0){15} \);$/);
    const matrix = vertex[folded].split(" ")[0];
    const branch = line(/^if \( .*_part\.y.* \) \{$/);
    const bones = line(/skinIndex\.x/);
    expect(folded).toBeGreaterThan(-1);
    expect(folded).toBeLessThan(branch);
    expect(worn).toBeLessThan(branch);
    expect(branch).toBeLessThan(bones);
    const positions = vertex.filter((text) =>
        text.startsWith("positionLocal =")
    );
    expect(positions).toHaveLength(3);
    expect(positions[0]).toBe("positionLocal = position;");
    expect(positions[1]).toBe(
        `positionLocal = ( ${matrix} * vec4<f32>( positionLocal, 1.0 ) ).xyz;`
    );
    expect(positions[2]).toMatch(
        /\[ instanceIndex \] \* vec4<f32>\( positionLocal, 1\.0 \)/
    );
    // Both assignments stand outside the branch, where three's own first
    // "positionLocal = position" cannot undo them.
    expect(branch).toBeLessThan(line(/^positionLocal = position;$/));
    // Unlit, so no normals are bound; what is bound fits the eight
    // vertex buffers every WebGPU device has.
    expect(builder.vertexShader).not.toMatch(/@location\( \d+ \) normal\b/);
    const buffers = new Set(
        builder.getAttributesArray().map((used) => {
            const attribute =
                used.node?.attribute || mesh.geometry.getAttribute(used.name);
            return (
                (attribute as THREE.InterleavedBufferAttribute).data ||
                attribute
            );
        })
    );
    expect(buffers.size).toBe(6);
    // The colour is the look's dye under the kit's shared fabric: both
    // are read in the fragment stage, per visitor.
    expect(builder.fragmentShader).toMatch(/textureLoad\( \w+, vec2<i32>/);
    expect(builder.vertexShader).toMatch(
        /vec3<f32>\( f32\( _part\.z \), f32\( _part\.w \), lobbyLook \)/
    );
    visitors.forEach((visitor) => visitor.dispose());
    one.dispose();
});

/**
 * The kit's stand-in with a mesh that knows its parts: one triangle for
 * each part of the real kit, tagged as the kit tags its vertices.
 */
function makeTaggedKit(table: RegularsKit) {
    const source = makeKit(table);
    const corners = table.parts.length * 3;
    const position = new Float32Array(corners * 3);
    const tags = new Uint8Array(corners * 4);
    const weights = new Float32Array(corners * 4);
    table.parts.forEach((part, index) => {
        for (let corner = 0; corner < 3; corner++) {
            const vertex = index * 3 + corner;
            position.set([index, corner, corner * corner], vertex * 3);
            tags.set([part.slot, part.variant, 0, 0], vertex * 4);
            weights[vertex * 4] = 1;
        }
    });
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute("position", new THREE.BufferAttribute(position, 3));
    mesh.setAttribute(
        "normal",
        new THREE.BufferAttribute(new Float32Array(corners * 3), 3)
    );
    mesh.setAttribute(
        "uv",
        new THREE.BufferAttribute(new Float32Array(corners * 2), 2)
    );
    mesh.setAttribute(
        "skinIndex",
        new THREE.Uint16BufferAttribute(new Uint16Array(corners * 4), 4)
    );
    mesh.setAttribute("skinWeight", new THREE.BufferAttribute(weights, 4));
    mesh.setAttribute("_part", new THREE.BufferAttribute(tags, 4));
    mesh.setIndex(
        new THREE.BufferAttribute(
            Uint16Array.from({ length: corners }, (_, corner) => corner),
            1
        )
    );
    mesh.userData.regulars = table;
    source.bakeParts[0].geometry = mesh;
    return source;
}

/**
 * A crowd on a page that does not say how to draw the Regulars, which is
 * one draw for each look, over a kit whose mesh knows its parts.
 */
function byLook(table = kitTable) {
    serveKit(table);
    (createAvatar as jest.Mock).mockImplementation(async (url: string) =>
        url === REGULARS_KIT_URL ? makeTaggedKit(table) : makeSource(url)
    );
    return new LobbyAvatarCrowd(scene, renderer as any);
}
/** How many parts of the kit the Regular of this name wears. */
const partsOf = (name: string) =>
    regularParts(regularChoices(REGULAR_FILES[name], kitTable), kitTable)
        .length;

test("the kit draws each set of parts on screen from a mesh of its own: one draw for each look", async () => {
    const looks = byLook();
    const urls = ["summer", "haze", "luna-entrance", "summer", "pip"].map(
        regular
    );
    const visitors = await Promise.all(urls.map((url) => looks.create(url)));
    visitors.forEach((visitor, index) => place(visitor, index - 2));
    looks.flush(camera);
    // Still one kit, one set of sheets, one baked animation and one model.
    expect(asked()).toEqual([REGULARS_KIT_URL]);
    expect(loadRegularsSheets).toHaveBeenCalledTimes(1);
    expect(sources[0].bakeClip).toHaveBeenCalledTimes(1);
    expect(looks.stats).toMatchObject({
        instances: 5,
        visible: 5,
        batches: 4,
        models: 1,
        regulars: 5,
        looks: 4,
    });
    expect(new Set(urls.map((url) => looks.modelOf(url))).size).toBe(1);
    // Both Summers are in one draw; everyone else has a draw to themself.
    expect(batches().map((mesh) => mesh.count)).toEqual([2, 1, 1, 1]);
    // Each mesh holds what its look wears and nothing else: a triangle a
    // part here, against the kit's sixty-five.
    expect(kitTable.parts).toHaveLength(65);
    expect(batches().map((mesh) => mesh.geometry.index.count / 3)).toEqual(
        ["summer", "haze", "luna-entrance", "pip"].map(partsOf)
    );
    expect(partsOf("pip")).toBe(1);
    for (const mesh of batches()) {
        const { geometry } = mesh;
        expect(geometry.getAttribute("position").count).toBe(
            geometry.index.count
        );
        // The kit's own buffers are copied, never shared: a look that
        // leaves frees its mesh without touching anyone else's.
        expect(geometry.getAttribute("position")).not.toBe(
            sources[0].bakeParts[0].geometry.getAttribute("position")
        );
        expect(geometry.getAttribute("normal")).toBeUndefined();
        const buffers = new Set(
            Object.values(geometry.attributes).map(
                (attribute) =>
                    (attribute as THREE.InterleavedBufferAttribute).data ||
                    attribute
            )
        );
        expect(buffers.size).toBeLessThanOrEqual(8);
    }
    // The colours still ride in each visitor's row: the Summers share one.
    const rows = batches().map((mesh) =>
        mesh.geometry.getAttribute("lobbyLook").getX(0)
    );
    expect(new Set(rows).size).toBe(4);
    expect(batches()[0].geometry.getAttribute("lobbyLook").getX(1)).toBe(
        rows[0]
    );
    // Each stands as tall as its own file made it, as in one draw.
    expect(visitors[0].root.scale.y).toBe(1.8 / standing("summer"));
    expect(visitors.map((visitor) => visitor.sourceUrl)).toEqual(urls);
    // The kit's own mesh is whole for the next look.
    expect(sources[0].bakeParts[0].geometry.index.count).toBe(65 * 3);

    // The last wearer of a look takes its mesh along, and nobody else's.
    const freed = batches()[1].geometry;
    const onFreed = jest.fn();
    freed.addEventListener("dispose", onFreed);
    visitors[1].dispose();
    looks.flush(camera);
    expect(onFreed).toHaveBeenCalledTimes(1);
    expect(batches().map((mesh) => mesh.count)).toEqual([2, 1, 1]);
    expect(looks.stats).toMatchObject({ batches: 3, looks: 3, regulars: 4 });
    visitors[0].dispose();
    looks.flush(camera);
    expect(batches().map((mesh) => mesh.count)).toEqual([1, 1, 1]);
    // A look that comes back gets a mesh again.
    place(await looks.create(regular("haze")));
    looks.flush(camera);
    expect(looks.stats).toMatchObject({ batches: 4, looks: 4, models: 1 });
    expect(asked()).toEqual([REGULARS_KIT_URL]);
    looks.dispose();
    expect(batches()).toHaveLength(0);
});

test("a page of one look fills before the next page of that look opens", async () => {
    const looks = byLook();
    const visitors = await Promise.all([
        ...Array.from({ length: 257 }, () => looks.create(regular("summer"))),
        looks.create(regular("haze")),
    ]);
    visitors.forEach((visitor) => place(visitor));
    looks.flush(camera);
    expect(batches().map((mesh) => mesh.count)).toEqual([256, 1, 1]);
    expect(looks.stats).toMatchObject({
        instances: 258,
        batches: 3,
        models: 1,
        looks: 2,
    });
    // The two pages of Summers hold the same parts; Haze holds others.
    const [first, second, other] = batches().map(
        (mesh) => mesh.geometry.index.count / 3
    );
    expect(second).toBe(first);
    expect(first).toBe(partsOf("summer"));
    expect(other).toBe(partsOf("haze"));
    looks.dispose();
});

test("a look whose parts the kit's mesh lacks draws from its file, and the kit stays on", async () => {
    const looks = byLook();
    // The table lists Pip, but this mesh has no vertex of it.
    (createAvatar as jest.Mock).mockImplementation(async (url: string) => {
        if (url !== REGULARS_KIT_URL) return makeSource(url);
        const kit = makeTaggedKit(kitTable);
        const tags = kit.bakeParts[0].geometry.getAttribute("_part");
        for (let vertex = 0; vertex < tags.count; vertex++)
            if (tags.getX(vertex) === 6) tags.setY(vertex, 9);
        return kit;
    });
    const summer = await looks.create(regular("summer"));
    const pip = await looks.create(regular("pip"));
    const haze = await looks.create(regular("haze"));
    expect(asked()).toEqual([REGULARS_KIT_URL, regular("pip")]);
    [summer, pip, haze].forEach((visitor) => place(visitor));
    looks.flush(camera);
    expect(looks.stats).toMatchObject({
        instances: 3,
        models: 2,
        regulars: 2,
        looks: 2,
    });
    expect(pip.sourceUrl).toBe(regular("pip"));
    looks.dispose();
});

test("a mesh of one look has nothing to fold: its shader reads the look only for colour", async () => {
    // Node cache keys use generated UUIDs, as in the WGSL test above.
    (Math.random as jest.Mock).mockRestore();
    const looks = byLook();
    const visitors = await Promise.all(
        ["summer", "pip"].map((name) => looks.create(regular(name)))
    );
    visitors.forEach((visitor, index) => place(visitor, index));
    looks.flush(camera);
    const [mesh] = batches();
    const builder = buildWgsl(mesh);
    const vertex = builder.vertexShader.split("\n").map((line) => line.trim());
    // No row is read in the vertex stage, and no matrix of zeros is kept
    // for a part that is not worn: every vertex here is worn.
    expect(builder.vertexShader).not.toMatch(/16u \+ _part\.x/);
    expect(
        vertex.some((text) => /mat4x4<f32>\( 0\.0(, 0\.0){15} \)/.test(text))
    ).toBe(false);
    expect(vertex.some((text) => /^if \( .*_part\.y.* \) \{$/.test(text))).toBe(
        false
    );
    // The bones are read for every vertex, and the instance placed after.
    expect(builder.vertexShader).toMatch(/skinIndex\.x/);
    const positions = vertex.filter((text) =>
        text.startsWith("positionLocal =")
    );
    expect(positions).toHaveLength(3);
    expect(positions[2]).toMatch(
        /\[ instanceIndex \] \* vec4<f32>\( positionLocal, 1\.0 \)/
    );
    // The colour is still the visitor's own row of dyes.
    expect(builder.fragmentShader).toMatch(/textureLoad\( \w+, vec2<i32>/);
    expect(builder.vertexShader).toMatch(
        /vec3<f32>\( f32\( _part\.z \), f32\( _part\.w \), lobbyLook \)/
    );
    expect(builder.vertexShader).not.toMatch(/@location\( \d+ \) normal\b/);
    const buffers = new Set(
        builder.getAttributesArray().map((used) => {
            const attribute =
                used.node?.attribute || mesh.geometry.getAttribute(used.name);
            return (
                (attribute as THREE.InterleavedBufferAttribute).data ||
                attribute
            );
        })
    );
    expect(buffers.size).toBe(6);
    looks.dispose();
});

test("an avatar with no head screen loads no portrait, however it is drawn", async () => {
    const looks = byLook();
    const haze = await looks.create(regular("haze"), {
        profilePhoto: "/bob.png",
    });
    const one = inOneDraw();
    const summer = await one.create(regular("summer"), {
        profilePhoto: "/alice.png",
    });
    place(summer);
    place(haze, 1);
    one.flush(camera);
    looks.flush(camera);
    expect(images).toHaveLength(0);
    // One blank tile a page, never a sheet that grows with the crowd.
    expect(one.stats.portraitBytes).toBe(128 * 128 * 4);
    expect(looks.stats.portraitBytes).toBe(128 * 128 * 4);
    summer.dispose();
    haze.dispose();
    one.dispose();
    // An avatar that has a screen still shows its visitor's picture.
    const screen = await crowd.create(URL, { profilePhoto: "/carol.png" });
    expect(images.map((image) => image.src)).toEqual(["/carol.png"]);
    screen.dispose();
    looks.dispose();
});
