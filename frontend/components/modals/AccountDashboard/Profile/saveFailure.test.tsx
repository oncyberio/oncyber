/** @jest-environment jsdom */
// Reproduction for glitch 3 (R6): the account dashboard's profile editor
// pushes the new name to the world (and so to other players) before the
// save, and leaves it there when the save fails. Passes while the bug exists.
import React, { act } from "react";
import { createRoot } from "react-dom/client";

const mockWorld = { current: { updatePlayer: jest.fn() } };
const mockUpdateUser = jest.fn();
const mockDispatch = jest.fn();
jest.mock("@components/_3DExhibit-v2/hooks/useWorld", () => ({
    useWorld: () => mockWorld,
}));
jest.mock("@components/_3DExhibit-v2/three/constants", () => ({
    IS_MOBILE: false,
}));
jest.mock("@components/_3DExhibit-v2/three/factory/player/constants", () => ({
    UPDATE_AVATAR: "UPDATE_AVATAR",
    UPDATE_USERNAME: "UPDATE_USERNAME",
}));
jest.mock("@components/_3DExhibit-v2/utils/avatar", () => ({
    formatAvatar: jest.fn(async (u) => u.avatar),
}));
jest.mock("@components/context/I18nContext", () => ({
    useCyberTranslation: () => ({ t: (s) => (Array.isArray(s) ? s[0] : s) }),
}));
jest.mock("@components/context/UserContext", () => ({
    UPDATE_USER_DATA: "UPDATE_USER_DATA",
    UserContext: require("react").createContext({}),
}));
const mockAssets = jest.fn();
jest.mock("@components/hooks/useAssets", () => ({
    useAssets: (...args) => mockAssets(...args),
}));
jest.mock("@components/hooks/useEventCallback", () => ({
    useEventCallback: (fn) => fn,
}));
jest.mock("@components/modals/Profile/UploaderAvatar", () => ({
    __esModule: true,
    default: ({ renderPicker, onImageReady }) =>
        renderPicker?.(() => onImageReady("/new-photo.jpg"), false) ?? null,
}));
jest.mock("@components/CloudinaryNextImage", () => ({
    LegacyCloudinaryNextImage: () => null,
    CloudinaryNextImage: () => null,
}));
jest.mock("@ui/components/IconImg", () => ({
    __esModule: true,
    default: () => null,
}));
// The save button's onClick returns handleProfileChange()'s promise; keep
// it so a rejection the component does not catch can be observed here.
const mockClicks: { error?: any }[] = [];
jest.mock("@ui/components/NButton", () => ({
    NButton: ({ children, onClick, ...rest }) =>
        require("react").createElement(
            "button",
            {
                "data-cy": rest["data-cy"],
                onClick: (e) => {
                    const click: any = {};
                    mockClicks.push(click);
                    const result = onClick(e);
                    if (result && result.catch)
                        result.catch((error) => (click.error = error));
                },
            },
            children
        ),
}));
jest.mock("@ui/components/Input", () => ({
    __esModule: true,
    default: (p) =>
        require("react").createElement("input", {
            value: p.value,
            onChange: p.onChange,
            "data-cy": p["data-cy"],
        }),
}));
jest.mock("@components/forms/Input", () => ({
    Input: (p) =>
        require("react").createElement("input", {
            value: p.value,
            onChange: p.onChange,
            "data-cy": "username",
        }),
}));
jest.mock("@components/forms/LinkStatus", () => ({ LinkStatus: () => null }));
jest.mock("@ui/components/Input/styles", () => ({ StyledWrapper: "div" }));
jest.mock("@utils/analytics", () => ({
    amplitude_logAnalyticsEvent: jest.fn(),
}));
jest.mock("@utils/saveToDb", () => ({
    updateUser: (...a) => mockUpdateUser(...a),
}));
jest.mock("next/router", () => ({
    useRouter: () => ({ asPath: "/spaces/w" }),
}));
jest.mock(
    "@components/modals/AccountDashboard/LinkAccount/LinkedAccountSelector",
    () => ({ __esModule: true, default: () => null })
);

import Profile from "./index";
import { UserContext } from "@components/context/UserContext";

let container: HTMLDivElement, root: ReturnType<typeof createRoot>;
const account = {
    user: { id: "u1" },
    token: "t",
    userData: { username: "oldname", avatar: "a.png" },
    dispatch: mockDispatch,
    defaultWallet: "0x1",
    linkedWallets: [],
};
function setInput(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(el),
        "value"
    ).set;
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
}
beforeEach(async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks();
    mockAssets.mockReset();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () =>
        root.render(
            <UserContext.Provider value={account as any}>
                <Profile />
            </UserContext.Provider>
        )
    );
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

async function saveAs(name: string) {
    const input = container.querySelector<HTMLInputElement>(
        '[data-cy="username"]'
    );
    await act(async () => setInput(input, name));
    const save = container.querySelector<HTMLButtonElement>(
        '[data-cy="edit-profile-save"]'
    );
    await act(async () => {
        save.click();
        for (let i = 0; i < 20; i++) await Promise.resolve();
    });
}

test("FIXED: a refused save leaves the avatar alone and shows why", async () => {
    mockUpdateUser.mockResolvedValue({
        success: false,
        message: "Username already taken",
    });
    await saveAs("newname");
    expect(mockUpdateUser).toHaveBeenCalledTimes(1);
    expect(mockWorld.current.updatePlayer).not.toHaveBeenCalled();
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Username already taken");
});

test("FIXED: a save that throws leaves the avatar alone, says so, and frees the button", async () => {
    mockUpdateUser.mockRejectedValue(new TypeError("Failed to fetch"));
    jest.spyOn(console, "error").mockImplementation(() => {});
    await saveAs("newname");
    expect(mockClicks.at(-1).error).toBeUndefined();
    expect(mockWorld.current.updatePlayer).not.toHaveBeenCalled();
    expect(container.textContent).toContain("PROFILE_NOT_SAVED");
    const save = container.querySelector('[data-cy="edit-profile-save"]');
    expect(save.textContent).toBe("SAVE");
});

test("FIXED: a successful save then shows the new name in the world", async () => {
    mockUpdateUser.mockResolvedValue({ success: true });
    await saveAs("newname");
    expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({ type: "UPDATE_USER_DATA" })
    );
    expect(mockWorld.current.updatePlayer).toHaveBeenCalledTimes(1);
    expect(mockWorld.current.updatePlayer).toHaveBeenCalledWith({
        type: "UPDATE_USERNAME",
        payload: "newname",
    });
    expect(mockUpdateUser.mock.invocationCallOrder[0]).toBeLessThan(
        mockWorld.current.updatePlayer.mock.invocationCallOrder[0]
    );
});

async function inlineEditor(wallets: string[] = []) {
    mockAssets.mockClear();
    const done = jest.fn();
    await act(async () =>
        root.render(
            <UserContext.Provider
                value={{ ...account, linkedWallets: wallets } as any}
            >
                <Profile guestLabel="NoName #0192" onDone={done} />
            </UserContext.Provider>
        )
    );
    const inputs = container.querySelectorAll<
        HTMLInputElement | HTMLTextAreaElement
    >("form input, form textarea");
    const save = () =>
        act(async () =>
            container
                .querySelector<HTMLButtonElement>('button[type="submit"]')
                .click()
        );
    return { done, inputs, save };
}
test("the inline editor shows a ticket without renaming an account on a bio-only edit", async () => {
    const { inputs, done, save } = await inlineEditor();
    expect(inputs[0].value).toBe("");
    expect(inputs[0].placeholder).toBe("NoName #0192");
    expect(document.activeElement).toBe(inputs[0]);
    mockUpdateUser.mockResolvedValue({ success: true });
    await act(async () => setInput(inputs[1], "just a visitor"));
    await save();
    expect(mockUpdateUser).toHaveBeenCalledWith(
        "t",
        { description: "just a visitor" },
        "u1"
    );
    expect(done).toHaveBeenCalledTimes(1);
    expect(mockWorld.current.updatePlayer).not.toHaveBeenCalled();
});
test("inline editing stays open through invalid and taken names and saves the accepted name once", async () => {
    const { inputs, done, save } = await inlineEditor();
    await act(async () => setInput(inputs[0], "bad name"));
    await save();
    expect(mockUpdateUser).not.toHaveBeenCalled();
    mockUpdateUser
        .mockResolvedValueOnce({ success: false, message: "Already in use" })
        .mockResolvedValueOnce({ success: true });
    await act(async () => setInput(inputs[0], "taken"));
    await save();
    expect(container.textContent).toContain("Already in use");
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(done).not.toHaveBeenCalled();
    await act(async () => setInput(inputs[0], "@New_Name"));
    await save();
    expect(mockUpdateUser).toHaveBeenLastCalledWith(
        "t",
        { username: "new_name" },
        "u1"
    );
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledTimes(1);
});

test("the sidebar defers collection reads and saves the selected NFT only when submitted", async () => {
    const wallets = [account.defaultWallet, "0x2"];
    mockAssets.mockImplementation((address, repo, _, enabled) =>
        enabled && repo === "default"
            ? {
                  state: "LoadingSuccess",
                  data: {
                      assets: Array.from({ length: 10 }, (_, i) => ({
                          image_preview_url: `/${address}-${i}.png`,
                          contract_address: "collection",
                          token_id: String(i),
                          name: `Piece ${i}`,
                      })),
                  },
              }
            : null
    );
    const { save, done } = await inlineEditor(wallets);
    const choose = container.querySelector<HTMLButtonElement>(
        ".choices .disclosure"
    );
    expect(choose.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector("select")).toBeNull();
    expect(mockAssets.mock.calls.every((call) => !call[3])).toBe(true);
    const pictures = () =>
        container.querySelectorAll<HTMLButtonElement>("button[aria-pressed]");
    act(() => choose.click());
    expect(pictures()).toHaveLength(8);
    const wallet = container.querySelector("select");
    act(() => {
        wallet.value = wallets[1];
        wallet.dispatchEvent(new Event("change", { bubbles: true }));
    });
    act(() =>
        container
            .querySelector<HTMLButtonElement>(".collection .disclosure")
            .click()
    );
    expect(pictures()).toHaveLength(10);
    act(() => pictures()[9].click());
    expect(pictures()[9].getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector(".photo img").getAttribute("src")).toBe(
        "/0x2-9.png"
    );
    act(() => choose.click());
    expect(pictures()).toHaveLength(0);
    expect(mockUpdateUser).not.toHaveBeenCalled();
    mockUpdateUser.mockResolvedValue({ success: true });
    await save();
    expect(mockUpdateUser).toHaveBeenCalledWith(
        "t",
        {
            avatar: "/0x2-9.png",
            avatarContractAddress: "collection",
            avatarTokenId: "9",
        },
        "u1"
    );
    expect(done).toHaveBeenCalledTimes(1);
});

test("cancel discards the draft and a user without a wallet sees no collection chooser", async () => {
    const { done, inputs } = await inlineEditor();
    expect(container.querySelector(".choices .disclosure")).toBeNull();
    act(() => setInput(inputs[1], "unsaved"));
    act(() =>
        container
            .querySelector<HTMLButtonElement>("form button[type=button]")
            .click()
    );
    expect(done).toHaveBeenCalledTimes(1);
    expect(mockUpdateUser).not.toHaveBeenCalled();
});

test("the same portrait previews a photo upload until Save commits it", async () => {
    const { save } = await inlineEditor();
    const preview = () =>
        container.querySelector(".photo img").getAttribute("src");
    expect(preview()).toBe("a.png");
    act(() =>
        container.querySelector<HTMLButtonElement>(".choices button").click()
    );
    expect(preview()).toBe("/new-photo.jpg");
    expect(mockUpdateUser).not.toHaveBeenCalled();
    mockUpdateUser.mockResolvedValue({ success: true });
    await save();
    expect(mockUpdateUser).toHaveBeenCalledWith(
        "t",
        {
            avatar: "/new-photo.jpg",
            avatarContractAddress: "0xnotanaddress",
            avatarTokenId: 1,
        },
        "u1"
    );
});
