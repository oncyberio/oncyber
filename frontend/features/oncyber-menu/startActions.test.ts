import type { PartyLine } from "@features/party/partyLine";
import type { MenuPlace } from "./menuPlace";
import type { Part } from "./onScreen";
import { startTools, startWords, type StartDeps } from "./startActions";

const deps = (
    place: MenuPlace | null,
    line: Partial<PartyLine> | null = null
): StartDeps => ({
    place,
    line: line && ({ invites: [], view: null, ...line } as PartyLine),
    lobby: false,
    crowd: false,
    pinned: () => false,
    sound: true,
    toggleSound: jest.fn(),
    go: jest.fn(),
    close: jest.fn(),
    onLeave: jest.fn((then) => then()),
    travel: jest.fn(),
    toHome: jest.fn(),
});
const tools = (...ids: string[]) =>
    ids.map((id) => ({ id, label: id, icon: id, onClick: jest.fn() }));
const labels = (list: { label: string }[]) => list.map(({ label }) => label);
const word = (from: StartDeps, id: string) =>
    startWords(from).find((one) => one.id === id);

it("offers a space's own actions in the order people want them", () => {
    const place: MenuPlace = {
        title: "Luna Luna 1987",
        leave: jest.fn(),
        about: jest.fn(),
        tools: tools("avatar", "voice"),
    };
    const from = deps(place, {});
    expect(labels(startWords(from))).toEqual([
        "Resume",
        "Invite friends",
        "Controls",
        "About this place",
        "Leave",
    ]);
    word(from, "party").run();
    expect(from.go).toHaveBeenCalledWith("friends");
    const options = startTools(from, startWords(from));
    expect(labels(options)).toEqual(["Avatar"]);
    options[0].run();
    expect(place.tools[0].onClick).toHaveBeenCalled();
    word(from, "leave").run();
    expect(place.leave).toHaveBeenCalled();
});

it("leads to the party, and first of all to where it plays", () => {
    const play = {
        id: "1",
        destination: { id: "g", title: "Hoops", href: "/games/hoops" },
        href: "/games/hoops?room=1",
        players: 2,
        joined: false,
    };
    const view = { members: [], play } as unknown as PartyLine["view"];
    const from = deps({ leave: jest.fn() }, { view, invites: [{}] as any });
    expect(labels(startWords(from))).toEqual([
        "Join your party",
        "Resume",
        "Party",
        "Controls",
        "Leave",
    ]);
    expect(word(from, "party")).toMatchObject({
        page: "party",
        faces: true,
        count: 1,
    });
    word(from, "join").run();
    expect(from.travel).toHaveBeenCalledWith(play.href);
    const joined = { ...view, play: { ...play, joined: true } };
    expect(word(deps(null, { view: joined }), "join")).toBeUndefined();
});

it("has a way home off the map, and none on Home itself", () => {
    const off = deps(null);
    expect(labels(startWords(off))).toEqual([
        "Resume",
        "Friends",
        "Controls",
        "Back to Home",
    ]);
    word(off, "leave").run();
    expect(off.toHome).toHaveBeenCalled();
    expect(labels(startWords(deps({ title: "Oncyber", home: true })))).toEqual([
        "Home",
        "Friends",
        "Controls",
    ]);
    expect(
        word({ ...deps({ leave: jest.fn() }), lobby: true }, "leave").label
    ).toBe("Back to lobby");
});

it("keeps leaving a match separate from returning to Home or the lobby", () => {
    const endMatch = jest.fn();
    const leave = jest.fn();
    const from = deps({
        game: true,
        rows: [{ id: "leave", label: "Leave the game", run: endMatch }],
        leave,
    });
    const match = word(from, "row:leave");
    expect(match.label).toBe("Leave the match");
    expect(word(from, "leave").label).toBe("Back to Home");
    expect(word({ ...from, lobby: true }, "leave").label).toBe("Back to lobby");
    match.run();
    expect(endMatch).toHaveBeenCalledTimes(1);
    expect(leave).not.toHaveBeenCalled();
    word(from, "leave").run();
    expect(leave).toHaveBeenCalledTimes(1);
    expect(endMatch).toHaveBeenCalledTimes(1);
    from.place.leaveLabel = "Leave this scene";
    expect(word(from, "leave").label).toBe("Leave this scene");
});

it("keeps game actions and moves About beside Avatar on a long menu", () => {
    const run = jest.fn();
    const place: MenuPlace = {
        leave: jest.fn(),
        about: jest.fn(),
        tools: tools("avatar", "more"),
        rows: ["Rematch", "Stop looking", "Switch sides"].map((label) => ({
            id: label,
            label,
            run,
        })),
    };
    const from = deps(place);
    const words = startWords(from);
    expect(labels(words)).toEqual([
        "Resume",
        "Friends",
        "Rematch",
        "Stop looking",
        "Switch sides",
        "Controls",
        "Leave",
    ]);
    words[2].run();
    expect(run).toHaveBeenCalledTimes(1);
    expect(from.close).toHaveBeenCalledTimes(1);
    expect(labels(startTools(from, words))).toEqual([
        "About",
        "Avatar",
        "More",
    ]);
});

it("has the people and the emotes beside the chat, and the rest after", () => {
    const place: MenuPlace = {
        sound: true,
        tools: [
            ...tools("chat", "voice", "game-wallet", "search", "settings"),
            { ...tools("people")[0], badge: 6 },
            { ...tools("emotes")[0], label: "Emotes" },
            { ...tools("people-shown")[0], active: true },
            { ...tools("more")[0] },
            { ...tools("ai")[0], label: "Build with AI" },
            { ...tools("reload")[0], label: "Reload", concealed: true },
        ],
    };
    const from = { ...deps(place), pinned: (part: Part) => part === "people" };
    const all = startTools(from, startWords(from));
    const social = all.slice(0, 2);
    const rest = all.slice(2);
    expect(social.map(({ id, pinned, count }) => [id, pinned, count])).toEqual([
        ["people", true, 6],
        ["emotes", false, undefined],
    ]);
    // Emotes are seen on the visitor's own avatar, in the world.
    social[1].run();
    expect(from.onLeave).toHaveBeenCalledWith(place.tools[6].onClick);
    // The microphone is with the chat, the wallet behind the picture.
    expect(labels(rest)).toEqual(["Sound", "Settings", "Build", "More"]);
    expect(rest[0].on).toBe(true);
    rest[0].run();
    expect(from.toggleSound).toHaveBeenCalled();
    expect(startTools({ ...from, sound: false }, [])[2]).toMatchObject({
        label: "Sound off",
        on: false,
    });
});

it("lists the people itself where the page knows who is here", () => {
    const [people] = tools("people");
    const from = deps({ tools: [people] });
    startTools({ ...from, crowd: true }, [])[0].run();
    expect(from.go).toHaveBeenCalledWith("people");
    expect(people.onClick).not.toHaveBeenCalled();
    // A world behind a frame keeps the names: its own panel opens there.
    startTools(from, [])[0].run();
    expect(people.onClick).toHaveBeenCalledTimes(1);
});

it("opens Controls from the main list without a duplicate or a pin, in every place", () => {
    for (const place of [
        null,
        { home: true },
        { game: true },
        { tools: tools("controls", "controls-shown") },
    ]) {
        const from = deps(place);
        const main = startWords(from);
        const controls = main.filter((w) => w.page === "controls");
        expect(controls).toHaveLength(1);
        expect(controls[0].keys?.keyboard).toBe("C");
        controls[0].run();
        expect(from.go).toHaveBeenCalledWith("controls");
        expect(startTools(from, main).some((t) => t.id === "controls")).toBe(
            false
        );
    }
});

it.each([
    ["controls", "How to play"],
    ["tricks", "Tricks and controls"],
    ["tricks", "Moves and controls"],
    ["tips", "Tricks and Controls"],
    ["guide", " Moves & Controls "],
])("opens a game's own guide once from Controls (%s, %s)", (id, label) => {
    const run = jest.fn();
    const from = deps({ game: true, rows: [{ id, label, run }] });
    const words = startWords(from);
    expect(labels(words)).toEqual(["Resume", "Friends", "Controls"]);
    word(from, "controls").run();
    expect(run).toHaveBeenCalledTimes(1);
    expect(from.close).toHaveBeenCalledTimes(1);
    expect(from.go).not.toHaveBeenCalled();
});
it("offers one Controls action when both versions of the guide arrive", () => {
    const legacy = jest.fn();
    const current = jest.fn();
    const from = deps({
        game: true,
        tools: tools("avatar", "controls", "more"),
        rows: [
            { id: "tricks", label: "Tricks and Controls", run: legacy },
            { id: "controls", label: "Controls", run: current },
        ],
    });
    const words = startWords(from);
    expect(labels(words)).toEqual(["Resume", "Friends", "Controls"]);
    expect(labels(startTools(from, words))).toEqual(["Avatar", "More"]);
    word(from, "controls").run();
    expect(current).toHaveBeenCalledTimes(1);
    expect(legacy).not.toHaveBeenCalled();
    expect(from.close).toHaveBeenCalledTimes(1);
});

it("leaves unrelated actions with similar IDs intact", () => {
    const from = deps({
        game: true,
        rows: [{ id: "tricks", label: "Try a trick", run: jest.fn() }],
    });
    expect(labels(startWords(from))).toEqual([
        "Resume",
        "Friends",
        "Try a trick",
        "Controls",
    ]);
});
