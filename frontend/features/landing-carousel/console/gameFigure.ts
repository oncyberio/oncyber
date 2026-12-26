import type { Object3D, PerspectiveCamera, Scene } from "three";

/** Only an explicit Play may promote a deferred preview to a live one. */
export const requestGameFigure = "console-request-figure";

/** Home lends the already dressed model and its context to one trip.
 * The route can unmount before the game has staged its first frame. */
export interface GameFigure {
    model: Object3D;
    height: number;
    camera: PerspectiveCamera;
    scene: Scene;
    render(camera: PerspectiveCamera): void;
    resize(width: number, height: number): void;
    idle(time: number, delta: number): void;
    prepare(): Promise<
        (elapsed: number, alignmentMs: number, group?: number) => void
    >;
}

interface Owner {
    read(): GameFigure | undefined;
    claim(): (() => void) | undefined;
}
const owners = new WeakMap<HTMLCanvasElement, Owner>();
export const gameFigure = (canvas: HTMLCanvasElement) => owners.get(canvas);

export function shareGameFigure(
    canvas: HTMLCanvasElement,
    read: Owner["read"],
    pause: () => void,
    resume: () => void,
    destroy: () => void
) {
    let held = false,
        retired = false;
    const owner: Owner = {
        read,
        claim() {
            if (held || retired) return;
            held = true;
            pause();
            return () => {
                if (!held) return;
                held = false;
                if (retired) destroy();
                else resume();
            };
        },
    };
    owners.set(canvas, owner);
    return {
        get held() {
            return held;
        },
        dispose() {
            if (retired) return;
            retired = true;
            if (owners.get(canvas) === owner) owners.delete(canvas);
            if (!held) destroy();
        },
    };
}
