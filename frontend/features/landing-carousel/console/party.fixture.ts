import type { PartyLine, PartyPerson } from "@features/party/partyLine";

/** A party as a page is told about it (partyLine.ts), for tests. */
export const person = (
    id: string,
    patch: Partial<PartyPerson> = {}
): PartyPerson => ({
    id,
    name: id[0].toUpperCase() + id.slice(1),
    avatar: "",
    vrmUrl: "",
    scale: 1,
    self: id === "me",
    leader: false,
    ready: false,
    away: false,
    playing: false,
    ...patch,
});

export const partyOf = (
    members: PartyPerson[],
    patch: Partial<PartyLine["view"]> = {}
): PartyLine["view"] => ({
    id: "friday",
    name: "Friday",
    joinCode: "abc123",
    leader: members.some(({ self, leader }) => self && leader),
    members,
    play: null,
    ...patch,
});

/** Answers yes to everything. */
export const partyLine = (patch: Partial<PartyLine> = {}) => {
    const yes = () => jest.fn(async () => {});
    return {
        view: null,
        invites: [],
        status: "connected",
        supported: true,
        lasting: true,
        limit: 8,
        create: jest.fn(async () => "friday"),
        joinByCode: yes(),
        answer: yes(),
        invite: yes(),
        leave: yes(),
        setReady: yes(),
        makeLeader: yes(),
        play: yes(),
        ...patch,
    } as jest.Mocked<PartyLine>;
};
