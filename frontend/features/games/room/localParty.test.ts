import { readRoster } from "../../../../games/runtime/src/roster";
import { readTrip, tripPlayers } from "../../../../games/runtime/src/contract";
import { gameTrip } from "../contract/gameContract";
import {
    localPacket,
    readLocalPacket,
    soloTrip,
    withLocalMembers,
} from "./localParty";

const two = { slot: 2, avatar: "regulars-ember", away: false };
const visitor = { name: "Ada", pfp: "", avatarUrl: "/a.vrm" };
const seat = (id: string, order: number, more = {}) => ({
    id,
    session: `s-${id}`,
    name: id,
    pfp: "",
    avatarUrl: "",
    seat: "player" as const,
    state: "here" as const,
    order,
    ...more,
});
const trip = (self: string, members: any[]) =>
    gameTrip(
        { id: "cohort", size: members.length, members: [] },
        "room",
        `s-${self}`,
        [],
        { self, host: "a", online: true, members }
    );

test("a visitor who came alone travels as two with a friend beside them", () => {
    expect(soloTrip("local-1", visitor, [])).toBeNull();
    const read = readTrip(soloTrip("local-1", visitor, [two]));
    expect(read).toMatchObject({ size: 2, room: "", self: "self" });
    expect(read.roster.members).toMatchObject([
        { id: "self", name: "Ada" },
        {
            id: "self.2",
            name: "Player 2",
            with: "self",
            avatarUrl: "/models/regulars/ember.vrm",
        },
    ]);
    expect(tripPlayers(read, visitor)).toEqual([
        { id: "self", name: "Ada" },
        { id: "self.2", name: "Player 2" },
    ]);
});

test("every screen of a party builds the same roster", () => {
    const members = [seat("a", 0), seat("b", 1)];
    const mine = withLocalMembers(trip("a", members), [two], new Map());
    const theirs = withLocalMembers(
        trip("b", members),
        [],
        new Map([["s-a", readLocalPacket(localPacket([two]))]])
    );
    expect(theirs.roster.members).toEqual(mine.roster.members);
    expect(mine.size).toBe(3);
    expect(readRoster(mine.roster).members.map((m) => m.id)).toEqual([
        "a",
        "a.2",
        "b",
    ]);
});

test("nothing is added before the room's roster, and the ninth watches", () => {
    const waiting = gameTrip({ id: "c", size: 2, members: [] }, "room");
    expect(withLocalMembers(waiting, [two], new Map())).toBe(waiting);
    const full = Array.from({ length: 8 }, (_, i) => seat(`m${i}`, i));
    const { roster, size } = withLocalMembers(
        trip("m0", full),
        [two],
        new Map()
    );
    expect(size).toBe(8);
    expect(roster.members.find((m) => m.with).seat).toBe("spectator");
});

test("they are away while the one they are with is", () => {
    const members = [seat("a", 0), seat("b", 1, { state: "away" })];
    const { roster } = withLocalMembers(
        trip("a", members),
        [{ ...two, away: true }],
        new Map([["s-b", [two]]])
    );
    expect(roster.members.filter((m) => m.with).map((m) => m.state)).toEqual([
        "away",
        "away",
    ]);
});

test("another page can name an avatar, never an address", () => {
    expect(readLocalPacket({ hello: 1 })).toBeNull();
    expect(
        readLocalPacket({
            oncyber: "party-local",
            members: [{ slot: 2, avatar: "https://bad.example/x.vrm" }, 7],
        })
    ).toEqual([{ slot: 2, avatar: "regulars-tide", away: false }]);
});
