/** @jest-environment jsdom */
import {
    Mesh,
    MeshBasicMaterial,
    PerspectiveCamera,
    Scene,
    Vector3,
    type BufferGeometry,
} from "three";
import { drawScreen } from "./display";
import { paintedCovers } from "./travelCover";
import { createTravelWall } from "./travelWall";

jest.mock("./display", () => ({ drawScreen: jest.fn(() => true) }));

function setup(url = "/poster.jpg") {
    const scene = new Scene();
    const camera = new PerspectiveCamera(50, 16 / 9, 0.04, 80);
    scene.add(camera);
    const root = document.createElement("div");
    root.innerHTML = `<div data-console-wall>
        <div data-picture><canvas></canvas></div>
        <div data-projection><canvas></canvas><canvas data-open></canvas></div>
        </div><div data-console-figure><canvas></canvas></div>`;
    const canvas = root.querySelector<HTMLCanvasElement>("[data-open]");
    canvas.width = 3840;
    canvas.height = 2160;
    const photo = document.createElement("img");
    photo.src = url;
    const focus = [0.25, 0.7] as const;
    paintedCovers.set(canvas, {
        photo,
        src: photo.src,
        focus,
        cssHeight: 1080,
    });
    return {
        scene,
        camera,
        canvas,
        photo,
        focus,
        create: () => createTravelWall(scene, root, camera),
        mesh: () =>
            camera.children[0] as Mesh<BufferGeometry, MeshBasicMaterial>,
    };
}

afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
});

test("the painted cover and reflection fill the moving, off-axis lens with one opaque surface", () => {
    const { scene, camera, canvas, photo, focus, create, mesh } = setup();
    const wall = create();
    const surface = mesh();
    const { geometry, material } = surface;
    const image = material.map.image as HTMLCanvasElement;
    expect(drawScreen).toHaveBeenCalledWith(image, photo, focus, 1080);
    expect(image.width).toBe(1536);
    expect(image.height).toBe(864);
    expect(camera.children).toHaveLength(1);
    expect(material.transparent).toBe(false);
    const points = geometry.getAttribute("position");
    const uv = geometry.getAttribute("uv");
    function sawFullImage() {
        scene.updateMatrixWorld(true);
        const v = new Vector3();
        let error = 0;
        for (let i = 0; i < points.count; i++) {
            v.fromBufferAttribute(points, i)
                .applyMatrix4(surface.matrixWorld)
                .project(camera);
            error = Math.max(
                error,
                Math.abs(v.x - (2 * uv.getX(i) - 1)),
                Math.abs(v.y - (2 * uv.getY(i) - 1)),
                Math.abs(v.z) - 1
            );
        }
        expect(error).toBeLessThan(1e-5);
    }
    sawFullImage();
    camera.position.set(3, 1.25, 5);
    camera.lookAt(0, 1, 0);
    camera.fov = 29;
    camera.zoom = 1.2;
    camera.setViewOffset(390, 844, -123, 100, 390, 844);
    wall.update(0, 1);
    sawFullImage();
    expect(material.color.clone().convertLinearToSRGB().r).toBeCloseTo(0.45);
    expect(material.opacity).toBe(1);
    const release = [geometry, material, material.map].map((resource) =>
        jest.spyOn(resource, "dispose")
    );
    wall.dispose();
    wall.dispose();
    expect(camera.children).toHaveLength(0);
    expect(scene.children).toEqual([camera]);
    for (const dispose of release) expect(dispose).toHaveBeenCalledTimes(1);
    expect(image.width).toBe(0);
    expect(canvas.width).toBe(3840);
});

test("neighbouring tiles rotate in depth and disappear independently, then clear the stage", () => {
    const { create, mesh } = setup();
    const wall = create();
    const surface = mesh();
    const points = surface.geometry.getAttribute("position");
    wall.update(0.5, 1);
    let hidden = 0,
        rotating = 0,
        intact = 0;
    for (let i = 0; i < points.count; i += 6) {
        if (points.getZ(i) !== 0) rotating++;
        else if (points.getX(i) === points.getX(i + 2)) hidden++;
        else intact++;
    }
    expect(rotating).toBeGreaterThan(0);
    expect(hidden).toBeGreaterThan(0);
    expect(intact).toBeGreaterThan(0);
    wall.update(1, 1);
    expect(surface.visible).toBe(false);
    wall.dispose();
});

test("a flat wall uses only its latest 2D projection", () => {
    const { canvas, create } = setup();
    delete canvas.dataset.open;
    const drawImage = jest.fn();
    const flat: {
        getContext(type: "2d"): Pick<CanvasRenderingContext2D, "drawImage">;
    } = HTMLCanvasElement.prototype;
    jest.spyOn(flat, "getContext").mockReturnValue({ drawImage });
    const wall = create();
    expect(drawImage).toHaveBeenCalledWith(canvas, 0, 0, 1536, 864);
    expect(drawScreen).not.toHaveBeenCalled();
    wall.dispose();
});

test("skip unshareable, replaced or unavailable artwork without touching the avatar scene", () => {
    const { canvas, photo, camera, create } = setup(
        "https://example.org/cover.jpg"
    );
    delete canvas.dataset.open;
    expect(create()).toBeUndefined();
    photo.src = "/next.jpg";
    expect(create()).toBeUndefined();
    canvas.remove();
    expect(create()).toBeUndefined();
    expect(drawScreen).not.toHaveBeenCalled();
    expect(camera.children).toHaveLength(0);
});
