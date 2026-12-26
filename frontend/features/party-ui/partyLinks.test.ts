/** @jest-environment jsdom */
import { partyInviteHref, readPartyInvite } from "./partyLinks";

test("the link opens Home with the party's code, and reads back", () => {
    const href = partyInviteHref("Ab-3_x9");
    expect(href).toBe("http://localhost/?party=Ab-3_x9");
    expect(readPartyInvite(new URL(href).search)).toBe("Ab-3_x9");
    expect(readPartyInvite("?tab=games&party=Ab-3_x9")).toBe("Ab-3_x9");
});

test("anything that can't be a code is left alone", () => {
    for (const search of [
        "",
        "?party",
        "?party=",
        "?party=abc",
        "?party=a%20b%20c",
        "?party=" + "a".repeat(129),
        "?party=%3Cscript%3E",
        "?lobby=1&group=Ab-3_x9",
    ])
        expect(readPartyInvite(search)).toBeUndefined();
});
