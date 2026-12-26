import * as THREE from "three";
import { applyEdits, starter, themes } from "./plan";
import { buildScene } from "./scene";

test.each([...themes])(
    "%s fits a single mobile draw budget and can be replaced",
    (theme) => {
        const plan = starter(theme);
        const scene = new THREE.Scene();
        const original = new THREE.Fog(0, 1, 10);
        scene.fog = original;
        for (const time of ["day", "night"] as const) {
            const model = buildScene(scene, { ...plan, time });
            model.update(1);
            let calls = 0;
            let triangles = 0;
            const geometries = new Set<THREE.BufferGeometry>();
            scene.traverse((node) => {
                if (
                    !(
                        node instanceof THREE.Mesh ||
                        node instanceof THREE.Points
                    )
                )
                    return;
                calls++;
                const geometry = node.geometry;
                geometries.add(geometry);
                geometry.addEventListener("dispose", () =>
                    geometries.delete(geometry)
                );
                if (node instanceof THREE.Points) return;
                const count =
                    node instanceof THREE.InstancedMesh ? node.count : 1;
                triangles +=
                    (count *
                        (geometry.index?.count ??
                            geometry.attributes.position.count)) /
                    3;
            });
            if (theme === "empty") {
                expect(triangles).toBe(100 * 100 * 2);
                expect(calls).toBe(1);
            } else expect(triangles).toBeGreaterThan(10000);
            expect(triangles).toBeLessThan(100000);
            expect(calls).toBeLessThanOrEqual(20);
            model.dispose();
            expect(geometries.size).toBe(0);
            expect(scene.children).toHaveLength(0);
            expect(scene.fog).toBe(original);
        }
    }
);

test("Studio's original grid stays flat through the center and rises at the horizon", () => {
    const scene = new THREE.Scene();
    const model = buildScene(scene, starter());
    const floor = scene.getObjectByProperty("isMesh", true) as THREE.Mesh<
        THREE.PlaneGeometry,
        THREE.ShaderMaterial
    >;
    const points = floor.geometry.getAttribute("position");
    const bounds = new THREE.Box3().setFromObject(floor);
    expect(bounds.min.x).toBe(-500);
    expect(bounds.min.z).toBe(-500);
    expect(bounds.max.x).toBe(500);
    expect(bounds.max.z).toBe(500);
    expect(floor.material.uniforms.divisions.value).toBe(180);
    expect(floor.material.uniforms.ink.value.getHex()).toBe(0xbbbbbb);
    let centerHeight = 0;
    for (let i = 0; i < points.count; ++i) {
        if (Math.hypot(points.getX(i), points.getZ(i)) <= 250)
            centerHeight = Math.max(centerHeight, Math.abs(points.getY(i)));
    }
    expect(centerHeight).toBe(0);
    // Original terrain worker heights at the west and east boundaries.
    expect(points.getY(50 * 101)).toBeCloseTo(120.278, 2);
    expect(points.getY(50 * 101 + 100)).toBeCloseTo(88.423, 2);
    model.dispose();
});

test("an edited grid keeps the floor and releases it when replaced", () => {
    const scene = new THREE.Scene();
    const original = new THREE.Color(0xabcdef);
    scene.background = original;
    const plan = applyEdits(starter(), [{ op: "add", kind: "tree" }]);
    const model = buildScene(scene, plan);
    expect(scene.background).toEqual(new THREE.Color(0));
    expect(scene.fog).toBeNull();
    const floors: THREE.ShaderMaterial[] = [];
    let instances = 0;
    scene.traverse((node) => {
        if (
            node instanceof THREE.Mesh &&
            node.material instanceof THREE.ShaderMaterial
        )
            floors.push(node.material);
        if (node instanceof THREE.InstancedMesh) instances += node.count;
    });
    expect(instances).toBeGreaterThan(0);
    expect(floors).toHaveLength(1);
    const release = jest.fn();
    floors[0].addEventListener("dispose", release);
    model.dispose();
    expect(release).toHaveBeenCalledTimes(1);
    expect(scene.background).toBe(original);
    expect(scene.children).toHaveLength(0);
});

test("a rider looks past the wheel spokes and the carousel pole throughout a revolution", () => {
    const scene = new THREE.Scene();
    const plan = starter("carnival");
    const wheel = plan.items.find((item) => item.kind === "wheel")!;
    wheel.turn = 27;
    const model = buildScene(scene, plan);
    const ray = new THREE.Raycaster(undefined, undefined, 0.05, 0.6);
    expect(model.rideView("tree-1", 0)).toBeNull();
    expect(model.rideView("removed", 0)).toBeNull();
    const horses = plan.items.find((item) => item.kind === "carousel")!;
    for (const [id, speed] of [
        [wheel.id, 0.14],
        [horses.id, 0.32],
    ] as const) {
        const first = model.rideView(id, 0)!;
        const period = (Math.PI * 2) / speed;
        for (let frame = 0; frame <= 12; frame++) {
            const t = (period * frame) / 12;
            model.update(t);
            scene.updateMatrixWorld();
            const { x, y, z, yaw } = model.rideView(id, t)!;
            ray.ray.origin.set(x, y, z);
            ray.ray.direction.set(-Math.sin(yaw), 0, -Math.cos(yaw));
            expect(ray.intersectObjects(scene.children, true).length).toBe(0);
            if (frame === 6)
                expect(
                    Math.hypot(x - first.x, y - first.y, z - first.z)
                ).toBeGreaterThan(5);
            if (frame === 12) {
                expect(x).toBeCloseTo(first.x);
                expect(z).toBeCloseTo(first.z);
            }
        }
    }
    model.dispose();
});
