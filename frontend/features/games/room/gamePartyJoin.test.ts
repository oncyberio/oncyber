import { gameTrip } from "../contract/gameContract";
import {
    joinedParty,
    travellingParty,
    partyJoinHref,
    rememberGameParty,
    rememberedGameParties,
} from "./gamePartyJoin";
import { partyRoomLabel } from "./gameParty";

import {
    person,
    partyOf,
} from "@features/landing-carousel/console/party.fixture";
const PARTY = "trip_0123456789abcdef";
const memory = () => {
    const values = new Map<string, string>();
    return {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => void values.set(key, value),
    };
};

describe("party join links", () => {
    it("round-trips a party id through the link", () => {
        const href = partyJoinHref("ace", PARTY);
        expect(href).toBe(`/games/ace?join=${PARTY}`);
        const party = joinedParty(new URL(href, "https://x").search);
        expect(party).toEqual({ id: PARTY, size: 1, members: [], late: true });
        // The late arrival lands in the room the party is already in.
        expect(partyRoomLabel("ace", party.id)).toBe(
            `oncyber-ace-party-${PARTY}`
        );
    });

    it("refuses ids that could not name a party room", () => {
        expect(() => partyJoinHref("ace", "short")).toThrow();
        expect(() => partyJoinHref("ace", `${PARTY}/../x`)).toThrow();
        expect(joinedParty("?join=short")).toBeNull();
        expect(joinedParty("?join=has%20spaces%20in%20the%20id")).toBeNull();
        expect(joinedParty("")).toBeNull();
    });

    it("gives a late arrival the one trip, in the party's own room", () => {
        const party = joinedParty(`?join=${PARTY}`);
        const room = partyRoomLabel("ace", party.id);
        expect(room).toBe(`oncyber-ace-party-${PARTY}`);
        // Nobody named by the lobby: the room's roster is the party.
        expect(gameTrip(party, room, "me")).toMatchObject({
            id: PARTY,
            room,
            self: "me",
            members: [],
            arrived: [],
            roster: null,
        });
    });

    it("remembers a party per game for two hours", () => {
        const store = memory();
        rememberGameParty("ace", PARTY, store, 1000);
        rememberGameParty("garden", "another_party_0001", store, 2000);
        rememberGameParty("ace", "not a party id", store, 3000);
        expect(rememberedGameParties(store, 5000)).toEqual([
            PARTY,
            "another_party_0001",
        ]);
        expect(rememberedGameParties(store, 1000 + 2 * 3600_000)).toEqual([
            "another_party_0001",
        ]);
    });

    it("reads nothing from malformed or missing storage", () => {
        const store = memory();
        store.setItem("oncyber:games:party", "{not json");
        expect(rememberedGameParties(store)).toEqual([]);
        expect(rememberedGameParties(null)).toEqual([]);
    });
});

test("the exact party trip carries expected opponents before the game room connects", () => {
    const invite = joinedParty("?join=" + PARTY);
    const party = partyOf(
        [person("me"), person("ben"), person("mia", { away: true })],
        {
            play: {
                id: PARTY,
                players: 0,
                joined: false,
                destination: {
                    id: "hotfoot",
                    title: "Joga3000",
                    href: "/games/hotfoot",
                },
                href: partyJoinHref("hotfoot", PARTY),
            },
        }
    );
    const start = travellingParty(invite, party, "hotfoot");
    expect(start).toMatchObject({
        id: PARTY,
        size: 2,
        members: [{ id: "ben", name: "Ben" }],
    });
    expect(start.late).toBeUndefined();
    expect(travellingParty(invite, party, "hoop3000")).toBe(invite);
    expect(travellingParty(invite, null, "hotfoot")).toBe(invite);
    party.play.id = "anotherTrip";
    expect(travellingParty(invite, party, "hotfoot")).toBe(invite);
});
