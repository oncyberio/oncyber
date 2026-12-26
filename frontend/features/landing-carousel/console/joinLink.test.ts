import type { PartyLine, PartyPerson } from "@features/party/partyLine";
import { joinLink, type JoinLink, type JoinLinkEvent } from "./joinLink";

const person = (id: string) => ({ id, name: id } as PartyPerson);
const party = (joinCode: string, ...members: string[]) =>
    ({
        id: joinCode,
        name: "Friday",
        joinCode,
        members: members.map(person),
    } as PartyLine["view"]);
const line = (patch: Partial<PartyLine> = {}) => ({
    view: null,
    supported: true,
    status: "connected" as const,
    ...patch,
});
const code = "abc123";
const step = <S extends JoinLink["step"]>(step: S, rest = {}) =>
    ({ step, code, ...rest } as JoinLink);

test.each<[string, JoinLink, JoinLinkEvent, JoinLink]>([
    [
        "a link opens and waits for the lobby",
        { step: "none" },
        { type: "open", code },
        step("waiting"),
    ],
    [
        "while the lobby connects, nothing is asked of it",
        step("waiting"),
        { type: "line", line: line({ status: "connecting" }) },
        step("waiting"),
    ],
    [
        "alone, it joins",
        step("waiting"),
        { type: "line", line: line() },
        step("joining"),
    ],
    [
        "a party of one is nothing to ask about",
        step("waiting"),
        { type: "line", line: line({ view: party("other", "me") }) },
        step("joining"),
    ],
    [
        "with friends elsewhere, it asks first",
        step("waiting"),
        { type: "line", line: line({ view: party("other", "me", "sam") }) },
        step("asking", { party: "Friday" }),
    ],
    [
        "already in that party, there is nothing to do",
        step("waiting"),
        { type: "line", line: line({ view: party(code, "me", "sam") }) },
        { step: "none" },
    ],
    [
        "a lobby without parties says so",
        step("waiting"),
        { type: "line", line: line({ supported: false }) },
        step("failed"),
    ],
    [
        "without a line there is nobody to ask",
        step("waiting"),
        { type: "late", line: null },
        step("failed"),
    ],
    [
        "a line that stays quiet is tried anyway",
        step("waiting"),
        { type: "late", line: line({ status: "idle" }) },
        step("joining"),
    ],
    [
        "yes joins",
        step("asking", { party: "Friday" }),
        { type: "join" },
        step("joining"),
    ],
    [
        "not now ends it",
        step("asking", { party: "Friday" }),
        { type: "close" },
        { step: "none" },
    ],
    [
        "in",
        step("joining"),
        { type: "answered", line: line({ view: party(code, "me", "sam") }) },
        step("joined", { party: "Friday" }),
    ],
    [
        "the name can come after the answer",
        step("joined", { party: "" }),
        { type: "line", line: line({ view: party(code, "me", "sam") }) },
        step("joined", { party: "Friday" }),
    ],
    [
        "a refusal is told in its own words",
        step("joining"),
        { type: "answered", line: line(), error: "This party is full." },
        step("failed", { message: "This party is full." }),
    ],
    [
        "trying again looks at the lobby anew",
        step("failed", { message: "This party is full." }),
        { type: "join" },
        step("waiting"),
    ],
])("%s", (_name, before, event, after) => {
    expect(joinLink(before, event)).toEqual(after);
});

test("what doesn't apply changes nothing", () => {
    const states = [
        { step: "none" } as JoinLink,
        step("joining"),
        step("joined", { party: "Friday" }),
        step("failed"),
    ];
    const idle = { type: "line", line: line() } as const;
    for (const state of states) expect(joinLink(state, idle)).toBe(state);
    const waiting = step("waiting");
    expect(joinLink(waiting, { type: "join" })).toBe(waiting);
    expect(joinLink(waiting, { type: "open", code })).toBe(waiting);
    expect(joinLink(waiting, { type: "open", code: "other" })).toEqual({
        step: "waiting",
        code: "other",
    });
});
