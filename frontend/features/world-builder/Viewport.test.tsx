/** @jest-environment jsdom */
import { act, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import * as THREE from "three";
import Viewport from "./Viewport";
import { applyEdits, starter } from "./plan";

let mockDraw: (now: number) => void;
let mockCamera: THREE.PerspectiveCamera;
let mockResize: () => void;
jest.mock("three", () => ({
    ...jest.requireActual("three"),
    WebGLRenderer: class {
        setPixelRatio() {}
        setSize() {}
        setAnimationLoop(callback: typeof mockDraw) {
            mockDraw = callback;
        }
        render(scene: THREE.Scene, camera: typeof mockCamera) {
            camera.updateMatrixWorld();
            mockCamera = camera;
        }
        dispose() {}
    },
}));

const wasAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
const observer = globalThis.ResizeObserver;
const media = window.matchMedia;
const target = new THREE.Vector3(0, 1.45, 0);

test("the grid orbits its visitor, zooms and resets independently of walk and themed views", () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    globalThis.ResizeObserver = jest.fn((callback) => {
        mockResize = callback;
        return { observe: jest.fn(), disconnect: jest.fn() };
    }) as any;
    window.matchMedia = jest.fn().mockReturnValue({ matches: false });
    // A themed world can render without a procedurally painted ground map.
    jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const host = document.createElement("div");
    const root = createRoot(host);
    const props: ComponentProps<typeof Viewport> = {
        capture: { current: null },
        plan: starter(),
        selected: "",
        view: "orbit",
        reset: 0,
        focus: 0,
        zoom: 0,
        select: jest.fn(),
        leave: jest.fn(),
        avatar: {
            root: new THREE.Group(),
            update: jest.fn(),
            dispose: jest.fn(),
            playEmote: jest.fn(),
            sourceUrl: "visitor",
            height: 1.8,
        },
    };
    let now = performance.now();
    function frame(update: Partial<typeof props> = {}) {
        Object.assign(props, update);
        act(() => root.render(<Viewport {...props} />));
        mockDraw((now += 17));
    }
    function span() {
        expect(mockCamera).toBeInstanceOf(THREE.PerspectiveCamera);
        return (
            2 *
            mockCamera.position.distanceTo(target) *
            Math.tan((mockCamera.fov * Math.PI) / 360)
        );
    }
    try {
        frame();
        const canvas = host.querySelector("canvas");
        let width = 1200;
        Object.defineProperties(canvas, {
            clientWidth: { get: () => width },
            clientHeight: { value: 600 },
        });
        mockResize();
        frame();
        expect(span()).toBeCloseTo(7.5);
        const offset = mockCamera.position.clone().sub(target);
        expect(Math.atan2(offset.x, offset.z)).toBeCloseTo(Math.PI / 8);
        expect(Math.asin(offset.y / offset.length())).toBeCloseTo(
            Math.atan(1 / Math.SQRT2) / 2
        );
        expect(target.clone().project(mockCamera).x).toBeCloseTo(0);
        expect(target.clone().project(mockCamera).y).toBeCloseTo(0);
        expect(props.avatar.root.parent).toBeInstanceOf(THREE.Scene);
        expect(props.avatar.root.visible).toBe(true);
        canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: -190 }));
        frame();
        const closer = span();
        expect(closer).toBeLessThan(9);
        frame({ plan: applyEdits(props.plan, [{ op: "add", kind: "tree" }]) });
        expect(span()).toBe(closer);
        frame({ zoom: 1 });
        expect(span()).toBeLessThan(closer);
        frame({ reset: 1 });
        expect(span()).toBeCloseTo(7.5);
        width = 300;
        mockResize();
        frame();
        expect(span()).toBeCloseTo(15);
        frame({ view: "walk" });
        expect(mockCamera).toBeInstanceOf(THREE.PerspectiveCamera);
        expect(props.avatar.root.visible).toBe(false);
        frame({ view: "orbit" });
        expect(span()).toBeCloseTo(15);
        frame({ plan: starter("garden") });
        expect(mockCamera).toBeInstanceOf(THREE.PerspectiveCamera);
        expect(props.avatar.root.visible).toBe(false);
        frame({ plan: starter() });
        expect(span()).toBeCloseTo(15);
    } finally {
        act(() => root.unmount());
        globalThis.ResizeObserver = observer;
        window.matchMedia = media;
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = wasAct;
        jest.restoreAllMocks();
    }
    expect(props.avatar.root.parent).toBeNull();
    expect(props.capture.current).toBeNull();
});
