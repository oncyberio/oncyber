/** @jest-environment jsdom */
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import {
    UserContext,
    type UserContextState,
} from "@components/context/UserContext";
import { readTravelAvatar, rememberTravelAvatar } from "@utils/travelAvatar";
import { updateUser } from "@utils/saveToDb";
import {
    avatarStill,
    characters,
    restoreOutfit,
    shirts,
    stageDefault,
} from "./AvatarLooks";
import type { PartyPerson } from "@features/party/partyLine";
import { createAvatarRenderer } from "./AvatarRenderer";
import { requestGameFigure } from "./gameFigure";
import AvatarStage from "./AvatarStage";
import { phoneHome } from "./display";
import { createPartyRenderer } from "./PartyRenderer";
import { partyStage } from "./partyStage";

jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({}),
    UPDATE_USER_DATA: "UPDATE_USER_DATA",
}));
jest.mock("@utils/saveToDb", () => ({ updateUser: jest.fn() }));
jest.mock("./AvatarRenderer", () => ({ createAvatarRenderer: jest.fn() }));
jest.mock("./PartyRenderer", () => ({
    createPartyRenderer: jest.fn(() => ({
        update: jest.fn(),
        dispose: jest.fn(),
    })),
}));

const mockProfile = {
    load: jest.fn(),
    present: jest.fn(),
    dispose: jest.fn(),
};
jest.mock("./ProfilePreview", () => ({
    createProfilePreview: () => mockProfile,
}));

const preview = {
    builder: jest.fn(),
    gameFocus: jest.fn(),
    setBrief: jest.fn(),
    setCovered: jest.fn(),
    software: false,
    aim: jest.fn(),
    turn: jest.fn(),
    turnToLobby: jest.fn(),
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
const onOutfitChange = jest.fn();
const message = jest.fn();
const editProfile = jest.fn();

function Home({
    turning = false,
    paused = false,
    gameFocus = false,
}: {
    turning?: boolean;
    paused?: boolean;
    gameFocus?: boolean;
}) {
    const [editing, setEditing] = useState(false);
    return (
        <AvatarStage
            editing={editing}
            turning={turning}
            paused={paused}
            gameFocus={gameFocus}
            onOutfitChange={onOutfitChange}
            onEditingChange={setEditing}
            onEditProfile={editProfile}
            onPortraitChange={portrait}
            onMessage={message}
        />
    );
}

async function mount(
    visitor: Partial<UserContextState> = { dispatch: jest.fn() },
    turning = false,
    paused = false,
    gameFocus = false
) {
    await act(async () => {
        root.render(
            <UserContext.Provider value={visitor as UserContextState}>
                <Home turning={turning} paused={paused} gameFocus={gameFocus} />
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
    jest.mocked(createAvatarRenderer).mockImplementation((_, visible) => {
        preview.change.mockImplementation(({ id }) => visible(id));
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

test("a save confirmation lives on the local avatar stage and stays out of the editor and departures", async () => {
    const show = async (editing = false, turning = false) => {
        await act(async () =>
            root.render(
                <UserContext.Provider
                    value={account as unknown as UserContextState}
                >
                    <AvatarStage
                        editing={editing}
                        turning={turning}
                        onEditingChange={jest.fn()}
                        confirmation="Avatar saved"
                    />
                </UserContext.Provider>
            )
        );
    };
    await show();
    const badge = () => host.querySelector(".avatar-saved");
    expect(badge()?.textContent).toBe("Avatar saved");
    expect(badge()?.getAttribute("role")).toBe("status");
    expect(badge()?.querySelector("svg")).toBeTruthy();
    expect(badge()?.parentElement).toBe(
        host.querySelector("[data-party-count]")
    );
    await show(true);
    expect(badge()).toBeNull();
    await show(false, true);
    expect(badge()).toBeNull();
});

test("server markup already contains a full-body render before hydration", () => {
    const { renderToStaticMarkup } = require("react-dom/server.node");
    const html = renderToStaticMarkup(
        <UserContext.Provider value={account as unknown as UserContextState}>
            <Home />
        </UserContext.Provider>
    );
    expect(html).toContain('src="/console-home/avatars/orbit.webp"');
    expect(html).not.toContain('src="/models/regulars/orbit.webp"');
    expect(createAvatarRenderer).not.toHaveBeenCalled();
});

test("the default preview waits for idle, while customization starts it immediately", async () => {
    const idle = window.requestIdleCallback;
    const cancel = window.cancelIdleCallback;
    window.requestIdleCallback = jest.fn(() => 71);
    window.cancelIdleCallback = jest.fn();
    try {
        await mount();
        expect(createAvatarRenderer).not.toHaveBeenCalled();
        expect(window.requestIdleCallback).toHaveBeenCalledTimes(1);
        await act(async () => button("Customize avatar").click());
        expect(window.cancelIdleCallback).toHaveBeenCalledWith(71);
        expect(createAvatarRenderer).toHaveBeenCalledTimes(1);
        expect(preview.change).toHaveBeenCalledWith(stageDefault);
        expect(button("Rose")).toBeTruthy();
    } finally {
        window.requestIdleCallback = idle;
        window.cancelIdleCallback = cancel;
    }
});

test.each([{ saveData: true }, { effectiveType: "3g" }])(
    "an explicit Play can animate on %p, returning to a still on cancel",
    async (connection) => {
        const previous = Object.getOwnPropertyDescriptor(
            navigator,
            "connection"
        );
        Object.defineProperty(navigator, "connection", {
            configurable: true,
            value: connection,
        });
        try {
            await mount();
            expect(createAvatarRenderer).not.toHaveBeenCalled();
            const canvas = host.querySelector<HTMLCanvasElement>(
                "[data-console-figure] canvas"
            );
            const controller = new AbortController();
            await act(async () => {
                canvas.dispatchEvent(
                    new CustomEvent(requestGameFigure, {
                        detail: controller.signal,
                    })
                );
            });
            expect(preview.change).toHaveBeenCalledWith(stageDefault);
            expect(preview.setCovered).toHaveBeenLastCalledWith(false);
            expect(canvas.style.opacity).toBe("1");
            act(() => controller.abort());
            expect(canvas.style.opacity).toBe("0");
            expect(preview.setCovered).toHaveBeenLastCalledWith(true);
        } finally {
            if (previous)
                Object.defineProperty(navigator, "connection", previous);
            else Reflect.deleteProperty(navigator, "connection");
        }
    }
);

test("Save-Data keeps both poses lightweight, with a live editor on demand", async () => {
    const previous = Object.getOwnPropertyDescriptor(navigator, "connection");
    Object.defineProperty(navigator, "connection", {
        configurable: true,
        value: { saveData: true },
    });
    try {
        await mount();
        expect(createAvatarRenderer).not.toHaveBeenCalled();
        await mount(undefined, true);
        expect(host.querySelector("img").getAttribute("src")).toBe(
            avatarStill(characters[0], true)
        );
        expect(createAvatarRenderer).not.toHaveBeenCalled();
        await mount();
        await act(async () => button("Customize avatar").click());
        expect(createAvatarRenderer).toHaveBeenCalledTimes(1);
        click("Rose");
        click("Save avatar");
        expect(preview.setCovered).toHaveBeenLastCalledWith(true);
        expect(host.querySelector("img")).toBeNull();
    } finally {
        if (previous) Object.defineProperty(navigator, "connection", previous);
        else Reflect.deleteProperty(navigator, "connection");
    }
});

test.each([true, false])(
    "phones use 3D for browsing only when accelerated (GPU available: %s)",
    async (gpu) => {
        const previous = window.matchMedia;
        const context = window.WebGL2RenderingContext;
        window.matchMedia = jest.fn(
            (q: string) => ({ matches: q === phoneHome } as MediaQueryList)
        );
        window.WebGL2RenderingContext = jest.fn() as any;
        try {
            jest.mocked(createAvatarRenderer).mockImplementationOnce(
                (_, visible) => {
                    preview.change.mockImplementation(({ id }) => visible(id));
                    return { ...preview, software: !gpu };
                }
            );
            await mount();
            expect(createAvatarRenderer).toHaveBeenCalledTimes(1);
            expect(preview.change).toHaveBeenCalledTimes(gpu ? 1 : 0);
            if (!gpu) {
                expect(host.querySelector("img").getAttribute("src")).toBe(
                    avatarStill(characters[0])
                );
                click("Customize avatar");
            }
            expect(preview.change).toHaveBeenCalledTimes(1);
            expect(
                host.querySelector("[data-console-figure=live]")
            ).toBeTruthy();
        } finally {
            window.matchMedia = previous;
            window.WebGL2RenderingContext = context;
        }
    }
);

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
    expect(document.activeElement.hasAttribute("data-pad-plain")).toBe(true);
    expect(updateUser).not.toHaveBeenCalled();
    expect(account.dispatch).not.toHaveBeenCalled();
    expect(localStorage.length + sessionStorage.length).toBe(0);
});

test("save carries the colored model to worlds and stores the outfit alongside existing settings", async () => {
    await mount(account);
    click("Customize avatar");
    click("Haze");
    click("Rose");
    click("Turn right");
    expect(preview.turn).toHaveBeenLastCalledWith(Math.PI / 4);
    await act(async () => button("Save avatar").click());
    expect(portrait).toHaveBeenLastCalledWith(characters[2].image);
    expect(readTravelAvatar(account.userData)?.id).toBe(characters[2].id);
    expect(readTravelAvatar(account.userData)?.url).toContain(
        "/models/regulars/shirts/3/haze.vrm"
    );
    expect(message).toHaveBeenLastCalledWith("Avatar saved", "saved");
    const payload = {
        settings: {
            vrm: characters[2].id,
            avatar_size: 1.25,
            vrmShirt: { id: characters[2].id, color: 3 },
        },
    };
    expect(account.dispatch).toHaveBeenCalledWith({
        type: "UPDATE_USER_DATA",
        payload,
    });
    expect(updateUser).toHaveBeenCalledWith(
        account.token,
        payload,
        account.user.id
    );
    sessionStorage.clear();
    localStorage.clear();
    const onAnotherDevice = {
        ...account,
        userData: { ...account.userData, ...payload },
    };
    expect(restoreOutfit(onAnotherDevice)).toEqual({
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
    expect(message).toHaveBeenCalledWith("Avatar saved", "saved");
    sessionStorage.clear();
    expect(
        restoreOutfit({ ...account, isSignedIn: false, userData: null })
    ).toEqual({ character: characters[1], shirt: 1 });
    expect(readTravelAvatar(null)?.id).toBe(characters[1].id);
});

test("no WebGL still offers full-body previews and respects a newer tab choice", async () => {
    jest.mocked(createAvatarRenderer).mockReturnValue(null);
    rememberTravelAvatar(account.userData, characters[6]);
    await mount(account);
    click("Customize avatar");
    expect(document.activeElement).toBe(button("Luna"));
    expect(button("Rose")).toBeNull();
    expect(button("Turn left")).toBeNull();
    click("Tide");
    expect(host.querySelector("img").getAttribute("src")).toBe(
        avatarStill(characters[4])
    );
    press("Escape");
    expect(host.querySelector("img").getAttribute("src")).toBe(
        avatarStill(characters[6])
    );
});

test("the still stays up until the matching model draws, including after context loss", async () => {
    let show: (id: string | null) => void;
    jest.mocked(createAvatarRenderer).mockImplementation((_, visible) => {
        show = visible;
        preview.change.mockImplementation(() => {});
        return preview;
    });
    await mount(account);
    const picture = () => host.querySelector("img")?.getAttribute("src");
    expect(picture()).toBe("/console-home/avatars/orbit.webp");
    act(() => show(characters[0].id));
    expect(picture()).toBe("/console-home/avatars/orbit.webp");
    act(() => show(characters[1].id));
    expect(picture()).toBeUndefined();
    act(() => show(null));
    expect(picture()).toBe("/console-home/avatars/orbit.webp");
    await mount(account, true);
    expect(button("Customize avatar")).toBeNull();
    expect(picture()).toBe("/console-home/avatars/orbit-back.webp");
    expect(preview.turnToLobby).toHaveBeenLastCalledWith(
        true,
        expect.any(Number)
    );
    await mount(account, false);
    expect(preview.turnToLobby).toHaveBeenLastCalledWith(false, undefined);
    expect(button("Customize avatar")).toBeTruthy();
});

test("an initially hidden page delays context creation until visible", async () => {
    const hidden = jest.spyOn(document, "hidden", "get").mockReturnValue(true);
    try {
        await mount();
        expect(createAvatarRenderer).not.toHaveBeenCalled();
        expect(host.querySelector("img").getAttribute("src")).toBe(
            "/console-home/avatars/orange.webp"
        );
        hidden.mockReturnValue(false);
        await act(async () => {
            document.dispatchEvent(new Event("visibilitychange"));
        });
        expect(createAvatarRenderer).toHaveBeenCalledTimes(1);
        expect(host.querySelector("img")).toBeNull();
    } finally {
        hidden.mockRestore();
    }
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
    expect(account.dispatch).not.toHaveBeenCalled();
    expect(message).not.toHaveBeenCalledWith("Avatar saved", "saved");
    sessionStorage.clear();
    expect(restoreOutfit(account).character).toBe(characters[1]);
});

test("a shirt change alone saves, even with storage blocked, and reset wins over an older cache", async () => {
    await mount(account);
    const write = jest
        .spyOn(Storage.prototype, "setItem")
        .mockImplementation(() => {
            throw Error("blocked");
        });
    try {
        click("Customize avatar");
        click("Mint");
        await act(async () => button("Save avatar").click());
        expect(updateUser).toHaveBeenCalledTimes(1);
        expect(message).toHaveBeenLastCalledWith("Avatar saved", "saved");
    } finally {
        write.mockRestore();
    }
    const { settings } = jest.mocked(updateUser).mock.calls[0][1];
    expect(settings).toEqual({
        ...account.userData.settings,
        vrmShirt: { id: characters[1].id, color: 4 },
    });
    const signed = { ...account, userData: { ...account.userData, settings } };
    localStorage.setItem(
        "oncyber:console-avatar:player",
        JSON.stringify({ id: characters[1].id, shirt: 1 })
    );
    expect(restoreOutfit(signed).shirt).toBe(4);
    await mount(signed);
    click("Customize avatar");
    click("Original");
    await act(async () => button("Save avatar").click());
    const reset = jest.mocked(updateUser).mock.calls[1][1].settings;
    expect(reset.vrmShirt.color).toBe(0);
    sessionStorage.clear();
    expect(
        restoreOutfit({
            ...account,
            userData: { ...account.userData, settings: reset },
        }).shirt
    ).toBe(0);
});

test("a delayed response cannot confirm a newer color or another account", async () => {
    let finish: (response: { success: boolean }) => void;
    jest.mocked(updateUser).mockImplementationOnce(
        () =>
            new Promise((resolve) => {
                finish = resolve;
            })
    );
    await mount(account);
    click("Customize avatar");
    click("Rose");
    await act(async () => button("Save avatar").click());
    expect(message).not.toHaveBeenCalled();
    click("Customize avatar");
    click("Mint");
    await act(async () => button("Save avatar").click());
    expect(updateUser).toHaveBeenCalledTimes(1);
    await act(async () => finish({ success: true }));
    expect(updateUser).toHaveBeenCalledTimes(2);
    expect(account.dispatch).toHaveBeenCalledTimes(1);
    expect(
        account.dispatch.mock.calls[0][0].payload.settings.vrmShirt.color
    ).toBe(4);
    expect(message).toHaveBeenCalledTimes(1);
    jest.mocked(updateUser).mockImplementationOnce(
        () =>
            new Promise((resolve) => {
                finish = resolve;
            })
    );
    click("Customize avatar");
    click("Rose");
    await act(async () => button("Save avatar").click());
    await mount();
    await act(async () => finish({ success: true }));
    expect(account.dispatch).toHaveBeenCalledTimes(1);
    expect(message).toHaveBeenCalledTimes(1);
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

test("the lobby gets the saved Regular and dye, never an unsaved draft", async () => {
    await mount();
    expect(onOutfitChange).toHaveBeenLastCalledWith({
        character: characters[0],
        shirt: 0,
    });
    click("Customize avatar");
    click("Haze");
    click("Cobalt");
    expect(onOutfitChange).toHaveBeenLastCalledWith({
        character: characters[0],
        shirt: 0,
    });
    click("Save avatar");
    expect(onOutfitChange).toHaveBeenLastCalledWith({
        character: characters[2],
        shirt: 2,
    });
    await mount(undefined, false, true);
    expect(preview.setCovered).toHaveBeenLastCalledWith(true);
    rememberTravelAvatar(undefined, characters[4]);
    await mount();
    expect(preview.change).toHaveBeenLastCalledWith(characters[4]);
    expect(preview.paint).toHaveBeenLastCalledWith("");
    expect(onOutfitChange).toHaveBeenLastCalledWith({
        character: characters[4],
        shirt: 0,
    });
    expect(createAvatarRenderer).toHaveBeenCalledTimes(1);
});
test("a custom model remains the model in the lobby and cannot be replaced by saving an untouched wardrobe", async () => {
    const url = "https://example.com/custom.vrm";
    rememberTravelAvatar(account.userData, { id: "upload", url });
    await mount(account);
    expect(mockProfile.load).toHaveBeenCalledWith(
        url,
        expect.any(String),
        expect.any(AbortSignal)
    );
    expect(onOutfitChange).toHaveBeenLastCalledWith(undefined);
    click("Customize avatar");
    expect(button("Cobalt")).toBeNull();
    click("Save avatar");
    expect(account.dispatch).not.toHaveBeenCalled();
    expect(readTravelAvatar(account.userData)?.url).toBe(url);
    click("Customize avatar");
    await act(async () => button("Haze").click());
    click("Cobalt");
    await act(async () => button("Save avatar").click());
    expect(onOutfitChange).toHaveBeenLastCalledWith({
        character: characters[2],
        shirt: 2,
    });
});
test("Game poses the current rig until the wardrobe or lobby takes over", async () => {
    await mount(account, false, false, true);
    expect(preview.gameFocus).toHaveBeenLastCalledWith(true);
    click("Customize avatar");
    expect(preview.gameFocus).toHaveBeenLastCalledWith(false);
    press("Escape");
    expect(preview.gameFocus).toHaveBeenLastCalledWith(true);
    await mount(account, true, false, true);
    expect(preview.gameFocus).toHaveBeenLastCalledWith(false);
});

test("signed-in profiles without an explicit Regular use their lobby model", async () => {
    const profile = {
        ...account,
        userData: { walletId: "player", settings: {} },
    };
    await mount(profile);
    expect(mockProfile.load).toHaveBeenCalled();
    await mount(profile, false, false, true);
    expect(mockProfile.present).toHaveBeenLastCalledWith({
        covered: false,
        turning: false,
        gameFocus: true,
    });
    expect(onOutfitChange).toHaveBeenLastCalledWith(undefined);
    await mount(profile, false, true);
    expect(mockProfile.present).toHaveBeenLastCalledWith({
        covered: true,
        turning: false,
        gameFocus: false,
    });
    rememberTravelAvatar(profile.userData, characters[5]);
    await mount(profile);
    expect(mockProfile.dispose).toHaveBeenCalledTimes(1);
    expect(onOutfitChange).toHaveBeenLastCalledWith({
        character: characters[5],
        shirt: 0,
    });
});

test("a profile picture stays visible if the native renderer fails to initialize", async () => {
    mockProfile.load.mockRejectedValueOnce(new Error("No WebGL"));
    const url = "https://example.com/custom.vrm";
    rememberTravelAvatar(account.userData, { id: "upload", url });
    await mount(account);
    expect(host.querySelector("[data-profile-preview]")).toBeTruthy();
    expect(button("Customize avatar")).toBeTruthy();
    expect(onOutfitChange).toHaveBeenLastCalledWith(undefined);
});

describe("with a party", () => {
    const person = (id: string, more: Partial<PartyPerson> = {}) => ({
        id,
        name: id,
        avatar: "",
        vrmUrl: "",
        scale: 1,
        self: false,
        leader: false,
        ready: false,
        away: false,
        playing: false,
        ...more,
    });
    const me = person("me", { self: true, leader: true });
    const invite = { count: 3, open: jest.fn() };
    const onPerson = jest.fn();
    async function party(
        people: PartyPerson[],
        props: Partial<React.ComponentProps<typeof AvatarStage>> = {}
    ) {
        await act(async () =>
            root.render(
                <UserContext.Provider
                    value={account as unknown as UserContextState}
                >
                    <AvatarStage
                        party={people}
                        invite={invite}
                        onPerson={onPerson}
                        editing={false}
                        onEditingChange={jest.fn()}
                        {...props}
                    />
                </UserContext.Provider>
            )
        );
        return host.querySelector<HTMLElement>("[data-party-count]");
    }
    // The window that jsdom has.
    const size = { width: 1024, height: 768 };

    test("the view moves out for each friend, and in again without them", async () => {
        const stage = await party([me]);
        // Alone, the stylesheet's pose stands, as it was painted at first.
        expect(stage.getAttribute("style")).toBeFalsy();
        expect(host.querySelector("[data-console-invite]")).toBeTruthy();
        const bodies: number[] = [];
        for (const friends of [1, 3, 7]) {
            await party([
                me,
                ...Array.from({ length: friends }, (_, i) =>
                    person("friend-" + i)
                ),
            ]);
            const [visitor] = partyStage({
                ...size,
                people: friends + 1,
                marker: true,
            }).people;
            const body = parseFloat(stage.style.getPropertyValue("--body"));
            expect(body).toBeCloseTo((visitor.body / size.height) * 100, 3);
            expect(
                parseFloat(stage.style.getPropertyValue("--center"))
            ).toBeCloseTo((visitor.x / size.width) * 100, 3);
            bodies.push(body);
        }
        expect(bodies).toEqual([...bodies].sort((a, b) => b - a));
        await party([me]);
        expect(stage.getAttribute("style")).toBeFalsy();
        expect(host.querySelector("[data-console-person]")).toBeNull();
    });

    test("controller seats and online friends share one zoom", async () => {
        const stage = await party([me]);
        const guest = { controller: 1, name: "Guest 2" };
        await party([me], { localPlayers: [guest] });
        const body = () => parseFloat(stage.style.getPropertyValue("--body"));
        const pair = body();
        const player = host.querySelector('[data-party-id="local-1"]');
        expect(player).toBeTruthy();
        await party([me, person("alex")], { localPlayers: [guest] });
        expect(body()).toBeLessThan(pair);
        expect(host.querySelector('[data-party-id="local-1"]')).toBe(player);
        await party([me, person("alex")]);
        expect(body()).toBeCloseTo(pair);
        await party([me]);
        expect(stage.style.getPropertyValue("--body")).toBe("");
    });

    test("each friend and the visitor answer to their own press", async () => {
        await party([me, person("alex"), person("sam")]);
        act(() =>
            host
                .querySelector<HTMLElement>(
                    '[data-console-person="online-sam"]'
                )
                .click()
        );
        expect(onPerson).toHaveBeenCalledWith("online-sam");
        act(() =>
            host.querySelector<HTMLElement>("[data-console-invite]").click()
        );
        expect(invite.open).toHaveBeenCalledTimes(1);
        // The visitor's own press doesn't reach over the friend beside them.
        const reach = host
            .querySelector<HTMLElement>("[data-party-count]")
            .style.getPropertyValue("--reach");
        const [visitor] = partyStage({
            ...size,
            people: 3,
            marker: true,
        }).people;
        expect((parseFloat(reach) / 100) * 0.58 * visitor.body).toBeCloseTo(
            visitor.hit.width / 2,
            3
        );
        expect(button("Customize avatar")).toBeTruthy();
    });

    test("the wardrobe has the stage for itself", async () => {
        const stage = await party([me, person("alex")]);
        expect(stage.style.getPropertyValue("--body")).toBeTruthy();
        await party([me, person("alex")], { editing: true });
        expect(stage.style.getPropertyValue("--body")).toBe("");
        expect(host.querySelector("[data-stage-spot]")).toBeNull();
    });

    test("the visitor sees that they are ready", async () => {
        await party([me, person("alex")]);
        expect(host.textContent).not.toContain("Ready");
        await party([{ ...me, ready: true }, person("alex")]);
        expect(
            host.querySelector("[data-console-figure] .ready").textContent
        ).toBe("Ready");
    });

    test("less motion and Save-Data keep friends as stills", async () => {
        const previous = window.matchMedia;
        window.matchMedia = jest.fn(
            (query: string) =>
                ({
                    matches: query.includes("reduced-motion"),
                } as MediaQueryList)
        );
        try {
            await party([me, person("alex")]);
            expect(createPartyRenderer).not.toHaveBeenCalled();
            expect(host.querySelectorAll("[data-party-id] img")).toHaveLength(
                2
            );
        } finally {
            window.matchMedia = previous;
        }
    });

    test("a device without a graphics chip keeps friends as stills", async () => {
        jest.mocked(createAvatarRenderer).mockImplementation((_, visible) => {
            preview.change.mockImplementation(({ id }) => visible(id));
            return { ...preview, software: true };
        });
        await party([me]);
        await party([me, person("alex")]);
        expect(createPartyRenderer).not.toHaveBeenCalled();
    });
});

test("swapping models leaves shirt choices mounted, with profile, turn and save keys available", async () => {
    let loaded: (id: string) => void;
    jest.mocked(createAvatarRenderer).mockImplementation((_, show) => {
        loaded = show;
        preview.change.mockImplementation(() => show(null));
        return preview;
    });
    await mount({
        ...account,
        userData: { ...account.userData, username: "keyplayer" },
    } as any);
    click("Customize avatar");
    const rose = button("Rose");
    expect(rose).toBeTruthy();
    click("Haze");
    expect(button("Rose")).toBe(rose);
    click("Rose");
    act(() => loaded(characters[2].id));
    click("Luna");
    expect(button("Rose")).toBe(rose);
    expect(rose.getAttribute("aria-pressed")).toBe("true");
    click("Edit profile, keyplayer");
    expect(editProfile).toHaveBeenCalledTimes(1);
    expect(host.querySelectorAll('[data-hint="sections"]')).toHaveLength(2);
    expect(
        button("Save avatar").querySelector('[data-hint="save"]')
    ).toBeTruthy();
    press("q");
    expect(preview.turn).toHaveBeenLastCalledWith(-Math.PI / 4);
    press("e");
    expect(preview.turn).toHaveBeenLastCalledWith(0);
    await act(async () => press("s"));
    expect(button("Customize avatar")).toBeTruthy();
    expect(updateUser).toHaveBeenCalledTimes(1);
});
