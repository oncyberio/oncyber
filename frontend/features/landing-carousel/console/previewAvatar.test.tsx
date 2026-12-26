/** @jest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import * as THREE from "three";
import { MeshBasicNodeMaterial, MeshLambertNodeMaterial } from "three/webgpu";
import {
    createAvatar,
    type LobbyAvatar,
} from "@features/lobby/webgpu/avatarAdapter";
import { disposeAvatarGraph } from "@features/lobby/webgpu/avatarResources";
import { characters, type Outfit } from "./AvatarLooks";
import { usePreviewAvatar } from "./previewAvatar";

jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({
        userData: { walletId: "visitor", vrmUrl: "/models/pfp.vrm" },
    }),
}));
jest.mock("@features/lobby/webgpu/avatarAdapter", () => ({
    createAvatar: jest.fn(),
}));

function player(url: string) {
    const root = new THREE.Group();
    const map = new THREE.Texture();
    const material = new MeshBasicNodeMaterial({ map });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
        "position",
        new THREE.BufferAttribute(new Float32Array(1600 * 3), 3)
    );
    root.add(new THREE.SkinnedMesh(geometry, material));
    return {
        height: 1.8,
        root,
        sourceUrl: url,
        update: jest.fn(),
        playEmote: jest.fn(),
        dispose: jest.fn(() => disposeAvatarGraph(root)),
    };
}

const load = jest.mocked(createAvatar);
const wasAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
let root: ReturnType<typeof createRoot>;
let model: LobbyAvatar;
function Preview({ outfit, enabled }: { outfit?: Outfit; enabled?: boolean }) {
    model = usePreviewAvatar(outfit, enabled);
    return null;
}
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    root = createRoot(document.createElement("div"));
    load.mockReset().mockImplementation(async (url) => player(url));
});
afterEach(() => {
    act(() => root.unmount());
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = wasAct;
});

test("uses the current Regular, shirt mask and a single grounded rig", async () => {
    const outfit = { character: characters[0], shirt: 1 };
    await act(async () => root.render(<Preview outfit={outfit} />));
    expect(model.sourceUrl).toBe(outfit.character.url);
    const [body, shadow] = model.root.children as THREE.Mesh[];
    expect(body.material).toBeInstanceOf(THREE.MeshBasicMaterial);
    expect(body.geometry.getAttribute("shirt").getX(1200)).toBe(1);
    expect(shadow.material).toMatchObject({
        transparent: true,
        depthWrite: false,
    });
    expect(model.update).toHaveBeenCalledWith(0, "IDLE");
    const texture = (body.material as THREE.MeshBasicMaterial).map;
    const dispose = jest.spyOn(texture, "dispose");
    await act(async () => root.render(<Preview enabled={false} />));
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(model).toBeUndefined();
    expect(load).toHaveBeenCalledTimes(1);
});

test("the real profile rig and a delayed face texture both use WebGL materials", async () => {
    const source = player("/models/pfp.vrm");
    const skin = new MeshLambertNodeMaterial({ map: new THREE.Texture() });
    const body = source.root.children[0] as THREE.Mesh;
    body.material = skin;
    load.mockResolvedValueOnce(source);
    await act(async () => root.render(<Preview />));
    expect(model.root).toBe(source.root);
    expect(body.material).toBeInstanceOf(THREE.MeshLambertMaterial);
    expect((body.material as THREE.MeshLambertMaterial).map).toBe(skin.map);
    const map = new THREE.Texture();
    body.material = new MeshBasicNodeMaterial({ map });
    act(() => load.mock.calls[0][1].onProfileReady());
    expect(body.material).toBeInstanceOf(THREE.MeshBasicMaterial);
    expect((body.material as THREE.MeshBasicMaterial).map).toBe(map);
    expect(model.root.children).toHaveLength(2);
});

test("a failed selection never displays the loader’s fallback body", async () => {
    const fallback = player("/fallback.vrm");
    load.mockResolvedValueOnce(fallback);
    await act(async () => root.render(<Preview />));
    expect(model).toBeUndefined();
    expect(fallback.dispose).toHaveBeenCalledTimes(1);
});

test("a slow first choice never replaces a newer player", async () => {
    const first = player(characters[0].url);
    let finish: () => void;
    load.mockImplementationOnce(
        () =>
            new Promise((resolve) => {
                finish = () => resolve(first);
            })
    );
    const choose = (index: number) =>
        root.render(
            <Preview outfit={{ character: characters[index], shirt: 0 }} />
        );
    await act(async () => choose(0));
    await act(async () => choose(1));
    expect(load.mock.calls[0][1].signal.aborted).toBe(true);
    await act(async () => finish());
    expect(first.dispose).toHaveBeenCalledTimes(1);
    expect(model.sourceUrl).toBe(characters[1].url);
});
