/**
 * @jest-environment jsdom
 *
 * A click on a name tag in a space: whose tag it was, and when it is not a
 * pick at all. The tags themselves (where they are drawn) are tested in
 * features/name-tags.
 */
const mockPick = jest.fn();

jest.mock(
    "@3factory/atlas/constants",
    () => ({
        ATLAS_EVENTS: { BLOCK_DATA: "data", REMOVE_BLOCK: "remove" },
    }),
    { virtual: true }
);
jest.mock("./wrapper.js", () => ({ __esModule: true, default: class {} }));
jest.mock(
    "@3emitter",
    () => ({
        __esModule: true,
        default: { on: jest.fn(), off: jest.fn() },
    }),
    { virtual: true }
);
jest.mock(
    "@3events",
    () => ({
        __esModule: true,
        default: { DUSK_UPDATE: "dusk" },
    }),
    { virtual: true }
);
jest.mock(
    "@3factory/player",
    () => ({
        __esModule: true,
        default: { main: { userData: { username: "Guest #12" } } },
    }),
    { virtual: true }
);
jest.mock(
    "@3abstract/pipelinemesh",
    () => ({
        __esModule: true,
        default: class {},
    }),
    { virtual: true }
);
jest.mock(
    "@3camera",
    () => ({
        __esModule: true,
        default: {
            current: {
                getWorldPosition: (target: any) => target.set(0, 0, 0),
            },
        },
    }),
    { virtual: true }
);
jest.mock("@3renderer", () => ({ __esModule: true, default: {} }), {
    virtual: true,
});
jest.mock(
    "@3constants",
    () => ({
        APP_STATES: {},
        CANVAS: { clientWidth: 800, clientHeight: 400 },
        CURRENT_STATE: "space",
        EDIT_MODE: false,
        IS_TOUCH: false,
        IS_VR: false,
        LOD_VRM_VISIBILITY: 50,
    }),
    { virtual: true }
);
jest.mock("../constants.js", () => ({ DEFAULT_PLAYER_AVATAR_PICTURE: "" }));
jest.mock("@features/name-tags/nameTags", () => ({
    createNameTags: () => ({
        count: 2,
        mesh: {},
        pick: mockPick,
        dispose: jest.fn(),
    }),
}));

import InstanceUserName from "./index";
import { NAME_TAG_PICKED } from "../../../events/clickClaims";

const Players = jest.requireMock("@3factory/player").default;
const other = {
    sessionId: "s2",
    userId: "u2",
    userData: { username: "mila", walletId: "0x1", avatar: "m.png" },
};
const click = { normalized: { x: 0, y: -0.5 } };
const picked = jest.fn();
let tags: any;

beforeEach(() => {
    mockPick.mockReset();
    picked.mockReset();
    window.addEventListener(NAME_TAG_PICKED, picked);
    tags = new (InstanceUserName as any)({ on: jest.fn() });
    tags.shown = [{ player: Players.main }, { player: other }];
});

afterEach(() => {
    window.removeEventListener(NAME_TAG_PICKED, picked);
    tags.stopClaiming();
});

test("a click on a tag tells the page whose it was", () => {
    mockPick.mockReturnValue("s2");
    expect(tags.onClick(click)).toBe(true);
    expect(mockPick.mock.calls[0].slice(1, 5)).toEqual([400, 100, 800, 400]);
    expect(picked.mock.calls[0][0].detail).toEqual({
        sessionId: "s2",
        userId: "u2",
        self: false,
        userData: { username: "mila", walletId: "0x1", avatar: "m.png" },
    });
});

test("a press only asks whether a tag is there", () => {
    mockPick.mockReturnValue("self");
    expect(tags.onClick(click, true)).toBe(true);
    expect(picked).not.toHaveBeenCalled();
    mockPick.mockReturnValue(null);
    expect(tags.onClick(click, true)).toBe(false);
});

test("a click while the mouse looks around picks nobody", () => {
    mockPick.mockReturnValue("s2");
    Object.defineProperty(document, "pointerLockElement", {
        configurable: true,
        value: document.body,
    });
    expect(tags.onClick(click)).toBe(false);
    delete (document as any).pointerLockElement;
    expect(picked).not.toHaveBeenCalled();
});

test("a character of the world is nobody's profile", () => {
    tags.shown = [{ player: { ...other, isDummy: true } }];
    // The tag itself is asked whether it counts.
    mockPick.mockImplementation((...args) =>
        args[6]({ id: "s2", x: 0, y: 0, z: -2 }) ? "s2" : null
    );
    expect(tags.onClick(click)).toBe(false);
    expect(picked).not.toHaveBeenCalled();
});
