/** @jest-environment jsdom */
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import {
    UserContext,
    type UserContextState,
} from "@components/context/UserContext";
import { readTravelAvatar, rememberTravelAvatar } from "@utils/travelAvatar";
import { updateUser } from "@utils/saveToDb";
import { characters, restoreOutfit, shirts } from "./AvatarLooks";
import { createAvatarRenderer } from "./AvatarRenderer";
import AvatarStage from "./AvatarStage";

jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({}),
    UPDATE_USER_DATA: "UPDATE_USER_DATA",
}));
jest.mock("@utils/saveToDb", () => ({ updateUser: jest.fn() }));
jest.mock("./AvatarRenderer", () => ({ createAvatarRenderer: jest.fn() }));

const preview = {
    aim: jest.fn(),
    turn: jest.fn(),
    change: jest.fn(),
    paint: jest.fn(),
    dispose: jest.fn(),
};
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const account = {
    user: { id: "player" },
    isSignedIn: true,
    token: "test",
    dispatch: jest.fn(),
    userData: {
        walletId: "player",
        settings: { vrm: "regulars-orbit", avatar_size: 1.25 },
    },
};
const portrait = jest.fn();
const message = jest.fn();

function Home() {
    const [editing, setEditing] = useState(false);
    return (
        <AvatarStage
            editing={editing}
            onEditingChange={setEditing}
            onPortraitChange={portrait}
            onMessage={message}
        />
    );
}

async function mount(
    visitor: Partial<UserContextState> = { dispatch: jest.fn() }
) {
    await act(async () => {
        root.render(
            <UserContext.Provider value={visitor as UserContextState}>
                <Home />
            </UserContext.Provider>
        );
    });
}
const button = (name: string) =>
    host.querySelector<HTMLButtonElement>('button[aria-label="' + name + '"]');
function click(name: string) {
    act(() => button(name).click());
}
function press(key: string, shiftKey = false) {
    act(() => {
        document.activeElement.dispatchEvent(
            new KeyboardEvent("keydown", {
                key,
                shiftKey,
                bubbles: true,
                cancelable: true,
            })
        );
    });
}

beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks();
    jest.mocked(createAvatarRenderer).mockImplementation((_, ready) => {
        ready(true);
        return preview;
    });
    jest.mocked(updateUser).mockResolvedValue({ success: true });
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
});

afterEach(() => {
    act(() => root.unmount());
    host.remove();
    localStorage.clear();
    sessionStorage.clear();
});

test("arrow and controller previews are temporary and Escape restores the account look", async () => {
    await mount(account);
    click("Customize avatar");
    expect(document.activeElement).toBe(button("Orbit"));
    press("ArrowRight");
    expect(preview.change).toHaveBeenLastCalledWith(characters[2]);
    press("Enter");
    expect(document.activeElement).toBe(button("Original"));
    press("ArrowLeft");
    expect(preview.paint).toHaveBeenLastCalledWith(shirts[6].paint);
    press("q");
    expect(preview.turn).toHaveBeenLastCalledWith(-Math.PI / 4);
    press("Escape");
    expect(preview.change).toHaveBeenLastCalledWith(characters[1]);
    expect(preview.paint).toHaveBeenLastCalledWith("");
    expect(document.activeElement).toBe(button("Customize avatar"));
    expect(updateUser).not.toHaveBeenCalled();
    expect(account.dispatch).not.toHaveBeenCalled();
    expect(localStorage.length + sessionStorage.length).toBe(0);
});

test("save carries the character to worlds, keeps dye local and preserves other settings", async () => {
    await mount(account);
    click("Customize avatar");
    click("Haze");
    click("Rose");
    click("Turn right");
    expect(preview.turn).toHaveBeenLastCalledWith(Math.PI / 4);
    await act(async () => button("Save avatar").click());
    expect(portrait).toHaveBeenLastCalledWith(characters[2].image);
    expect(readTravelAvatar(account.userData)?.id).toBe(characters[2].id);
    const payload = { settings: { vrm: characters[2].id, avatar_size: 1.25 } };
    expect(account.dispatch).toHaveBeenCalledWith({
        type: "UPDATE_USER_DATA",
        payload,
    });
    expect(updateUser).toHaveBeenCalledWith(
        account.token,
        payload,
        account.user.id
    );
    expect(restoreOutfit(account)).toEqual({
        character: characters[2],
        shirt: 3,
    });
    expect(
        restoreOutfit({
            ...account,
            user: { id: "another" },
            userData: { walletId: "another" },
        })
    ).toEqual({ character: characters[0], shirt: 0 });
});

test("guest controls wrap and Enter advances from character through shirt to save", async () => {
    await mount();
    click("Customize avatar");
    press("Tab", true);
    expect(document.activeElement).toBe(button("Turn right"));
    press("Tab");
    press("ArrowRight");
    press("Enter");
    press("ArrowRight");
    press("Enter");
    expect(document.activeElement).toBe(button("Save avatar"));
    press("Enter");
    expect(updateUser).not.toHaveBeenCalled();
    sessionStorage.clear();
    expect(
        restoreOutfit({ ...account, isSignedIn: false, userData: null })
    ).toEqual({ character: characters[1], shirt: 1 });
    expect(readTravelAvatar(null)?.id).toBe(characters[1].id);
});

test("no WebGL still offers character portraits and respects a newer tab choice", async () => {
    jest.mocked(createAvatarRenderer).mockReturnValue(null);
    rememberTravelAvatar(account.userData, characters[6]);
    await mount(account);
    click("Customize avatar");
    expect(document.activeElement).toBe(button("Luna"));
    expect(button("Rose")).toBeNull();
    expect(button("Turn left")).toBeNull();
    click("Tide");
    expect(host.querySelector("img").getAttribute("src")).toBe(
        characters[4].image
    );
    press("Escape");
    expect(host.querySelector("img").getAttribute("src")).toBe(
        characters[6].image
    );
});

test("a refused profile write keeps the tab choice and tells the visitor", async () => {
    jest.mocked(updateUser).mockResolvedValue({ success: false });
    await mount(account);
    click("Customize avatar");
    click("Lime");
    await act(async () => button("Save avatar").click());
    expect(message).toHaveBeenLastCalledWith(
        expect.stringContaining("Couldn’t save")
    );
    expect(readTravelAvatar(account.userData)?.id).toBe(characters[7].id);
});

test("storage denied still allows a temporary outfit", async () => {
    await mount();
    const write = jest
        .spyOn(Storage.prototype, "setItem")
        .mockImplementation(() => {
            throw new Error("Storage disabled");
        });
    try {
        click("Customize avatar");
        click("Tide");
        click("Mint");
        click("Save avatar");
        expect(message).toHaveBeenCalledWith("Avatar changed for this visit");
        click("Customize avatar");
        expect(document.activeElement).toBe(button("Tide"));
        expect(button("Mint").getAttribute("aria-pressed")).toBe("true");
    } finally {
        write.mockRestore();
    }
});
