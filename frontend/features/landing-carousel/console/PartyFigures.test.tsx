/** @jest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import PartyFigures from "./PartyFigures";
import {
    builtinAvatarUrl,
    characters,
    localCharacter,
    partyCharacter,
} from "./AvatarLooks";
import { createPartyRenderer } from "./PartyRenderer";

jest.mock("./PartyRenderer", () => ({ createPartyRenderer: jest.fn() }));

test("matches the setup sheet and accepts only exact catalogue models", () => {
    const [host, guest, friend] = characters;
    expect(localCharacter(host, 0)).toBe(guest);
    expect(localCharacter(guest, 0)).toBe(host);
    expect(localCharacter(host, 0, friend.id)).toBe(friend);
    expect(partyCharacter("alex", friend.url)).toBe(friend);
    expect(partyCharacter("alex", builtinAvatarUrl("square")).id).toBe(
        "square"
    );
    const untrusted = "https://example.invalid" + friend.url;
    expect(partyCharacter("alex", untrusted)).toBe(partyCharacter("alex"));
    expect(characters).toContain(partyCharacter("alex", untrusted));
});

test("mixed parties retain one renderer, independent identities and usable stills", async () => {
    const prior = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const node = document.createElement("div");
    const root = createRoot(node);
    const preview = { update: jest.fn(), dispose: jest.fn() };
    jest.mocked(createPartyRenderer).mockReturnValue(preview);
    const friend = { id: "1", name: "Alex", vrmUrl: characters[2].url };
    const guest = { controller: 1, name: "Guest 2" };
    const render = (still: boolean, online: boolean, paused = false) =>
        act(async () =>
            root.render(
                <PartyFigures
                    host={characters[0]}
                    members={online ? [friend] : []}
                    local={[guest]}
                    still={still}
                    paused={paused}
                />
            )
        );
    try {
        await render(true, true);
        expect(createPartyRenderer).not.toHaveBeenCalled();
        expect(
            Array.from(node.querySelectorAll("img"), (el) =>
                el.getAttribute("src")
            )
        ).toEqual([
            "/console-home/avatars/haze.webp",
            "/console-home/avatars/orbit.webp",
        ]);
        expect(node.querySelectorAll("canvas")).toHaveLength(1);
        const local = node.querySelector('[data-party-id="local-1"]');
        expect(local.textContent).toBe("Guest 2");
        await render(false, true);
        expect(preview.update).toHaveBeenLastCalledWith(
            [
                expect.objectContaining({
                    id: "online-1",
                    model: characters[2],
                }),
                expect.objectContaining({
                    id: "local-1",
                    model: characters[1],
                }),
            ],
            false
        );
        await render(false, false, true);
        expect(createPartyRenderer).toHaveBeenCalledTimes(1);
        expect(node.querySelector("[data-party-id]")).toBe(local);
        expect(preview.update).toHaveBeenLastCalledWith(
            [expect.objectContaining({ id: "local-1" })],
            true
        );
        await render(true, false);
        expect(preview.dispose).toHaveBeenCalledTimes(1);
    } finally {
        act(() => root.unmount());
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = prior;
    }
});
