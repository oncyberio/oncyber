import {
    Bone,
    Group,
    Mesh,
    MeshBasicMaterial,
    PlaneGeometry,
    PerspectiveCamera,
    Scene,
} from "three";
import { travelContacts, warmTravelContacts } from "./travelContacts";
import { travelFloor, warmTravelFloor } from "./travelFloor";

function rig(name: string, toeName?: string) {
    const root = new Group(),
        foot = new Bone(),
        toe = new Bone();
    foot.name = name;
    foot.position.set(0.1, 0.094, 0);
    root.add(foot);
    if (toeName) {
        toe.name = toeName;
        toe.position.set(0, -0.09, -0.14);
        foot.add(toe);
    }
    return { root, foot, toe };
}

type Contact = Mesh<PlaneGeometry, MeshBasicMaterial>;

test("moving shoes turn with the rig, soften on lift and land back on their marks", () => {
    const scene = new Scene();
    const { root, foot } = rig("leftFoot", "leftToes");
    const right = rig("rightFoot", "rightToes");
    root.add(right.foot);
    right.foot.position.x = -0.1;
    root.rotation.y = Math.PI / 2;
    const contacts = travelContacts(scene, root, [], 1);
    contacts.update(false, 0);
    const [left, other] = scene.children as Contact[];
    expect(left.position.x).toBeCloseTo(-0.14 * 0.46);
    expect(left.position.z).toBeCloseTo(-0.1);
    expect(other.position.z).toBeCloseTo(0.1);
    expect(left.position.y).toBeCloseTo(0.004);
    expect(left.rotation.y).toBeCloseTo(-Math.PI / 2);
    const original = left.material.opacity;
    foot.position.y += 0.09;
    contacts.update(false, 0);
    expect(left.material.opacity).toBeLessThan(original);
    expect(other.material.opacity).toBe(original);
    foot.position.y += 0.18;
    contacts.update(false, 0);
    expect(left.visible).toBe(false);
    expect(other.visible).toBe(true);
    foot.position.y = 0.094;
    contacts.update(false, 0);
    expect(left.visible).toBe(true);
    expect(left.material.opacity).toBe(original);
    contacts.dispose();
});

test("only the companions keep contact on rise, with missing toes and separate renderers", () => {
    const scene = new Scene();
    const local = rig("mixamorigLeftFoot");
    const guest = rig("J_Bip_R_Foot", "J_Bip_R_ToeBase");
    guest.root.add(rig("Normalized_J_Bip_R_Foot").foot);
    guest.root.position.set(-1.3, 0.16, 0.3);
    const contacts = travelContacts(
        scene,
        local.root,
        [guest.root, new Group()],
        1
    );
    contacts.update(false, 0);
    expect(scene.children).toHaveLength(2);
    const [own, other] = scene.children as Contact[];
    expect(own.visible).toBe(true);
    expect(other.visible).toBe(true);
    expect(other.position.x).toBeCloseTo(-1.2);
    expect(other.position.y).toBeCloseTo(0.164);
    expect(own.position.z).toBeLessThan(0);
    expect(own.geometry).toBe(other.geometry);
    expect(own.material.map).toBe(other.material.map);
    const free = [
        own.geometry,
        own.material,
        other.material,
        other.material.map,
    ].map((m) => jest.spyOn(m, "dispose"));
    const start = other.material.opacity;
    contacts.update(true, 0.4);
    expect(own.visible).toBe(false);
    expect(other.material.opacity).toBeCloseTo(start * 0.6);
    contacts.update(true, 1);
    expect(other.visible).toBe(false);
    contacts.dispose();
    contacts.dispose();
    expect(scene.children).toHaveLength(0);
    for (const spy of free) expect(spy).toHaveBeenCalledTimes(1);
});

test("warmups share immutable pixels and gradients but every trip owns its GPU resources", () => {
    warmTravelFloor();
    warmTravelContacts();
    const scene = new Scene();
    const actor = rig("leftFoot").root;
    const one = travelFloor();
    const contacts = travelContacts(scene, actor, [], 1);
    const first = scene.children[0] as Contact;
    one.dispose();
    contacts.dispose();
    const two = travelFloor();
    const again = travelContacts(scene, actor, [], 1);
    const next = scene.children[0] as Contact;
    expect(first.material.map).not.toBe(next.material.map);
    expect(first.material.map.image.data).toBe(next.material.map.image.data);
    expect(one.ground.material.map.image.data).toBe(
        two.ground.material.map.image.data
    );
    expect(one.ground.geometry.getAttribute("color").array).toBe(
        two.ground.geometry.getAttribute("color").array
    );
    two.dispose();
    again.dispose();
});

test("the guest shadow follows the portrait lens until the two cameras converge", () => {
    const a = rig("leftFoot");
    const b = rig("rightFoot");
    b.root.position.set(-1.6, 0, 0.18);
    const scene = new Scene();
    const contacts = travelContacts(scene, a.root, [b.root], 1);
    const camera = new PerspectiveCamera(32, 16 / 9, 0.04, 80);
    camera.position.set(3, 1.2, 5);
    camera.lookAt(0, 1, 0);
    camera.setViewOffset(16, 9, -5, 0.2, 16, 9);
    camera.updateMatrixWorld();
    const portrait = camera.clone();
    portrait.zoom = 0.83;
    portrait.setViewOffset(16, 9, -5.4, 0.65, 16, 9);
    portrait.updateMatrixWorld();
    contacts.update(false, 0);
    const [lead, guest] = scene.children;
    const stationary = lead.position.clone();
    const foot = guest.position.clone();
    const target = foot.clone().project(portrait);
    contacts.update(false, 0, camera, portrait);
    expect(lead.position).toEqual(stationary);
    expect(
        guest.position.clone().project(camera).distanceTo(target)
    ).toBeLessThan(1e-6);
    expect(guest.scale.x).toBeCloseTo(0.83);
    contacts.update(false, 0, camera, camera);
    expect(guest.position).toEqual(foot);
    expect(guest.scale.x).toBe(1);
    contacts.dispose();
});
