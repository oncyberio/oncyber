/**
 * A scene is a place inside a game with its own way out: a film, a river
 * run, a room the visitor stepped into. The game tells the page while the
 * visitor is in one (`scene`), and the page's back arrow then leaves the
 * scene (`scene-exit`), not the game: back goes one step, as it does
 * everywhere else on a phone. No DOM or three.js imports. See
 * docs/games/departure.md.
 *
 *     const scenes = createScenes({
 *         post: page.post,
 *         exit: () => film.leave(), // what the scene's own Exit does
 *     });
 *     page.on("scene-exit", () => scenes.receive("scene-exit"));
 *     page.on("revealed", () => scenes.announce());
 *     film.onStart = () => scenes.enter("Flower Dial");
 *     film.onEnd = () => scenes.leave();
 */
export const SCENE_LABEL_MAX = 40;

export interface ScenesOptions {
    /** Sends the kind to the page: `post` from connectPage (page.ts). */
    post(kind: string, data?: Record<string, unknown>): void;
    /**
     * The visitor pressed the page's back arrow inside a scene: do exactly
     * what the scene's own Exit control does. Called only inside a scene.
     */
    exit(): void;
}

const clean = (label: unknown) =>
    typeof label === "string"
        ? label.replace(/\s+/g, " ").trim().slice(0, SCENE_LABEL_MAX)
        : "";

export function createScenes(options: ScenesOptions) {
    let label: string | null = null;
    const say = () =>
        options.post(
            "scene",
            label === null ? { inside: false } : { inside: true, label }
        );
    return {
        /** The scene's name while the visitor is in one, or null. */
        get label() {
            return label;
        },
        /**
         * The visitor stepped into a scene. `name` is what a visitor would
         * call it ("Flower Dial"): the back arrow reads "Leave Flower Dial".
         */
        enter(name: string) {
            const next = clean(name);
            if (next === label) return;
            label = next;
            say();
        },
        /** The visitor is back in the game's own world. */
        leave() {
            if (label === null) return;
            label = null;
            say();
        },
        /** Say it again, for a page that has only just started listening. */
        announce: say,
        /** Feed page messages here. True when the message was the scene's. */
        receive(kind: string) {
            if (kind !== "scene-exit") return false;
            if (label !== null) options.exit();
            return true;
        },
    };
}
