/**
 * The page's side of a game's scenes. A scene is a place inside the game
 * with its own way out: a film, a river run, a room the visitor stepped
 * into. The game says while the visitor is in one (`scene`), and the back
 * arrow then leaves the scene (`scene-exit`), not the game: back goes one
 * step. A visitor who pressed it to get out of a film must not find
 * themselves out of the world, alone in the lobby. See
 * docs/games/departure.md ("Inside a scene"); the game's side is
 * games/runtime/src/scene.ts.
 */

/** A scene that has not ended this long after `scene-exit` is not waited for. */
export const SCENE_EXIT_WAIT_MS = 1500;
export const SCENE_LABEL_MAX = 40;

export interface GameScene {
    /** What a visitor would call the place, or "" when the game didn't say. */
    label: string;
}

/** The scene a `scene` message describes, or null when the visitor is in none. */
export function readGameScene(data: unknown): GameScene | null {
    const scene = data as { inside?: unknown; label?: unknown } | null;
    if (!scene || typeof scene !== "object" || scene.inside !== true)
        return null;
    return {
        label:
            typeof scene.label === "string"
                ? scene.label
                      .replace(/\s+/g, " ")
                      .trim()
                      .slice(0, SCENE_LABEL_MAX)
                : "",
    };
}

/** What the back arrow says it does. */
export function sceneExitLabel(scene: GameScene | null): string | undefined {
    if (!scene) return undefined;
    return scene.label ? `Leave ${scene.label}` : "Leave this scene";
}

export function createGameScenes(options: {
    /** Sends `<game id>:<kind>` to the game's frame. */
    post(kind: string, data?: object): void;
    now?(): number;
    waitMs?: number;
}) {
    const now = options.now ?? (() => Date.now());
    let scene: GameScene | null = null;
    /** When `scene-exit` was sent for the scene the visitor is in. */
    let asked: number | null = null;
    return {
        /** The scene the visitor is in, or null. */
        get scene() {
            return scene;
        },
        /** Feed the game's messages here. True when it was a scene message. */
        receive(kind: string | undefined, data: unknown) {
            if (kind !== "scene") return false;
            scene = readGameScene(data);
            asked = null;
            return true;
        },
        /**
         * The back arrow was pressed. True when the press went to the scene:
         * the game was asked to end it. False when the visitor is in no
         * scene, or in one that did not end when asked: the press then
         * leaves the game, so the arrow is never a dead end.
         */
        back() {
            if (!scene) return false;
            if (asked === null) {
                asked = now();
                options.post("scene-exit");
                return true;
            }
            // Pressed again while the scene is ending: one press, not two.
            return now() - asked < (options.waitMs ?? SCENE_EXIT_WAIT_MS);
        },
        /** The game started over or went away: the visitor is in no scene. */
        reset() {
            scene = null;
            asked = null;
        },
    };
}
