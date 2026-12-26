import type {
    PartyPerson,
    PartyPlay,
    PartyView,
} from "@features/party/partyLine";
import type { LandingCard } from "../types";
import { homeAction, playersHere } from "./homeAction";

const card = (
    id: string,
    players: [number, number],
    partySizes: number[] = [],
    matchmaking = false
) =>
    ({
        id: "game-" + id,
        title: id,
        href: "/games/" + id,
        room: "game",
        tags: [],
        players: { min: players[0], max: players[1] },
        play: {
            min: players[0],
            max: players[1],
            solo: players[0] === 1,
            matchmaking,
            formats: partySizes,
        },
    } as unknown as LandingCard);
const hoops = card("hoops", [1, 4], [2, 4], true);
const puzzle = card("puzzle", [1, 1]);
const tag = card("tag", [3, 8]);
const gallery = {
    id: "loft",
    title: "Loft",
    href: "/loft",
    room: "loft",
    tags: [],
} as unknown as LandingCard;

const person = (id: string, more: Partial<PartyPerson> = {}): PartyPerson => ({
    id,
    name: id,
    avatar: "",
    vrmUrl: "",
    scale: 1,
    self: id === "me",
    leader: false,
    ready: false,
    away: false,
    playing: false,
    ...more,
});
function party(
    members: PartyPerson[],
    { lasting = true, play = null as PartyPlay | null } = {}
) {
    const view: PartyView = {
        id: "party",
        name: "Friday",
        joinCode: "abc123",
        leader: members.some(({ self, leader }) => self && leader),
        members,
        play,
    };
    return { view, lasting };
}
const leading = [person("me", { leader: true }), person("alex")];
const following = [person("alex", { leader: true }), person("me")];

test("alone it plays, or finds a match, and says what a game needs", () => {
    expect(homeAction(puzzle)).toMatchObject({
        kind: "go",
        label: "Play",
        href: "/games/puzzle",
        note: undefined,
    });
    expect(homeAction(hoops)).toMatchObject({
        kind: "go",
        label: "Find match",
        href: "/games/hoops?match=1",
    });
    expect(homeAction(tag)).toMatchObject({
        label: "Play",
        note: { kind: "reason", text: "Needs 3 players", people: 1 },
    });
    expect(homeAction(gallery)).toEqual({
        kind: "go",
        label: "Visit",
        href: "/loft",
    });
    // A party that nobody has joined yet is still one person.
    expect(
        homeAction(hoops, { party: party([person("me", { leader: true })]) })
    ).toMatchObject({ kind: "go", label: "Find match" });
});

test("players on this screen count as people", () => {
    expect(playersHere(null, 1)).toBe(2);
    expect(homeAction(hoops, { local: 1 })).toMatchObject({
        kind: "go",
        label: "Play together",
        href: "/games/hoops",
    });
    expect(homeAction(puzzle, { local: 1 })).toMatchObject({
        label: "Play",
        note: { kind: "reason", text: "Single player", people: 2 },
    });
    // Two friends online and two here are four.
    expect(
        homeAction(hoops, { party: party(leading), local: 2 })
    ).toMatchObject({ kind: "bring", label: "Play together" });
    expect(
        homeAction(hoops, { party: party(leading), local: 1 })
    ).toMatchObject({
        kind: "go",
        label: "Play alone",
        note: { kind: "reason", text: "For 2 or 4 players", people: 3 },
    });
});

test("the leader brings everyone to a game that takes them", () => {
    expect(homeAction(hoops, { party: party(leading) })).toEqual({
        kind: "bring",
        label: "Play together",
        href: "/games/hoops",
        destination: { id: "hoops", title: "hoops", href: "/games/hoops" },
        note: { kind: "count", ready: 1, count: 2 },
    });
    // A game that is too small for them can still be played, plainly alone.
    expect(homeAction(puzzle, { party: party(leading) })).toEqual({
        kind: "go",
        label: "Play alone",
        href: "/games/puzzle",
        note: { kind: "reason", text: "Single player", people: 2 },
    });
    const four = [
        person("me", { leader: true }),
        person("a", { ready: true }),
        person("b", { ready: true, away: true }),
        person("c"),
    ];
    // Whoever dropped out isn't ready, whatever they said before.
    expect(homeAction(hoops, { party: party(four) }).note).toEqual({
        kind: "count",
        ready: 2,
        count: 4,
    });
});

test("a member waits for the leader and can still play alone", () => {
    expect(homeAction(hoops, { party: party(following) })).toEqual({
        kind: "go",
        label: "Play alone",
        // Alone means alone: it doesn't start looking for strangers.
        href: "/games/hoops",
        note: { kind: "ready", ready: false, leader: "alex" },
    });
    const ready = [following[0], person("me", { ready: true })];
    expect(homeAction(hoops, { party: party(ready) }).note).toEqual({
        kind: "ready",
        ready: true,
        leader: "alex",
    });
});

test("the leader starts a new trip after a cancelled launch left an empty room", () => {
    const play: PartyPlay = {
        id: "empty",
        destination: { id: "hoops", title: "hoops", href: "/games/hoops" },
        href: "/games/hoops?join=room-123456789012",
        players: 0,
        joined: false,
    };
    expect(
        homeAction(hoops, { party: party(leading, { play }) })
    ).toMatchObject({
        kind: "bring",
        label: "Play together",
        destination: play.destination,
        note: { kind: "count" },
    });
    expect(
        homeAction(hoops, {
            party: party(leading, { play: { ...play, players: 1 } }),
        })
    ).toMatchObject({ kind: "go", label: "Join {title}", href: play.href });
    expect(
        homeAction(hoops, { party: party(following, { play }) })
    ).toMatchObject({
        kind: "go",
        label: "Join {title}",
        href: play.href,
    });
});

test("whoever isn't in the party's game yet can join it", () => {
    const play: PartyPlay = {
        id: "play",
        destination: { id: "hoops", title: "Hoops", href: "/games/hoops" },
        href: "/games/hoops?room=friday",
        players: 2,
        joined: false,
    };
    expect(homeAction(hoops, { party: party(following, { play }) })).toEqual({
        kind: "go",
        label: "Join {title}",
        title: "Hoops",
        href: "/games/hoops?room=friday",
    });
    // With another card in front of them, joining is one press beside it.
    for (const other of [puzzle, gallery])
        expect(
            homeAction(other, { party: party(following, { play }) }).note
        ).toEqual({
            kind: "join",
            title: "Hoops",
            href: "/games/hoops?room=friday",
        });
    expect(
        homeAction(hoops, {
            party: party(following, { play: { ...play, joined: true } }),
        })
    ).toMatchObject({ label: "Play alone", note: { kind: "ready" } });
});

test("a lobby that can't keep parties has its trips, and nobody is ready there", () => {
    const old = { lasting: false };
    expect(
        homeAction(hoops, { party: party(leading, old), trip: true })
    ).toEqual({ kind: "trip", label: "Play together", href: "/games/hoops" });
    expect(homeAction(hoops, { party: party(leading, old) })).toMatchObject({
        kind: "go",
        label: "Play alone",
        note: undefined,
    });
    expect(homeAction(hoops, { party: party(following, old) })).toMatchObject({
        kind: "go",
        label: "Play alone",
        note: undefined,
    });
});

test("a party goes to a gallery through the lobby, as before", () => {
    expect(
        homeAction(gallery, { party: party(leading), trip: true })
    ).toMatchObject({ kind: "go", label: "Visit", note: { kind: "trip" } });
    expect(homeAction(gallery, { party: party(leading) }).note).toBeUndefined();
});
