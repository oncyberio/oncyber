/** @jest-environment jsdom */
import { Group, Mesh, MeshBasicMaterial, PerspectiveCamera } from "three";
import { WebGPURenderer } from "three/webgpu";
import { createPartyRenderer } from "./PartyRenderer";
import { takeParty } from "./partyTravel";
import { createAvatar } from "@features/lobby/webgpu/avatarAdapter";
import { characters } from "./AvatarLooks";

jest.mock("@features/lobby/webgpu/avatarAdapter", () => ({
    createAvatar: jest.fn(),
}));
const mockRender = jest.fn();
jest.mock("three/webgpu", () => ({
    ...jest.requireActual("three"),
    WebGPURenderer: jest.fn(() => ({
        init: async () => undefined,
        render: mockRender,
        setSize: jest.fn(),
        dispose: jest.fn(),
    })),
}));

const globals = globalThis as any;
const { ResizeObserver, WebGL2RenderingContext } = globals;
const load = createAvatar as jest.Mock;
let stage: HTMLElement;
let canvas: HTMLCanvasElement;
let frames: Map<number, FrameRequestCallback>;
let clock: number;
let made: ReturnType<typeof createPartyRenderer>;

const box = (left: number, top: number, width: number, height: number) =>
    ({ left, top, width, height } as DOMRect);
/** A person's element: its picture is `height` tall, feet at `feet`. */
function person(id: string, x: number, feet: number, height: number) {
    const node = document.createElement("div");
    node.dataset.partyId = id;
    stage.insertBefore(node, canvas);
    const place = { x, feet, height };
    node.getBoundingClientRect = () =>
        box(
            place.x - (place.height * 0.58) / 2,
            place.feet - place.height * 0.9555,
            place.height * 0.58,
            place.height
        );
    return { node, place };
}
function avatar() {
    const root = new Group();
    // The loader scales a Regular of 2.02 to the height it gives everyone.
    root.scale.setScalar(1.8 / 2.02);
    root.add(new Mesh(undefined, new MeshBasicMaterial({ color: 0xffffff })));
    return { root, dispose: jest.fn(), update: jest.fn() };
}
const settle = async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve();
};
/** Runs the page's frames for this long, a display of 60 a second. */
function run(milliseconds: number) {
    for (const end = clock + milliseconds; clock < end; ) {
        clock += 1000 / 60;
        const due = [...frames.values()];
        frames.clear();
        due.forEach((callback) => callback(clock));
    }
}
/** Where a point of the scene lands on the page. */
function seen(point: { x: number; y: number; z: number }) {
    const camera = mockRender.mock.lastCall[1] as PerspectiveCamera;
    camera.updateMatrixWorld();
    const { left, top, width, height } = canvas.getBoundingClientRect();
    const at = new Group().position.copy(point as any).project(camera);
    return {
        x: left + ((at.x + 1) / 2) * width,
        y: top + ((1 - at.y) / 2) * height,
    };
}

beforeEach(() => {
    jest.clearAllMocks();
    load.mockReset();
    globals.ResizeObserver = class {
        observe() {}
        disconnect() {}
    };
    globals.WebGL2RenderingContext = class {};
    frames = new Map();
    clock = 1000;
    let next = 0;
    jest.spyOn(performance, "now").mockImplementation(() => clock);
    jest.spyOn(window, "requestAnimationFrame").mockImplementation((run) => {
        frames.set(++next, run);
        return next;
    });
    jest.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
        frames.delete(id);
    });
    stage = document.createElement("div");
    canvas = document.createElement("canvas");
    stage.append(canvas);
    Object.defineProperties(canvas, {
        clientWidth: { get: () => (canvas.hidden ? 0 : 720) },
        clientHeight: { get: () => (canvas.hidden ? 0 : 700) },
    });
    canvas.getBoundingClientRect = () => box(720, 60, 720, 700);
    made = createPartyRenderer(canvas);
});
afterEach(() => {
    made.dispose();
    jest.restoreAllMocks();
    globals.WebGL2RenderingContext = WebGL2RenderingContext;
    globals.ResizeObserver = ResizeObserver;
});

test("keeps the remaining actor when a member leaves during loading and disposes late arrivals", async () => {
    const first = person("alex", 1150, 610, 440).node;
    const second = person("sam", 1010, 570, 370).node;
    const actor = avatar(),
        late = avatar();
    let arrive: () => void;
    load.mockResolvedValueOnce(actor).mockImplementationOnce(
        () =>
            new Promise((resolve) => {
                arrive = () => resolve(late);
            })
    );
    const alex = { id: "alex", model: characters[1] };
    const sam = { id: "sam", model: characters[2] };
    made.update([alex, sam], false);
    await settle();
    expect(first.dataset.partyLive).toBe("true");
    expect(second.dataset.partyLive).toBeUndefined();
    second.remove();
    made.update([alex], false);
    expect(load).toHaveBeenCalledTimes(2);
    expect(load.mock.calls[1][1].signal.aborted).toBe(true);
    arrive();
    await settle();
    expect(late.dispose).toHaveBeenCalledTimes(1);
    expect(actor.dispose).not.toHaveBeenCalled();
    expect(first.dataset.partyLive).toBe("true");
    made.dispose();
    expect(actor.dispose).toHaveBeenCalledTimes(1);
    expect(first.dataset.partyLive).toBeUndefined();
});

test("reveals the canvas before measuring the first loaded figure", async () => {
    const { node } = person("alex", 1150, 610, 440);
    await settle();
    expect(canvas.hidden).toBe(true);
    expect(canvas.clientWidth).toBe(0);
    load.mockResolvedValueOnce(avatar());
    made.update([{ id: "alex", model: characters[1] }], false);
    await settle();
    expect(canvas.hidden).toBe(false);
    expect(node.dataset.partyLive).toBe("true");
    expect(mockRender).toHaveBeenCalled();
});

test("draws everyone over their own element, nearer ones in front", async () => {
    const near = person("alex", 1150, 610, 440);
    const far = person("sam", 1010, 570, 370);
    const actors = [avatar(), avatar()];
    load.mockResolvedValueOnce(actors[0]).mockResolvedValueOnce(actors[1]);
    made.update(
        [
            { id: "alex", model: characters[1] },
            { id: "sam", model: characters[2] },
        ],
        false
    );
    await settle();
    [near, far].forEach(({ place }, i) => {
        const { root } = actors[i];
        const feet = seen(root.position);
        expect(feet.x).toBeCloseTo(place.x, 3);
        expect(feet.y).toBeCloseTo(place.feet, 3);
        // As tall as the still, whose picture has some air over the head.
        const head = seen({
            x: root.position.x,
            y: root.position.y + 1.8,
            z: root.position.z,
        });
        expect(head.y).toBeCloseTo(place.feet - place.height * 0.8855, 0);
    });
    expect(actors[0].root.position.z).toBeGreaterThan(
        actors[1].root.position.z
    );
});

test("borrows real companions for the same clap and gives the canvas back on cancellation", async () => {
    const seat = person("sam", 900, 600, 400);
    const say = jest.fn(() => true);
    const peer = { ...avatar(), height: 1.8, sampleTravelPose: say };
    load.mockResolvedValueOnce(peer);
    made.update([{ id: "sam", model: characters[1] }], false);
    await settle();
    const first = peer.root.position.clone();
    const overlay = document.createElement("div");
    canvas.dataset.partyFigures = "";
    const party = takeParty(stage, overlay, box(1000, 220, 230, 400), 1.8);
    expect(party?.count).toBe(1);
    expect(canvas.parentNode).toBe(overlay);
    const camera = new PerspectiveCamera();
    camera.position.set(0, 1, 3);
    party.draw(camera, Math.PI, 1420, 0, 1, 0, 16, 1440, 900);
    expect(say).toHaveBeenCalledWith(
        expect.objectContaining({ name: "TRAVEL_ATTACK" })
    );
    expect(peer.root.position.y).toEqual(0);
    expect(peer.root.position.x).toBeLessThan(-1);
    expect(mockRender.mock.lastCall[1]).toBe(camera);
    party.restore();
    party.restore();
    expect(canvas.parentNode).toBe(stage);
    expect(peer.root.position).toEqual(first);
    expect(seat.node.dataset.partyLive).toBe("true");
});

test("a shared scene outlives Home and releases each borrowed rig once", async () => {
    person("sam", 900, 600, 400);
    const peer = { ...avatar(), height: 1.8 };
    load.mockResolvedValueOnce(peer);
    made.update([{ id: "sam", model: characters[1] }], false);
    await settle();
    const overlay = document.createElement("div");
    canvas.dataset.partyFigures = "";
    const party = takeParty(stage, overlay, box(1000, 220, 230, 400), 1.8);
    made.dispose();
    expect(peer.dispose).not.toHaveBeenCalled();
    expect(canvas.hidden).toBe(false);
    const camera = new PerspectiveCamera();
    camera.position.set(0, 1, 3);
    party.draw(camera, Math.PI, 3400, 600, 1, 0.2, 16, 1440, 900);
    expect(mockRender.mock.lastCall[1]).toBe(camera);
    party.restore();
    party.restore();
    expect(peer.dispose).toHaveBeenCalledTimes(1);
});

test("follows an element that moves in every frame, then slows down", async () => {
    const { place } = person("alex", 1150, 610, 440);
    const actor = avatar();
    load.mockResolvedValueOnce(actor);
    made.update([{ id: "alex", model: characters[1] }], false);
    await settle();
    run(400);
    mockRender.mockClear();
    run(1000);
    const calm = mockRender.mock.calls.length;
    expect(calm).toBeGreaterThan(17);
    expect(calm).toBeLessThan(26);
    // The stylesheet moves the element. The figure is never behind it.
    mockRender.mockClear();
    for (let i = 0; i < 60; i++) {
        place.x -= 3;
        run(1000 / 60);
    }
    expect(mockRender.mock.calls.length).toBeGreaterThan(55);
    expect(seen(actor.root.position).x).toBeCloseTo(place.x, 3);
});

test("loads one model at a time, and no more than the device carries", async () => {
    const people = characters.slice(0, 5).map((model, i) => {
        person("friend-" + i, 1200 - 80 * i, 600, 400);
        return { id: "friend-" + i, model };
    });
    const arrivals: (() => void)[] = [];
    load.mockImplementation(
        () => new Promise((resolve) => arrivals.push(() => resolve(avatar())))
    );
    made.update(people, false, 2);
    await settle();
    expect(load).toHaveBeenCalledTimes(1);
    arrivals[0]();
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
    arrivals[1]();
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
    expect(stage.querySelectorAll("[data-party-live]")).toHaveLength(2);
    // The nearest are the ones that move.
    expect(load.mock.calls.map(([url]) => url)).toEqual([
        characters[0].url,
        characters[1].url,
    ]);
    // Covered by a dialog, nothing more is loaded.
    made.update(people, true, 4);
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
    made.update(people, false, 4);
    await settle();
    expect(load).toHaveBeenCalledTimes(3);
});

test("a model without a still of its own moves first, and a failed one keeps its still", async () => {
    const [near, far] = ["alex", "sam"].map(
        (id, i) => person(id, 1200 - 100 * i, 600, 400).node
    );
    const square = { id: "square", url: "https://example.invalid/square" };
    load.mockRejectedValueOnce(new Error("404")).mockResolvedValue(avatar());
    const people = [
        { id: "alex", model: characters[0] },
        { id: "sam", model: square },
    ];
    made.update(people, false, 1);
    await settle();
    expect(load.mock.calls[0][0]).toBe(square.url);
    expect(far.dataset.partyLive).toBeUndefined();
    made.update(people, false, 2);
    await settle();
    expect(near.dataset.partyLive).toBe("true");
    // It isn't asked for again and again.
    expect(load).toHaveBeenCalledTimes(2);
});

test("the lights go down on someone whose connection dropped, and up again", async () => {
    person("alex", 1150, 610, 440);
    const actor = avatar();
    load.mockResolvedValueOnce(actor);
    const alex = { id: "alex", model: characters[1] };
    made.update([alex], false);
    await settle();
    const { color } = (actor.root.children[0] as Mesh)
        .material as MeshBasicMaterial;
    expect(color.r).toBe(1);
    made.update([{ ...alex, away: true }], false);
    expect(color.r).toBeCloseTo(0.3);
    made.update([{ ...alex, away: false }], false);
    expect(color.r).toBe(1);
    expect(load).toHaveBeenCalledTimes(1);
});

test("without WebGL there is no renderer, and the stills stay", () => {
    delete globals.WebGL2RenderingContext;
    jest.mocked(WebGPURenderer).mockClear();
    expect(createPartyRenderer(canvas)).toBeUndefined();
    expect(WebGPURenderer).not.toHaveBeenCalled();
});
