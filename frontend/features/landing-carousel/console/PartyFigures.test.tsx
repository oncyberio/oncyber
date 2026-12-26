/** @jest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { PartyPerson } from "@features/party/partyLine";
import PartyFigures, { PartyPlaces, stageFigures } from "./PartyFigures";
import {
    builtinAvatarUrl,
    characters,
    localCharacter,
    partyCharacter,
} from "./AvatarLooks";
import { createPartyRenderer } from "./PartyRenderer";
import { partyStage } from "./partyStage";

jest.mock("./PartyRenderer", () => ({ createPartyRenderer: jest.fn() }));

const desktop = { width: 1440, height: 900 };
const friend = (id: string, more: Partial<PartyPerson> = {}): PartyPerson => ({
    id,
    name: id[0].toUpperCase() + id.slice(1),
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
const guest = { controller: 1, name: "Guest 2" };
const [host] = characters;

let node: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const preview = { update: jest.fn(), dispose: jest.fn() };
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks();
    jest.mocked(createPartyRenderer).mockReturnValue(preview);
    node = document.createElement("div");
    document.body.append(node);
    root = createRoot(node);
});
afterEach(() => {
    act(() => root.unmount());
    node.remove();
});

/** Draws these people as the stage does, with or without the +. */
async function show(
    friends: PartyPerson[],
    {
        local = [guest],
        live = 10,
        paused = false,
        marker = true,
        window: size = desktop,
        select = jest.fn(),
        invite = { count: 12, open: jest.fn() },
    } = {}
) {
    const figures = stageFigures(friends, local, host);
    const layout = partyStage({
        ...size,
        people: figures.length + 1,
        marker,
    });
    const places = layout.people.slice(1);
    await act(async () =>
        root.render(
            <>
                <PartyFigures
                    figures={figures}
                    places={places}
                    size={size}
                    marker={layout.marker}
                    live={live}
                    paused={paused}
                />
                <PartyPlaces
                    figures={figures}
                    places={places}
                    size={size}
                    marker={layout.marker}
                    invite={invite}
                    select={select}
                />
            </>
        )
    );
    return { layout, select, invite };
}
const stills = () =>
    Array.from(node.querySelectorAll("img:not(.mirror)"), (image) =>
        image.getAttribute("src")
    );
const body = (id: string) =>
    node.querySelector<HTMLElement>(`[data-party-id="${id}"]`);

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

test("players here stand nearest, then friends in the order they joined", () => {
    const figures = stageFigures(
        [friend("alex"), friend("sam")],
        [guest],
        host
    );
    expect(figures.map(({ id }) => id)).toEqual([
        "local-1",
        "online-alex",
        "online-sam",
    ]);
    // Someone new goes to the end of the line, so nobody changes places.
    const later = stageFigures(
        [friend("alex"), friend("sam"), friend("kit")],
        [guest],
        host
    );
    expect(later.slice(0, 3).map(({ id }) => id)).toEqual(
        figures.map(({ id }) => id)
    );
    // An unplugged controller keeps its seat, with the lights down.
    expect(
        stageFigures([], [{ controller: -2, name: "Guest 2" }], host)[0].away
    ).toBe(true);
});

test("mixed parties retain one renderer, independent identities and usable stills", async () => {
    const alex = friend("alex", { vrmUrl: characters[2].url });
    await show([alex], { live: 0 });
    expect(createPartyRenderer).not.toHaveBeenCalled();
    expect(stills()).toEqual([
        "/console-home/avatars/orbit.webp",
        "/console-home/avatars/haze.webp",
    ]);
    expect(node.querySelectorAll("canvas")).toHaveLength(1);
    const local = body("local-1");
    await show([alex]);
    expect(preview.update).toHaveBeenLastCalledWith(
        [
            expect.objectContaining({ id: "local-1", model: characters[1] }),
            expect.objectContaining({
                id: "online-alex",
                model: characters[2],
            }),
        ],
        false,
        10
    );
    await show([], { paused: true });
    expect(createPartyRenderer).toHaveBeenCalledTimes(1);
    expect(body("local-1")).toBe(local);
    expect(preview.update).toHaveBeenLastCalledWith(
        [expect.objectContaining({ id: "local-1" })],
        true,
        10
    );
    await show([], { live: 0 });
    expect(preview.dispose).toHaveBeenCalledTimes(1);
});

test("nobody beside the visitor needs a canvas or a renderer", async () => {
    await show([], { local: [] });
    expect(node.querySelector("canvas")).toBeNull();
    expect(createPartyRenderer).not.toHaveBeenCalled();
    expect(node.querySelector("[data-console-invite]")).toBeTruthy();
});

test("each person and the + stand and answer where the layout has them", async () => {
    const { layout, select, invite } = await show([
        friend("alex"),
        friend("sam"),
    ]);
    const buttons = Array.from(
        node.querySelectorAll<HTMLElement>("[data-stage-spot]")
    );
    expect(buttons).toHaveLength(4);
    [...layout.people.slice(1), layout.marker].forEach(({ hit }, index) => {
        const { left, top, width, height } = buttons[index].style;
        expect(parseFloat(left)).toBeCloseTo((hit.left / 1440) * 100, 3);
        expect(parseFloat(top)).toBeCloseTo((hit.top / 900) * 100, 3);
        expect(parseFloat(width)).toBeCloseTo((hit.width / 1440) * 100, 3);
        expect(parseFloat(height)).toBeCloseTo((hit.height / 900) * 100, 3);
    });
    const [, place] = layout.people;
    expect(parseFloat(body("local-1").style.left)).toBeCloseTo(
        (place.x / 1440) * 100,
        3
    );
    // Whoever is nearer is drawn over whoever is behind.
    expect(Number(body("local-1").style.zIndex)).toBeGreaterThan(
        Number(body("online-sam").style.zIndex)
    );
    act(() => buttons[2].click());
    expect(select).toHaveBeenCalledWith("online-sam");
    expect(invite.open).not.toHaveBeenCalled();
    act(() => buttons[3].click());
    expect(invite.open).toHaveBeenCalledTimes(1);
});

test("the + says how many people it could bring, and only when that is known", async () => {
    await show([], { local: [] });
    const plus = () => node.querySelector("[data-console-invite]");
    // Its focus ring follows the floor ellipse, not the whole hit target.
    expect(plus().hasAttribute("data-pad-plain")).toBe(true);
    expect(plus().textContent).toBe("Invite friends · 12");
    expect(plus().getAttribute("aria-label")).toBe(
        "Invite friends · 12 in the lobby"
    );
    await show([], { local: [], invite: { count: 0, open: jest.fn() } });
    expect(plus().textContent).toBe("Invite friends");
    expect(plus().getAttribute("aria-label")).toBe("Invite friends");
    // On a phone a larger party leaves room for the number alone. The name
    // stays whole.
    const phone = { width: 393, height: 852 };
    const six = ["a", "b", "c", "d", "e", "f"].map((id) => friend(id));
    await show(six.slice(0, 3), { local: [], window: phone });
    expect(plus().textContent).toBe("12");
    await show(six, { local: [], window: phone });
    expect(plus().textContent).toBe("");
    expect(plus().querySelector(".words")).toBeNull();
    expect(plus().querySelector('.ring[aria-hidden="true"] svg')).toBeTruthy();
    expect(plus().getAttribute("aria-label")).toBe(
        "Invite friends · 12 in the lobby"
    );
    await show([], { local: [], marker: false });
    expect(plus()).toBeNull();
});

test("ready, playing and away are quiet, and said to a screen reader", async () => {
    await show(
        [
            friend("alex", { ready: true }),
            friend("sam", { playing: true, ready: true }),
            friend("kit", { away: true, ready: true }),
        ],
        { local: [] }
    );
    const person = (id: string) =>
        node.querySelector(`[data-console-person="online-${id}"]`);
    expect(person("alex").getAttribute("aria-label")).toBe("Alex, Ready");
    expect(person("sam").getAttribute("aria-label")).toBe("Sam, Playing");
    expect(person("kit").getAttribute("aria-label")).toBe("Kit, Away");
    expect(person("alex").querySelectorAll("svg")).toHaveLength(1);
    expect(person("kit").querySelectorAll("svg")).toHaveLength(0);
    expect(person("kit").hasAttribute("data-away")).toBe(true);
    expect(body("online-kit").hasAttribute("data-away")).toBe(true);
    expect(body("online-alex").hasAttribute("data-away")).toBe(false);
});

test("a newcomer walks in from where the + was, and the view makes room", async () => {
    const alone = await show([], { local: [] });
    const { marker } = alone.layout;
    const { layout } = await show([friend("alex")], { local: [] });
    const alex = body("online-alex");
    expect(alex.hasAttribute("data-arriving")).toBe(true);
    expect(parseFloat(alex.style.getPropertyValue("--from-left"))).toBeCloseTo(
        (marker.x / 1440) * 100,
        3
    );
    // The + has moved on to the next free place.
    expect(layout.marker.x).toBeLessThan(layout.people[1].x);
    // Alex doesn't walk in again when somebody else does.
    await show([friend("alex"), friend("sam")], { local: [] });
    expect(body("online-alex")).toBe(alex);
    expect(parseFloat(alex.style.getPropertyValue("--from-left"))).toBeCloseTo(
        (marker.x / 1440) * 100,
        3
    );
    expect(
        parseFloat(body("online-sam").style.getPropertyValue("--from-left"))
    ).toBeCloseTo((layout.marker.x / 1440) * 100, 3);
});

test("a party that was there already appears in its places", async () => {
    const { layout } = await show([friend("alex"), friend("sam")], {
        local: [],
    });
    const alex = body("online-alex");
    expect(alex.hasAttribute("data-arriving")).toBe(false);
    expect(parseFloat(alex.style.getPropertyValue("--from-left"))).toBeCloseTo(
        (layout.people[1].x / 1440) * 100,
        3
    );
});

test("someone who leaves fades, unless the visitor asked for less motion", async () => {
    jest.useFakeTimers();
    const matchMedia = window.matchMedia;
    try {
        await show([friend("alex"), friend("sam")], { local: [] });
        await show([friend("alex")], { local: [] });
        const fading = () => node.querySelectorAll("[data-leaving]");
        expect(fading()).toHaveLength(1);
        // It no longer takes a press.
        expect(node.querySelectorAll("[data-console-person]")).toHaveLength(1);
        act(() => jest.advanceTimersByTime(600));
        expect(fading()).toHaveLength(0);
        window.matchMedia = jest.fn(() => ({ matches: true } as any));
        await show([], { local: [] });
        expect(fading()).toHaveLength(0);
    } finally {
        window.matchMedia = matchMedia;
        jest.useRealTimers();
    }
});
