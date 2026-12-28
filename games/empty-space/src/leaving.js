// Leaving for the lobby (docs/games/departure.md): the world fades to black
// around the visitor's avatar, which stays drawn on its own, and the page
// is told what is on screen at the end, so the lobby opens on the same
// person in the same place. Another world needs no changes here.
import * as THREE from "three";

const FADE_SECONDS = 0.4;
/** What is still drawn when the rest is black: the avatar and the lights. */
const AVATAR_LAYER = 1;

/**
 * `player` holds the visitor's body. `body()` is that body once it is an
 * avatar (its height is measured), `yaw()` the way the visitor faces, and
 * `height` what an avatar measures here, in metres.
 */
export function createLeaving({
    renderer,
    scene,
    camera,
    player,
    body,
    yaw,
    height,
}) {
    let active = false,
        seconds = 0,
        finish = null;

    const veil = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.MeshBasicMaterial({
            color: 0x000000,
            transparent: true,
            depthTest: false,
            depthWrite: false,
            fog: false,
        })
    );
    veil.frustumCulled = false;
    const veilScene = new THREE.Scene();
    veilScene.add(veil);
    const veilCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    /** Feet to the top of what is drawn of the visitor, in metres. */
    function visibleHeight() {
        const avatar = body();
        if (!avatar) return height;
        const top = new THREE.Box3().setFromObject(avatar).max.y;
        const tall = top - player.position.y;
        return tall >= 0.5 && tall <= 4 ? tall : height;
    }

    /** What is on screen, as the page wants it. */
    function shot() {
        const target = new THREE.Vector3();
        camera.getWorldDirection(target).multiplyScalar(5).add(camera.position);
        const point = ({ x, y, z }) => ({ x, y, z });
        return {
            camera: {
                position: point(camera.position),
                target: point(target),
                fov: camera.fov,
            },
            avatar: {
                feet: { x: player.position.x, y: 0, z: player.position.z },
                yaw: yaw(),
                height: visibleHeight(),
            },
        };
    }

    function render() {
        const t = Math.min(1, seconds / FADE_SECONDS);
        const dark = t * t * (3 - 2 * t);
        const { background } = scene;
        if (dark < 1) {
            renderer.render(scene, camera);
            renderer.autoClear = false;
            veil.material.opacity = dark;
            renderer.render(veilScene, veilCamera);
            renderer.clearDepth();
        } else renderer.setClearColor(0x000000, 1);
        scene.background = null;
        camera.layers.set(AVATAR_LAYER);
        renderer.render(scene, camera);
        camera.layers.set(0);
        scene.background = background;
        renderer.autoClear = true;
        if (dark >= 1 && finish) {
            finish(shot());
            finish = null;
        }
    }

    return {
        get active() {
            return active;
        },
        /** Start fading. Resolves with what is on screen when it is done. */
        start() {
            if (active) return Promise.resolve(shot());
            active = true;
            player.traverse((part) => part.layers.enable(AVATAR_LAYER));
            // A light only reaches what is on a layer it shares.
            scene.traverse(
                (part) => part.isLight && part.layers.enable(AVATAR_LAYER)
            );
            return new Promise((resolve) => {
                finish = resolve;
                render();
            });
        },
        /** Once a frame while `active`, instead of the game's own. */
        update(elapsed) {
            seconds += elapsed;
            render();
        },
        /** A cancelled trip releases this frame and resets the next fade. */
        resume() {
            if (!active) return;
            active = false;
            seconds = 0;
            finish = null;
            renderer.render(scene, camera);
        },
        dispose() {
            veil.geometry.dispose();
            veil.material.dispose();
        },
    };
}
