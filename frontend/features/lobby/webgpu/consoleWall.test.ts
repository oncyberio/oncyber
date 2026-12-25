/** @jest-environment jsdom */
import * as THREE from "three/webgpu";
import { createConsoleWall } from "./consoleWall";

afterEach(() => jest.restoreAllMocks());

function captureLoads() {
    return jest
        .spyOn(THREE.ImageLoader.prototype, "load")
        .mockImplementation(() => new Image()).mock;
}

test("the concave face is readable and pickable from spawn, the floor never is", () => {
    const wall = createConsoleWall();
    const ray = new THREE.Raycaster();
    function hit(x: number) {
        ray.set(new THREE.Vector3(x, 3, 9), new THREE.Vector3(0, 0, -1));
        return ray.intersectObject(wall.group)[0];
    }
    const center = hit(0);
    expect(center.object).toBe(wall.screen);
    expect(center.point.z).toBeCloseTo(-5);
    expect(hit(9).point.z).toBeGreaterThan(center.point.z);
    expect(hit(-9).uv.x).toBeLessThan(hit(9).uv.x);
    ray.set(new THREE.Vector3(0, 2, 1), new THREE.Vector3(0, -1, 0));
    expect(ray.intersectObject(wall.group)).toHaveLength(0);
    wall.dispose();
});

test("the screen stays ahead of the visitor across provisional and server spawns", () => {
    const wall = createConsoleWall();
    const ray = new THREE.Raycaster();
    for (const [x, z] of [
        [0, 4],
        [5.36, -5.32],
        [-8, 0],
        [0, 8],
        [0, -8],
    ]) {
        wall.anchorAt(x, z);
        wall.group.updateMatrixWorld();
        ray.set(new THREE.Vector3(x, 2, z), new THREE.Vector3(0, 0, -1));
        const hit = ray.intersectObject(wall.group)[0];
        expect(hit.object).toBe(wall.screen);
        expect(hit.distance).toBeCloseTo(8);
        expect(hit.uv.x).toBeCloseTo(0.5);
    }
    wall.dispose();
});

test("only anonymous HTTPS or same-origin covers load, with one fallback on failure", () => {
    const loads = captureLoads();
    const wall = createConsoleWall();
    wall.setCover("javascript:alert(0)", "data:image/svg+xml,");
    wall.setCover("https://name:pw@example.com/art", "http://other.test/art");
    expect(loads.calls).toHaveLength(0);
    wall.setCover("https://cdn.example.com/a.jpg", "/fallback.webp");
    wall.setCover("https://cdn.example.com/a.jpg", "/fallback.webp");
    expect(loads.calls).toHaveLength(1);
    expect(loads.instances[0]).toHaveProperty("crossOrigin", "anonymous");
    loads.calls[0][3](new Error("CORS"));
    expect(loads.calls[1][0]).toBe(window.location.origin + "/fallback.webp");
    loads.calls[1][3](new Error("offline"));
    expect(loads.calls).toHaveLength(2);
    wall.setCover("data:text/plain,ignored", "/local.jpg");
    expect(loads.calls[2][0]).toBe(window.location.origin + "/local.jpg");
    wall.dispose();
});

test("the same cover can go from sharp to pixels and back", () => {
    const loads = captureLoads();
    const wall = createConsoleWall();
    wall.setCover("/cover.jpg", "");
    wall.setCover("/cover.jpg", "", true);
    wall.setCover("/cover.jpg", "", true);
    expect(loads.calls).toHaveLength(2);
    wall.dispose();
});

test("out-of-order responses cannot replace the latest texture or revive a disposed wall", () => {
    const loads = captureLoads();
    const dispose = jest.spyOn(THREE.Texture.prototype, "dispose");
    const wall = createConsoleWall();
    const scene = new THREE.Scene().add(wall.group);
    const geometry = jest.spyOn(wall.screen.geometry, "dispose");
    const material = jest.spyOn(wall.screen.material, "dispose");
    wall.setCover("/first.jpg", "/first-fallback.jpg");
    wall.setCover("/second.jpg", "");
    wall.setCover("/third.jpg", "");
    loads.calls[2][1](new Image(1920, 1080));
    expect(wall.screen.visible).toBe(true);
    const revision = wall.screen.material.version;
    wall.setVisibility(0.4);
    expect(wall.screen.material.opacityNode).toHaveProperty("value", 0.4);
    loads.calls[0][3](new Error("late"));
    loads.calls[1][1](new Image(200, 100));
    expect(loads.calls).toHaveLength(3);
    expect(wall.screen.material.version).toBe(revision);
    wall.setCover("/fourth.jpg", "");
    loads.calls[3][1](new Image(1280, 720));
    expect(dispose).toHaveBeenCalledTimes(2);
    expect(wall.screen.material.version).toBeGreaterThan(revision);
    wall.setCover("/pending.jpg", "");
    wall.dispose();
    wall.dispose();
    const finalRevision = wall.screen.material.version;
    loads.calls[4][1](new Image(100, 100));
    wall.setCover("/gone.jpg", "");
    expect(wall.screen.material.version).toBe(finalRevision);
    expect(loads.calls).toHaveLength(5);
    expect(scene.children).toHaveLength(0);
    expect(geometry).toHaveBeenCalledTimes(1);
    expect(material).toHaveBeenCalledTimes(1);
    expect(dispose).toHaveBeenCalledTimes(3); // both covers and the initial binding
});
