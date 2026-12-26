// Empty Space as a lifecycle game (docs/games/contract.md): the host
// (host.js) prepares it, enters it with how the visitor arrived and who
// came along, and owns the clock. Visitors arrive as their Oncyber avatars,
// walk, run and jump on a grid floor, and see everyone else who is here.
// That is all there is: build your game on it.
import * as THREE from "three";
import { MToonNodeMaterial } from "@pixiv/three-vrm/nodes";
import { createKTX2Loader } from "@oncyber/kit-models";
import {
    createAvatarKit,
    createPoseSender,
    loadVRM,
    poseCode,
} from "@oncyber/avatar-kit";
import {
    CAMERA,
    GAMEPAD,
    applyCameraPose,
    arrival,
    avatarMotion,
    createFollowCamera,
    createJumpInput,
    createWalker,
    dragLook,
    exposeLocomotionProbe,
    phoneView,
    playerView,
    turnLook,
    updateCamera,
} from "@oncyber/kit-locomotion";
import { describeArrival } from "@oncyber/game-runtime/arrival";
import { kept } from "@oncyber/game-runtime/live";
import { lookStick } from "@oncyber/game-runtime/pad";
import manifest from "../game.json";
import { createLeaving } from "./leaving.js";
import { createRenderer } from "./renderer.js";
import { SPAWN, arrivalSpot, keepOnFloor } from "./rules.js";
import { createSound } from "./sound.js";
import { createUi } from "./ui.js";
import { createWorld } from "./world.js";

/**
 * What the host and the game hand each other outside the lifecycle: the
 * host sets `link` (the party's room), `pose` (send the visitor's pose to
 * everyone) and `config` before the game is made; the game sets the rest.
 * Kept for the page, so a live draft of this file (`oncyber live`) talks to
 * the same host.
 */
export const bridge = kept("bridge", () => ({
    link: null,
    pose: null,
    config: {},
}));

/** How tall an avatar stands here, in metres. */
const HEIGHT = 1.75;

const round2 = (value) => Math.round(value * 100) / 100;

export default function createGame(context) {
    const { graphics, services, signal } = context;
    const link = bridge.link;

    const renderer = createRenderer(graphics);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);
    const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 200);
    const size = { w: 0, h: 0 };

    let world = null,
        kit = null,
        sound = null,
        textures = null,
        booted = false,
        trip = null;
    const player = new THREE.Group();
    const walker = createWalker(
        { x: SPAWN.x, z: SPAWN.z, rotation: SPAWN.facing },
        { scale: HEIGHT / 1.8, constrain: keepOnFloor }
    );
    const jump = createJumpInput();
    let follow = lobbyCamera(SPAWN.facing);
    const sendPose = createPoseSender((pose) => bridge.pose?.(pose));
    const state = {
        // "boot" until the visitor stands in the space, then "arrival":
        // the name the page and the check know a walkable game by.
        screen: "boot",
        came: "direct",
        walked: 0,
        firstPerson: false,
        inputPaused: false,
    };
    const ui = createUi();
    const leaving = createLeaving({
        renderer,
        scene,
        camera,
        player,
        body: () => (kit.self.kind === "vrm" ? kit.self.root : null),
        yaw: () => walker.state.rotation,
        height: HEIGHT,
    });

    function setScreen(next) {
        state.screen = next;
        ui.screen(next);
    }

    /** What game.json offers a party of this size, in its order. */
    function options() {
        const count = trip ? Math.max(1, Math.min(8, trip.size)) : 1;
        return manifest.party.formats.filter((f) => f.sizes.includes(count));
    }

    // -------------------------------------------------- the view and the body

    /** The lobby's third-person camera, behind a visitor facing `yaw`. */
    function lobbyCamera(yaw) {
        return createFollowCamera({
            yaw,
            scale: walker.scale,
            phone: phoneView(),
        });
    }

    function resize() {
        const w = Math.max(1, Math.round(graphics.width));
        const h = Math.max(1, Math.round(graphics.height));
        if (
            w === size.w &&
            h === size.h &&
            renderer.getPixelRatio() === graphics.pixelRatio
        )
            return;
        size.w = w;
        size.h = h;
        renderer.setPixelRatio(graphics.pixelRatio);
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
    }

    function placeCamera() {
        // The pose being drawn, as the avatar is: aimed at `walker.state`
        // (whole steps) the avatar shakes against the view at 120 Hz.
        player.visible = !state.firstPerson;
        applyCameraPose(
            camera,
            playerView(follow, walker.shown, {
                width: size.w || 1280,
                firstPerson: state.firstPerson,
            })
        );
    }

    function placePlayer(pose) {
        player.position.set(pose.x, pose.y, pose.z);
        // The walker's heading has 0 facing -z; the bodies face +z.
        player.rotation.y = pose.rotation + Math.PI;
    }

    function switchCamera() {
        if (!booted || leaving.active || kit.arrival.crouch > 0) return;
        state.firstPerson = !state.firstPerson;
        placeCamera();
    }

    const render = () => renderer.render(scene, camera);

    // ------------------------------------------------- arriving and leaving

    /** Stand the visitor in the space: from the lobby's view, or a link. */
    function arrive(view) {
        const spot = arrivalSpot();
        const arrived = arrival(view, {
            at: spot,
            facing: SPAWN.facing,
            avatarHeight: HEIGHT,
            phone: phoneView(),
        });
        follow = arrived.camera;
        walker.scale = arrived.scale;
        walker.place({ ...spot, y: 0, rotation: arrived.avatarRotation });
        jump.clear();
        // Crouched as the lobby left them (when it sent its view), hands
        // empty. They stand up on `entered`.
        kit.arrival.stage(view);
        kit.self.motion = {};
        setScreen("arrival");
        placePlayer(walker.state);
        world.update(0, player.position);
        placeCamera();
    }

    /** Back to the lobby: stand still in third person, then fade. */
    function stageDeparture() {
        if (leaving.active) return leaving.start();
        setScreen("arrival");
        state.firstPerson = false;
        walker.place({ y: 0 });
        jump.clear();
        if (kit.arrival.phase !== "standing") kit.arrival.stage(null);
        kit.self.motion = {};
        follow = lobbyCamera(follow.yaw);
        resize();
        placePlayer(walker.state);
        placeCamera();
        // One step of the body so it stands at rest, then it holds still.
        kit.update(0.3, camera);
        return leaving.start();
    }

    // ------------------------------------------------------------ the frame

    /** Walk, run, jump and look, as in the lobby (docs/games/locomotion.md). */
    function walk(seconds) {
        const { input, pressed, deltas } = context;
        // Stay put until standing, and while the visitor types in the chat.
        const free =
            state.screen === "arrival" &&
            kit.arrival.crouch === 0 &&
            !state.inputPaused;
        let strafe = 0,
            forward = 0;
        if (free) {
            turnLook(
                follow,
                (input.turnLeft - input.turnRight) *
                    CAMERA.keyTurnRate *
                    seconds +
                    (bridge.touchTurn?.(seconds) ?? 0)
            );
            if (deltas.lookX || deltas.lookY)
                dragLook(follow, deltas.lookX * 100, deltas.lookY * 100);
            // The right stick: up looks up, unless the visitor inverts it.
            const look = lookStick({ x: input.lookX, y: input.lookY });
            if (look.x || look.y)
                turnLook(
                    follow,
                    -look.x * GAMEPAD.lookYawRate * seconds,
                    look.y * GAMEPAD.lookPitchRate * seconds
                );
            if (pressed.camera) switchCamera();
            if (pressed.jump) jump.queue();
            strafe = input.right - input.left;
            forward = input.down - input.up;
        }
        updateCamera(
            follow,
            seconds,
            Math.abs(strafe) + Math.abs(forward) > 0.05
        );
        const from = { x: walker.state.x, z: walker.state.z };
        const pose = walker.advance(seconds, {
            strafe,
            forward,
            yaw: follow.yaw,
            running: free && input.run > 0,
            jump: free && jump.read(seconds),
        });
        state.walked += Math.hypot(
            walker.state.x - from.x,
            walker.state.z - from.z
        );
        placePlayer(pose);
        kit.self.motion = avatarMotion(pose, walker.speed());
        return pose;
    }

    function update(seconds) {
        resize();
        if (leaving.active) return leaving.update(seconds);
        const pose = walk(seconds);
        world.update(seconds, player.position);
        placeCamera();
        kit.update(seconds, camera);
        // Everyone else here sees the visitor where they are.
        sendPose(kit.pose(pose, pose.rotation));
        render();
    }

    // `oncyber check` walks here and compares the pace with the lobby's.
    exposeLocomotionProbe(() =>
        booted && state.screen === "arrival" && !leaving.active ? walker : null
    );

    // ------------------------------------------------------------ lifecycle

    async function prepare() {
        // The page shows the progress, in the game's words.
        const progress = (value, label) =>
            context.loading.progress(value, label);
        progress(0.1, "Drawing the grid…");
        await renderer.init();
        if (signal.aborted) return;
        world = createWorld();
        sound = createSound(context.audio);
        // Oncyber avatars may carry compressed textures.
        textures = createKTX2Loader(renderer);
        kit = createAvatarKit({
            services,
            nameTagMode: "sprite",
            load: (bytes) =>
                loadVRM(bytes, {
                    ktx2: textures,
                    mtoonMaterialType: MToonNodeMaterial,
                }),
            // Show an avatar as soon as it is chosen in the page's picker.
            onWear: () => booted && !leaving.active && render(),
            height: HEIGHT,
            // Forward is -z here; the kit's avatars face +z.
            heading: Math.PI,
            speech: bridge.speech,
            selfId: () => bridge.self?.(),
            signal,
        });
        player.add(kit.self.root);
        scene.add(world.group, player, kit.group);
        setScreen("boot");
        resize();
        placePlayer(walker.state);
        placeCamera();
        await renderer.compileAsync(scene, camera);
        if (signal.aborted) return;
        progress(0.6, "Finding your avatar…");
        // The visitor's own avatar, or Oncyber's guest avatar without one.
        await Promise.race([
            kit.loadSelf(),
            new Promise((resolve) => setTimeout(resolve, 15000)),
        ]);
        if (signal.aborted) return;
        progress(1, "Ready");
        booted = true;
        render();
    }

    function enter(continuity) {
        trip = continuity.trip ?? null;
        state.came = continuity.arrival?.from === "lobby" ? "lobby" : "direct";
        arrive(state.came === "lobby" ? continuity.arrival.view : null);
        resize();
        render();
    }

    /** Someone from the visitor's party arrived or left. */
    function party(next) {
        trip = next;
    }

    /** What a pause keeps, and what a live draft is handed: their place. */
    function suspend() {
        const { x, z, rotation } = walker.state;
        return {
            at: { x, z, rotation },
            yaw: follow.yaw,
            firstPerson: state.firstPerson,
        };
    }

    function restore(saved, how) {
        // After a pause the same game goes on; a draft is made afresh.
        if (!how?.handed || !saved?.at || state.screen !== "arrival") return;
        // They stood up long ago, in the version before this one.
        kit.arrival.stage(null);
        walker.place(saved.at);
        state.firstPerson = saved.firstPerson === true;
        follow = lobbyCamera(
            Number.isFinite(saved.yaw) ? saved.yaw : follow.yaw
        );
        placePlayer(walker.state);
        placeCamera();
    }

    function inputPaused(paused) {
        state.inputPaused = paused;
        if (!paused) return;
        jump.clear();
        if (walker.state.floor) walker.place({});
    }

    /** What is true right now: the check, the bot and you read this. */
    function inspect() {
        const facts = kit ? kit.inspect() : {};
        const feet = walker.state;
        return {
            booted,
            backend: renderer.backend.isWebGPUBackend ? "webgpu" : "webgl2",
            screen: state.screen,
            position: [round2(feet.x), round2(feet.z)],
            arrival:
                state.screen === "arrival" && kit
                    ? describeArrival({
                          camera: camera.position,
                          fov: camera.fov,
                          avatar: { x: feet.x, y: 0, z: feet.z },
                          avatarForward: {
                              x: -Math.sin(feet.rotation),
                              z: -Math.cos(feet.rotation),
                          },
                          avatarHeight: HEIGHT,
                          crouched: kit.arrival.crouch > 0,
                          handsEmpty: kit.arrival.handsEmpty,
                      })
                    : null,
            came: state.came,
            standing: kit ? kit.arrival.crouch === 0 : false,
            walked: state.walked > 0.5,
            walkingCamera: state.firstPerson ? "first-person" : "follow",
            jumps: walker.shown.jumpCount,
            poseCode: poseCode(kit?.self.motion ?? {}),
            partySize: trip ? trip.size : 1,
            options: options()
                .map((format) => format.id)
                .join(","),
            leaving: leaving.active,
            ...facts,
            avatarSelfInFrame: player.visible && facts.avatarSelfInFrame,
        };
    }

    // --------------------------------------------------- what the host calls

    const calls = {
        // Everyone else at this link, as the page announces them.
        peers: (players) => kit?.setPeers(players),
        // The visitor chose another avatar in the page's picker.
        wear: (ref) => kit?.wear(ref),
        // "Switch camera" in the page's menu.
        camera: switchCamera,
        // The page has shown the game: the visitor stands up.
        entered: () => kit?.arrival.enter(),
        stageDeparture,
        resumeDeparture: leaving.resume,
        redraw() {
            if (!booted || leaving.active) return;
            resize();
            placeCamera();
            kit.placeSpeech(camera);
            render();
        },
        // Nobody plays against anybody here, so a hidden tab may pause.
        versus: () => false,
        soloMatch: () => false,
        away() {},
    };
    Object.assign(bridge, calls);
    // The party stage of the check asks what a party is offered.
    link?.report(() => ({
        options: options().map(({ id }) => ({
            id,
            solo: id === manifest.party.solo,
        })),
        phase: "menu",
        match: null,
    }));

    function dispose() {
        for (const name of Object.keys(calls)) delete bridge[name];
        ui.dispose();
        sound?.dispose();
        kit?.dispose();
        world?.dispose();
        textures?.dispose();
        leaving.dispose();
        renderer.dispose();
    }

    return {
        prepare,
        enter,
        update,
        suspend,
        restore,
        dispose,
        inspect,
        party,
        inputPaused,
    };
}
