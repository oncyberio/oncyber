import { Object3D, Quaternion, Vector3 } from "three";
import AnimatedWrapper from "./wrapper";

jest.mock("@3constants", () => ({}), { virtual: true });
jest.mock("@3utils/math/mix", () => ({ __esModule: true, default: () => 1 }), {
    virtual: true,
});
jest.mock("@3shared", () => ({}), { virtual: true });
jest.mock("..", () => ({}));
jest.mock("gsap", () => ({}));
jest.mock("@pixiv/three-vrm-springbone", () => ({
    VRMSpringBoneColliderShapeCapsule: class {},
    VRMSpringBoneColliderShapeSphere: class {},
}));

beforeEach(() => {
    jest.spyOn(AnimatedWrapper.prototype, "updateVRM").mockImplementation(
        () => {}
    );
});
afterEach(() => jest.restoreAllMocks());

const UP = new Vector3(0, 1, 0);
const tilted = new Vector3(0.1, 0, -0.12);
tilted.y = Math.sqrt(1 - tilted.x ** 2 - tilted.z ** 2);

function liveAvatar() {
    const wrapper: any = new AnimatedWrapper({ isHighQuality: false }, "test", {
        userData: {},
    });
    wrapper.isHighQuality = true;
    wrapper.vrm = new Object3D();
    return wrapper;
}

test("an avatar stands upright until it is told to lean", () => {
    const wrapper: any = new AnimatedWrapper({ isHighQuality: false }, "test", {
        userData: {},
    });
    expect(wrapper.lean).toEqual({ x: 0, z: 0 });
    wrapper.lean = tilted;
    // what the instanced avatar's shader reads
    expect(wrapper.lean).toEqual({ x: tilted.x, z: tilted.z });
    wrapper.lean = null;
    expect(wrapper.lean).toEqual({ x: 0, z: 0 });
});

test("a live skeleton turns first, then leans until its head points along up", () => {
    const wrapper = liveAvatar();
    wrapper.rotation = 0.7;
    wrapper.lean = tilted;
    const head = UP.clone().applyQuaternion(wrapper.vrm.quaternion);
    expect(head.distanceTo(tilted)).toBeLessThan(1e-6);
    const expected = new Quaternion()
        .setFromAxisAngle(UP, wrapper.rotation)
        .premultiply(new Quaternion().setFromUnitVectors(UP, tilted));
    expect(wrapper.vrm.quaternion.angleTo(expected)).toBeLessThan(1e-6);

    // a new turn keeps the lean
    wrapper.rotation = -1.2;
    expect(
        UP.clone().applyQuaternion(wrapper.vrm.quaternion).distanceTo(tilted)
    ).toBeLessThan(1e-6);

    // upright again: only the turn is left
    wrapper.lean = null;
    expect(wrapper.vrm.rotation.x).toBeCloseTo(0, 6);
    expect(wrapper.vrm.rotation.z).toBeCloseTo(0, 6);
    expect(wrapper.vrm.rotation.y).toBeCloseTo(wrapper.rotation, 6);
});
