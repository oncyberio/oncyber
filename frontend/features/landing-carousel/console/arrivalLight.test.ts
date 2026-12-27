import {
    Group,
    Mesh,
    SkinnedMesh,
    MeshBasicNodeMaterial,
    MeshLambertNodeMaterial,
} from "three/webgpu";
import { vec4 } from "three/tsl";
import { arrivalLight, prepareArrivalLight } from "./arrivalLight";
import { bindArrivalLight } from "./arrivalNodeLight";

test("each trip lights exactly its own players and doesn't recompile at the handoff", () => {
    const roots = [new Group(), new Group(), new Group()];
    const shirt = new MeshBasicNodeMaterial();
    const cloth = new MeshLambertNodeMaterial();
    const portrait = new MeshBasicNodeMaterial();
    const custom = new MeshBasicNodeMaterial();
    const painted = vec4(0.4, 0.3, 0.27, 1);
    custom.outputNode = painted;
    roots[0].add(
        new SkinnedMesh(undefined, [shirt, custom]),
        new Mesh(undefined, portrait)
    );
    roots[1].add(new SkinnedMesh(undefined, cloth));
    roots.forEach(bindArrivalLight);
    const [host, friend, other] = roots.map(arrivalLight);
    expect(shirt.outputNode).toBeTruthy();
    expect(cloth.outputNode).toBeTruthy();
    expect(custom.outputNode).toBe(painted);
    expect(portrait.outputNode).toBeFalsy();
    const before = [shirt.version, cloth.version];
    const court = prepareArrivalLight("hoop3000", roots.slice(0, 2));
    const grass = prepareArrivalLight("hotfoot", [roots[2]]);
    court(0.75);
    expect(host.beam.w).toBe(0.75);
    expect(friend.beam.w).toBe(0.75);
    expect(other.beam.w).toBe(0);
    expect(host.sun.x).toBeGreaterThan(host.sun.z);
    expect(other.fill.y).toBeGreaterThan(other.fill.x);
    grass(0.25);
    court(0);
    expect(host.beam.w).toBe(0);
    expect(friend.beam.w).toBe(0);
    expect(other.beam.w).toBe(0.25);
    expect([shirt.version, cloth.version]).toEqual(before);
});
