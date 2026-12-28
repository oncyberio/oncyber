// %NAME%: a hangout, not a game. Visitors arrive on a rooftop at sunset as
// their Oncyber avatars, walk around a sculpture, and watch the golden
// hour run down. The sun follows the wall clock, so everyone sees the same
// sky without sending anything. There are no rounds and no results
// ("format": "world"). The lifecycle: docs/games/contract.md.
import * as THREE from "three";
import { MToonNodeMaterial } from "@pixiv/three-vrm/nodes";
import { createModelLoader } from "@oncyber/kit-models";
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
    playerView,
    createFollowCamera,
    phoneView,
    createJumpInput,
    createWalker,
    dragLook,
    exposeLocomotionProbe,
    turnLook,
    updateCamera,
} from "@oncyber/kit-locomotion";
import { describeArrival } from "@oncyber/game-runtime/arrival";
import { kept } from "@oncyber/game-runtime/live";
import { lookStick } from "@oncyber/game-runtime/pad";
import manifest from "../game.json";
import { createLeaving } from "./leaving.js";
import { createRenderer } from "./renderer.js";
import { SPAWN, keepOnRoof } from "./rules.js";
import { createSound } from "./sound.js";
import { createUi } from "./ui.js";
import { createWorld } from "./world.js";

export const bridge = kept("bridge", () => ({
    link: null,
    pose: null,
    config: {},
}));

/** How tall an avatar stands here, in metres. */
const HEIGHT = 1.75;
/** A golden hour, then a short dusk, then the sun comes round again. */
const GOLDEN = 240;
const DUSK = 60;
const CYCLE = GOLDEN + DUSK;
const round2 = (v) => Math.round(v * 100) / 100;

/**
 * Where in the cycle everyone is, from the wall clock, so a party sees the
 * same sun without sending anything.
 */
const cycleAt = (ms) => (ms / 1000) % CYCLE;

export default function createGame(context) {
    const { graphics, services, signal } = context;
    const config = bridge.config;
    const link = bridge.link;

    const renderer = createRenderer(graphics);
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xe89a6a, 60, 170);
    const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 400);
    const size = { w: 0, h: 0 };

    let world = null,
        kit = null,
        sound = null,
        models = null,
        sculpture = null,
        booted = false,
        trip = null,
        follow = createFollowCamera({
            yaw: SPAWN.facing,
            scale: HEIGHT / 1.8,
            phone: phoneView(),
        });
    const player = new THREE.Group();
    const walker = createWalker(
        { x: SPAWN.x, z: SPAWN.z, rotation: SPAWN.facing },
        { scale: HEIGHT / 1.8, constrain: keepOnRoof }
    );
    const jump = createJumpInput();
    const sendPose = createPoseSender((pose) => bridge.pose?.(pose));
    const state = {
        screen: "boot",
        came: "direct",
        walked: 0,
        inputPaused: false,
        clock: 0,
        epoch: Date.now(),
        firstPerson: false,
        night: false,
    };
    const leaving = createLeaving({
        renderer,
        scene,
        camera,
        player,
        body: () => (kit.self.kind === "vrm" ? kit.self.root : null),
        yaw: () => walker.state.rotation,
        height: HEIGHT,
    });

    const ui = createUi({
        signal,
        name: manifest.name,
        actions: {
            enter: () => goArrival(null),
            lobby: () =>
                services.call("travel", "lobby", null, signal).catch(() => {}),
            avatar: () => bridge.changeAvatar?.(),
            camera: switchCamera,
        },
    });

    function setScreen(next) {
        state.screen = next;
        ui.screen(next);
    }

    /** The one option a party of any size has: being here together. */
    const options = () => {
        const count = trip ? Math.max(1, Math.min(8, trip.size)) : 1;
        return manifest.party.formats.filter((f) => f.sizes.includes(count));
    };

    function golden() {
        const t = cycleAt(state.epoch + state.clock * 1000);
        const night = t >= GOLDEN;
        return {
            night,
            left: night ? CYCLE - t : GOLDEN - t,
            share: night ? 0 : 1 - t / GOLDEN,
            set: night ? 1 : t / GOLDEN,
        };
    }

    function goArrival(view) {
        const at = { x: SPAWN.x, z: SPAWN.z };
        const arrived = arrival(view, {
            at,
            facing: SPAWN.facing,
            avatarHeight: HEIGHT,
            phone: phoneView(),
        });
        follow = arrived.camera;
        walker.scale = arrived.scale;
        walker.place({ ...at, y: 0, rotation: arrived.avatarRotation });
        jump.clear();
        kit.arrival.stage(view);
        kit.self.motion = {};
        setScreen("arrival");
        placeCamera();
    }

    function resize() {
        const w = Math.max(1, Math.round(graphics.width));
        const h = Math.max(1, Math.round(graphics.height));
        if (
            w === size.w &&
            h === size.h &&
            renderer.getPixelRatio() === graphics.pixelRatio
        )
            return false;
        size.w = w;
        size.h = h;
        renderer.setPixelRatio(graphics.pixelRatio);
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        return true;
    }
    function switchCamera() {
        if (
            !booted ||
            leaving.active ||
            state.screen !== "arrival" ||
            kit.arrival.crouch > 0
        )
            return;
        state.firstPerson = !state.firstPerson;
        placeCamera();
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
        player.rotation.y = pose.rotation + Math.PI;
    }

    const render = () => renderer.render(scene, camera);

    /** Back to the lobby: stand still in third person, then fade. */
    function stageDeparture() {
        if (leaving.active) return leaving.start();
        setScreen("arrival");
        state.firstPerson = false;
        walker.place({ y: 0 });
        jump.clear();
        if (kit.arrival.phase !== "standing") kit.arrival.stage(null);
        kit.self.motion = {};
        follow = createFollowCamera({
            yaw: follow.yaw,
            scale: walker.scale,
            phone: phoneView(),
        });
        resize();
        placePlayer(walker.state);
        placeCamera();
        // One step of the body so it stands at rest, then it holds still.
        kit.update(0.3, camera);
        return leaving.start();
    }

    function update(seconds) {
        state.clock += seconds;
        resize();
        if (leaving.active) return leaving.update(seconds);
        const { input, pressed, deltas } = context;
        const still = kit.arrival.crouch > 0 || state.inputPaused;
        const walking = state.screen === "arrival" && !still;
        if (state.screen === "title" && pressed.interact) goArrival(null);

        let strafe = 0,
            forward = 0,
            running = false;
        if (walking) {
            const keys = (input.turnLeft ?? 0) - (input.turnRight ?? 0);
            turnLook(
                follow,
                keys * CAMERA.keyTurnRate * seconds +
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
            running = input.run > 0;
        }
        const moving = Math.abs(strafe) + Math.abs(forward) > 0.05;
        updateCamera(follow, seconds, moving);
        const from = { x: walker.state.x, z: walker.state.z };
        const pose = walker.advance(seconds, {
            strafe,
            forward,
            yaw: follow.yaw,
            running,
            jump: walking && jump.read(seconds),
        });
        if (state.screen === "arrival")
            state.walked += Math.hypot(
                walker.state.x - from.x,
                walker.state.z - from.z
            );
        placePlayer(pose);
        kit.self.motion = avatarMotion(pose, walker.speed());

        const sun = golden();
        if (sun.night !== state.night) {
            state.night = sun.night;
            sound?.chime(!sun.night);
        }
        world.update(sun.set);
        ui.golden(sun.left, sun.share, sun.night);

        placeCamera();
        kit.update(seconds, camera);

        sendPose(kit.pose(pose, pose.rotation));
        render();
    }

    exposeLocomotionProbe(
        () =>
            state.screen === "arrival" && !leaving.active && booted
                ? walker
                : null,
        () => {
            if (!booted || leaving.active || state.screen === "arrival") return;
            goArrival(null);
        }
    );

    async function prepare() {
        // The backend must be ready before model decoders ask about texture formats.
        await renderer.init();
        const progress = (value, label) =>
            context.loading.progress(value, label);
        progress(0.1, "Climbing the stairs…");
        world = createWorld();
        scene.add(world.group);
        models = createModelLoader(renderer);
        const bytes = await services.asset("models/sculpture.glb", signal);
        ({ scene: sculpture } = await models.parse(bytes));
        scene.add(sculpture);
        progress(0.4, "Watching the sun…");
        kit = createAvatarKit({
            services,
            // The batched name tags use a WebGL-only shader.
            nameTagMode: "sprite",
            // Preview each choice while the picker still holds the clock.
            onWear() {
                if (!booted || leaving.active) return;
                render();
            },
            load: (bytes) =>
                loadVRM(bytes, {
                    ktx2: models.ktx2,
                    mtoonMaterialType: MToonNodeMaterial,
                }),
            height: HEIGHT,
            heading: Math.PI,
            speech: bridge.speech,
            selfId: () => bridge.self?.(),
            signal,
        });
        player.add(kit.self.root);
        scene.add(player, kit.group);
        sound = createSound(context.audio);
        setScreen("boot");
        resize();
        placePlayer(walker.state);
        placeCamera();
        await renderer.compileAsync(scene, camera);
        progress(0.7, "Finding your avatar…");
        await Promise.race([
            kit.loadSelf(),
            new Promise((r) => setTimeout(() => r(false), 15000)),
        ]);
        progress(1, "Ready");
        booted = true;
        world.update(golden().set);
        render();
    }

    function enter(continuity) {
        trip = continuity.trip ?? null;
        state.came = continuity.arrival?.from === "lobby" ? "lobby" : "direct";
        updateMenu();
        if (state.came === "lobby") goArrival(continuity.arrival.view);
        else {
            goArrival(null);
            setScreen("title");
        }
        resize();
        render();
    }

    function party(next) {
        trip = next;
    }

    // The party stage of the check asks what is offered: being here.
    link?.report(() => ({
        options: options().map((f) => ({
            id: f.id,
            solo: f.id === manifest.party.solo,
        })),
        phase: "menu",
        match: null,
    }));

    bridge.peers = (players) => kit?.setPeers(players);
    bridge.wear = (ref) => kit?.wear(ref);
    bridge.camera = switchCamera;
    function updateMenu() {
        // A host that accepted our action already has the lobby and avatar
        // picker in its dock. Keep fallbacks only for the earlier pages.
        ui.camera(!config.cameraMenu);
        ui.avatar(!config.cameraMenu && !!bridge.changeAvatar);
        ui.lobby(!config.cameraMenu && config.embedded);
    }
    bridge.menuReady = updateMenu;
    bridge.entered = () => kit?.arrival.enter();
    bridge.stageDeparture = stageDeparture;
    bridge.resumeDeparture = leaving.resume;
    bridge.redraw = () => {
        if (!booted || leaving.active) return;
        resize();
        placeCamera();
        kit.placeSpeech(camera);
        render();
    };
    bridge.versus = () => false;
    bridge.soloMatch = () => false;
    bridge.away = () => {};

    function suspend() {
        const { x, z, rotation } = walker.state;
        return {
            screen: state.screen,
            at: { x, z, rotation },
            firstPerson: state.firstPerson,
            yaw: follow.yaw,
        };
    }
    function restore(saved, how) {
        const at = saved?.at;
        if (!how?.handed || !at) return;
        if (state.screen === "title" && saved.screen !== "title")
            goArrival(null);
        if (state.screen !== "arrival") return;
        // They stood up long ago, in the version before this one.
        kit.arrival.stage(null);
        state.firstPerson = saved.firstPerson === true;
        walker.place({ x: at.x, z: at.z, rotation: at.rotation });
        follow = createFollowCamera({
            yaw: Number.isFinite(saved.yaw) ? saved.yaw : follow.yaw,
            scale: walker.scale,
            phone: phoneView(),
        });
        placePlayer(walker.state);
        placeCamera();
    }
    function inputPaused(paused) {
        state.inputPaused = paused;
        if (paused) {
            jump.clear();
            if (walker.state.floor) walker.place({});
        }
    }

    function inspect() {
        const facts = kit ? kit.inspect() : {};
        const feet = walker.state;
        const sun = golden();
        return {
            booted,
            backend: renderer.backend.isWebGPUBackend ? "webgpu" : "webgl2",
            screen: state.screen,
            walkingCamera: state.firstPerson ? "first-person" : "follow",
            jumps: walker.shown.jumpCount,
            poseCode: poseCode(kit?.self.motion ?? {}),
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
            partySize: trip ? trip.size : 1,
            options: options()
                .map((f) => f.id)
                .join(","),
            golden: !sun.night,
            goldenLeft: Math.ceil(sun.left),
            // The model loaded and is in the scene, not only the world.
            sculpture: sculpture?.parent === scene,
            leaving: leaving.active,
            ...facts,
            avatarSelfInFrame: player.visible && facts.avatarSelfInFrame,
        };
    }

    function dispose() {
        ui.dispose();
        sound?.dispose();
        kit?.dispose();
        world?.dispose();
        models?.dispose();
        leaving.dispose();
        renderer.dispose();
        for (const key of [
            "peers",
            "camera",
            "menuReady",
            "wear",
            "entered",
            "stageDeparture",
            "resumeDeparture",
            "redraw",
            "versus",
            "soloMatch",
            "away",
        ])
            delete bridge[key];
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
