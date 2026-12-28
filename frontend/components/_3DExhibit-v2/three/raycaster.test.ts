import {
    BoxGeometry,
    Mesh,
    MeshBasicMaterial,
    Object3D,
    PerspectiveCamera,
    Vector3,
} from "three";

const mockView = { firstPerson: false };
const mockCamera: { current: PerspectiveCamera; worldDirection: Vector3 } = {
    current: null,
    worldDirection: null,
};
const mockPlayers: { main: Object3D | null } = { main: null };

jest.mock(
    "@3constants",
    () => ({
        EDIT_MODE: false,
        IS_TOUCH: false,
        IS_VR: false,
        get IS_FIRST_PERSON() {
            return mockView.firstPerson;
        },
    }),
    { virtual: true }
);
jest.mock("@3emitter", () => ({ on_prior: jest.fn(), off: jest.fn() }), {
    virtual: true,
});
jest.mock("@3events", () => ({}), { virtual: true });
jest.mock("@3camera", () => mockCamera, { virtual: true });
jest.mock("@3factory/player", () => mockPlayers, { virtual: true });
jest.mock("./factory/abstract/spacecomponent", () => ({
    SpaceComponent: class {},
}));

// After the stand-ins above exist: the module reads them as it loads.
const Raycaster = require("./raycaster").default;

/** Something 3 m in front of the camera that shows what looks at it. */
function sign() {
    const mesh = new Mesh(new BoxGeometry(2, 2, 0.1), new MeshBasicMaterial());
    mesh.position.set(0, 0, -3);
    mesh.updateMatrixWorld(true);
    const item = { maxLookatDistance: () => 10, raycastCallBack: jest.fn() };
    mesh.userData.spaceItem = item;
    return { mesh, item };
}

/** The look check runs on every third frame. */
const frames = (count = 3) => {
    for (let i = 0; i < count; i++)
        Raycaster.update(Raycaster.TYPES.CAMERA_RAYCAST);
};

beforeEach(() => {
    mockView.firstPerson = false;
    mockCamera.current = new PerspectiveCamera();
    mockCamera.worldDirection = new Vector3(0, 0, -1);
    mockPlayers.main = null;
    Raycaster.active = true;
    Raycaster.lookedAtItem = null;
    for (const type of ["ARTWORKS", "PORTALS", "LABEL"])
        Raycaster.register([], Raycaster.TYPES[type]);
});

test("a frame drawn before the visitor's figure exists looks at nothing", () => {
    const { mesh, item } = sign();
    Raycaster.register(mesh, Raycaster.TYPES.LABEL);

    expect(() => frames()).not.toThrow();
    expect(Raycaster.lookedAtItem).toBeNull();

    mockPlayers.main = new Object3D();
    frames();
    expect(Raycaster.lookedAtItem).toBe(item);
    expect(item.raycastCallBack).toHaveBeenCalledWith(
        expect.objectContaining({ active: true })
    );
});

test("in first person the look needs no figure", () => {
    const { mesh, item } = sign();
    mockView.firstPerson = true;
    Raycaster.register(mesh, Raycaster.TYPES.LABEL);

    frames();
    expect(Raycaster.lookedAtItem).toBe(item);
});

test("a closed space's label is not looked at or pointed at in the next one", () => {
    const { mesh } = sign();
    mockPlayers.main = new Object3D();
    Raycaster.register(mesh, Raycaster.TYPES.LABEL);
    Raycaster.unregisterAll(Raycaster.TYPES.LABEL);

    frames();
    expect(Raycaster.lookedAtItem).toBeNull();

    Raycaster.mousevec.set(0, 0);
    Raycaster.pointerHasMoved = true;
    expect(() => Raycaster.update()).not.toThrow();
    expect(Raycaster.currentSpaceItem ?? null).toBeNull();
});
