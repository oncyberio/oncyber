/** @jest-environment jsdom */
import { Group } from "three";
import { createPartyRenderer } from "./PartyRenderer";
import { createAvatar } from "@features/lobby/webgpu/avatarAdapter";
import { characters } from "./AvatarLooks";

jest.mock("@features/lobby/webgpu/avatarAdapter", () => ({
    createAvatar: jest.fn(),
}));
jest.mock("three/webgpu", () => ({
    ...jest.requireActual("three"),
    WebGPURenderer: jest.fn(() => ({
        init: async () => undefined,
        render: jest.fn(),
        setSize: jest.fn(),
        dispose: jest.fn(),
    })),
}));

test("keeps the remaining actor when a member leaves during loading and disposes late arrivals", async () => {
    const globals = globalThis as any;
    const { ResizeObserver, WebGL2RenderingContext } = globals;
    globals.ResizeObserver = class {
        observe() {}
        disconnect() {}
    };
    globals.WebGL2RenderingContext = class {};
    const row = document.createElement("div");
    const first = document.createElement("div");
    const second = document.createElement("div");
    const canvas = document.createElement("canvas");
    row.append(first, second, canvas);
    Object.defineProperties(row, {
        clientWidth: { value: 400 },
        clientHeight: { value: 500 },
    });
    const avatar = () => ({
        root: new Group(),
        dispose: jest.fn(),
        update: jest.fn(),
    });
    const actor = avatar(),
        late = avatar();
    let arrive: () => void;
    const load = createAvatar as jest.Mock;
    load.mockResolvedValueOnce(actor).mockImplementationOnce(
        () =>
            new Promise((resolve) => {
                arrive = () => resolve(late);
            })
    );
    const alex = { id: "alex", model: characters[1] };
    const sam = { id: "sam", model: characters[2] };
    const stage = createPartyRenderer(canvas);
    try {
        stage.update([alex, sam], false);
        await Promise.resolve();
        expect(first.dataset.partyLive).toBe("true");
        expect(second.dataset.partyLive).toBeUndefined();
        const x = actor.root.position.x;
        expect(x).toBeLessThan(0);
        second.remove();
        stage.update([alex], false);
        expect(actor.root.position.x).toBe(0);
        expect(load).toHaveBeenCalledTimes(2);
        expect(load.mock.calls[1][1].signal.aborted).toBe(true);
        arrive();
        await Promise.resolve();
        expect(late.dispose).toHaveBeenCalledTimes(1);
        expect(actor.dispose).not.toHaveBeenCalled();
        expect(first.dataset.partyLive).toBe("true");
    } finally {
        stage.dispose();
        globals.WebGL2RenderingContext = WebGL2RenderingContext;
        globals.ResizeObserver = ResizeObserver;
    }
    expect(actor.dispose).toHaveBeenCalledTimes(1);
    expect(first.dataset.partyLive).toBeUndefined();
});
