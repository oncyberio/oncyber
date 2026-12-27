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

jest.mock("./display", () => ({
    ...jest.requireActual("./display"),
    drawScreen: jest.fn(() => true),
}));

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
        create: () => createTravelWall(scene, root),
        mesh: () =>
            scene.getObjectByName("home-travel-wall") as Mesh<
                BufferGeometry,
                MeshBasicMaterial
            >,
    };
}

afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
});

test.each([16 / 9, 390 / 844])(
    "the TV and reflection switch off together, without stretching at aspect %f",
    (aspect) => {
        const { scene, camera, canvas, photo, focus, create, mesh } = setup();
        canvas.width = Math.round(canvas.height * aspect);
        const wall = create();
        camera.position.set(3, 1.2, 5);
        camera.lookAt(0, 1, 0);
        camera.fov = 33;
        camera.setViewOffset(aspect, 1, -0.21, 0.05, aspect, 1);
        wall.update(0, 0, 0.94, 0.42, camera);
        scene.updateMatrixWorld(true);
        const surface = mesh();
        const image = surface.material.map.image as HTMLCanvasElement;
        expect(drawScreen).toHaveBeenCalledWith(image, photo, focus, 1080);
        expect(Math.max(image.width, image.height)).toBe(1536);
        expect(surface.parent).toBe(scene);
        const points = surface.geometry.getAttribute("position");
        const uv = surface.geometry.getAttribute("uv");
        const corners = Array.from({ length: points.count }, (_, i) => {
            const pt = new Vector3()
                .fromBufferAttribute(points, i)
                .applyMatrix4(surface.matrixWorld);
            const screen = pt.clone().project(camera);
            expect(screen.x).toBeCloseTo(uv.getX(i) * 2 - 1, 5);
            expect(screen.y).toBeCloseTo(uv.getY(i) * 2 - 1, 5);
            return pt;
        });
        const floor = scene.getObjectByName("home-travel-floor") as Mesh<
            BufferGeometry,
            MeshBasicMaterial
        >;
        const line = surface.children[0] as Mesh<
            BufferGeometry,
            MeshBasicMaterial
        >;
        expect(floor.visible).toBe(false);
        expect(surface.material.opacity).toBe(1);
        expect(line.material.opacity).toBe(0);
        const release = [
            surface.geometry,
            surface.material,
            surface.material.map,
            line.material,
            line.material.map,
        ].map((r) => jest.spyOn(r, "dispose"));
        const free = [floor.geometry, floor.material, floor.material.map].map(
            (r) => jest.spyOn(r, "dispose")
        );
        camera.position.set(2.5, 2.1, 4.9);
        camera.lookAt(-0.2, 0.96, 0);
        camera.setViewOffset(aspect, 1, -0.15, 0.04, aspect, 1);
        wall.update(0, 165, 0.94, 0.42, camera);
        scene.updateMatrixWorld(true);
        expect(floor.visible).toBe(true);
        expect(surface.material.opacity).toBeLessThan(0.5);
        expect(line.material.opacity).toBeGreaterThan(0.2);
        for (const [i, corner] of corners.entries()) {
            const pt = new Vector3()
                .fromBufferAttribute(points, i)
                .applyMatrix4(surface.matrixWorld);
            expect(pt.distanceTo(corner)).toBeLessThan(1e-6);
        }
        wall.update(0, 270, 0.94, 0.42, camera);
        expect(surface.material.opacity).toBe(0);
        expect(line.material.opacity).toBeGreaterThan(0);
        const early = floor.material.opacity;
        expect(early).toBeGreaterThan(0.25);
        expect(early).toBeLessThan(0.5);
        wall.update(0, 430, 0.94, 0.42, camera);
        expect(floor.material.opacity).toBeGreaterThan(early);
        expect(floor.material.opacity).toBeLessThan(0.72);
        wall.update(0, 760, 0.94, 0.42, camera);
        expect(floor.material.opacity).toBeCloseTo(0.86);
        expect(surface.parent).toBeNull();
        expect(image.width).toBe(0);
        expect(floor.parent).toBe(scene);
        for (const fn of release) expect(fn).toHaveBeenCalledTimes(1);
        wall.update(1, 2200, 0.94, 0.42, camera);
        expect(floor.material.opacity).toBe(1);
        wall.dispose();
        wall.dispose();
        for (const fn of [...release, ...free])
            expect(fn).toHaveBeenCalledTimes(1);
        expect(scene.children).toEqual([camera]);
    }
);

test("a cancelled opening releases both textures and keeps the original cover", () => {
    const { camera, canvas, scene, create, mesh } = setup();
    const wall = create();
    wall.update(0, 100, 1, 0, camera);
    const image = mesh().material.map.image as HTMLCanvasElement;
    wall.dispose();
    wall.dispose();
    expect(image.width).toBe(0);
    expect(canvas.width).toBe(3840);
    expect(scene.children).toEqual([camera]);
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

test("the floor still works when the cover is unavailable or not shareable", () => {
    const { canvas, photo, camera, create, mesh } = setup(
        "https://example.org/cover.jpg"
    );
    delete canvas.dataset.open;
    {
        const wall = create();
        wall.update(0, 350, 1, 0, camera);
        expect(mesh()).toBeUndefined();
        wall.dispose();
    }
    photo.src = "/next.jpg";
    {
        const wall = create();
        wall.update(0, 350, 1, 0, camera);
        expect(mesh()).toBeUndefined();
        wall.dispose();
    }
    canvas.remove();
    {
        const wall = create();
        wall.update(0, 350, 1, 0, camera);
        expect(mesh()).toBeUndefined();
        wall.dispose();
    }
    expect(drawScreen).not.toHaveBeenCalled();
    expect(camera.children).toHaveLength(0);
});
