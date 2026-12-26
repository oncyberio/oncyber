/** @jest-environment jsdom */
import { Matrix4, PerspectiveCamera, Vector3 } from "three";
import { sampleTravelGlowAngle } from "@features/lobby/travelGlowTexture";
import { entryView } from "./travelStage";
import { holdHalo } from "./holdHalo";

const animate = jest.fn();
const css = window.CSS;
const original = HTMLElement.prototype.animate;
const height = 1.62;
const elapsed = 416;

function setup(alpha = true) {
    const overlay = document.createElement("div");
    const canvas = document.createElement("canvas");
    Object.assign(canvas, {
        getContext: () => ({ getContextAttributes: () => ({ alpha }) }),
    });
    overlay.append(canvas);
    Object.assign(window, { CSS: { supports: () => true } });
    HTMLElement.prototype.animate = animate;
    return { overlay, canvas };
}

afterEach(() => {
    Object.assign(window, { CSS: css });
    HTMLElement.prototype.animate = original;
    animate.mockReset();
});

test("the compositor follows the projected floor ring for a full turn", () => {
    const { overlay, canvas } = setup();
    const cancel = jest.fn();
    animate.mockReturnValue({ cancel });
    const view = entryView();
    const stop = holdHalo(overlay, elapsed, height, view);
    expect(overlay.firstChild).toBe(canvas);
    const arc = overlay.querySelector<HTMLElement>("[data-hold-halo]");
    const radius = parseFloat(arc.style.width) / 2;
    const [frames, timing] = animate.mock.calls[0];
    expect(timing).toMatchObject({ duration: 1000, iterations: Infinity });
    const scale = height / view.avatarHeight;
    const lens = new PerspectiveCamera(view.fov, innerWidth / innerHeight);
    lens.position.set(
        0,
        view.cameraOffset.y * scale,
        view.cameraOffset.z * scale
    );
    lens.lookAt(0, view.cameraTargetOffset.y * scale, 0);
    lens.updateMatrixWorld();
    frames.forEach(({ transform }, i) => {
        const [, matrix, radians] = transform.match(
            /matrix3d\((.+)\) rotate\((.+)rad\)/
        );
        const time = elapsed + (1000 * i) / (frames.length - 1);
        const angle = -sampleTravelGlowAngle(time);
        expect(Number(radians)).toBeCloseTo(angle);
        const x = Math.cos(angle) * 0.7925;
        const z = Math.sin(angle) * 0.7925;
        const point = new Vector3(x * radius, z * radius, 0).applyMatrix4(
            new Matrix4().fromArray(matrix.split(",").map(Number))
        );
        const webgl = new Vector3(
            x * scale,
            0.026 + 0.001 * scale,
            z * scale
        ).project(lens);
        expect(point.x).toBeCloseTo((webgl.x * innerWidth) / 2);
        expect(point.y).toBeCloseTo((-webgl.y * innerHeight) / 2);
    });
    stop();
    expect(cancel).toHaveBeenCalled();
    expect(overlay.childElementCount).toBe(1);
});

test("an opaque canvas or a failed animation leaves the WebGL glow in place", () => {
    const { overlay } = setup(false);
    expect(holdHalo(overlay, elapsed, height, entryView())).toBeUndefined();
    expect(animate).not.toHaveBeenCalled();
    const live = setup().overlay;
    animate.mockImplementation(() => {
        throw new Error("animation unavailable");
    });
    expect(holdHalo(live, elapsed, height, entryView())).toBeUndefined();
    expect(live.childElementCount).toBe(1);
});
