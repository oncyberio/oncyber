/**
 * Chat lines over avatars, for a game drawn with the kit. The page says
 * whose line is on screen and draws it where the game says that person's
 * name tag is (`connectSpeech` in @oncyber/game-runtime/speech,
 * docs/games/voice-chat.md). This file is the "where": the place of a name
 * tag in the frame, measured the way the kit's own labels are drawn, so the
 * page's twin stands on the tag it replaces.
 */
import * as THREE from "three";
import {
    drawnDepth,
    emMetres,
    speechScale,
    TAG_FAR,
    TAG_NEAR,
    TAG_PULL,
} from "./labels/nameLayout.ts";

/** Where a name tag is drawn in the frame, as `speech-at` says it. */
export interface TagPlace {
    /** The tag's centre, as fractions of the frame from the upper left. */
    x: number;
    y: number;
    /** What the page sizes the tag's twin from (`speechScale`). */
    scale: number;
}

/**
 * What the kit needs of the runtime's `connectSpeech()`: who the page shows
 * a line for, and where to say their tags are. The kit is given it; it never
 * imports the runtime.
 */
export interface SpeechLink {
    speaking(id: string): boolean;
    readonly any: boolean;
    place(points: Iterable<TagPlace & { id: string }>): void;
}

const at = new THREE.Vector3();

/**
 * Where the kit draws a name tag anchored at `point` (world), or null when
 * it draws none there: behind the camera, nearer or farther than a tag is
 * shown, or off the frame. `width` and `height` are the picture's size in
 * CSS pixels. The camera's matrices must be current.
 */
export function tagPlace(
    point: THREE.Vector3,
    camera: THREE.Camera,
    width: number,
    height: number
): TagPlace | null {
    if (!(width > 0) || !(height > 0)) return null;
    const ortho = (camera as THREE.OrthographicCamera).isOrthographicCamera;
    at.copy(point).applyMatrix4(camera.matrixWorldInverse);
    const range = at.length();
    if (at.z >= 0 || (!ortho && (range >= TAG_FAR || range <= TAG_NEAR)))
        return null;
    const viewDepth = -at.z;
    // The label is drawn a little toward the camera, along the same ray:
    // that changes its size, not where it stands in the frame.
    const depth = ortho ? viewDepth : drawnDepth(viewDepth, range, TAG_PULL);
    at.multiplyScalar(depth / viewDepth).applyMatrix4(camera.projectionMatrix);
    if (at.z < -1 || at.z > 1) return null;
    const perUnit = height * 0.5 * camera.projectionMatrix.elements[5];
    const unit = ortho ? 1 : depth;
    const em = (emMetres(unit, perUnit) * perUnit) / unit;
    if (
        Math.abs(at.x) > 1 + (15 * em) / width ||
        Math.abs(at.y) > 1 + (3 * em) / height
    )
        return null;
    return { x: (at.x + 1) / 2, y: (1 - at.y) / 2, scale: speechScale(em) };
}

/**
 * True when `object` is in a scene and visible all the way up to it, as the
 * kit's own labels ask before they draw.
 */
export function shown(object: THREE.Object3D) {
    let node: THREE.Object3D | null = object;
    for (; node; node = node.parent) {
        if (!node.visible) return false;
        if ((node as THREE.Scene).isScene) return true;
    }
    return false;
}
