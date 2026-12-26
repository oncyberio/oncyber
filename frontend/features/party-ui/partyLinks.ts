/** What a party's code may look like. The lobby decides whether it is one. */
const partyCode = /^[A-Za-z0-9_-]{4,128}$/;

/** The address that brings a friend into the party, on Home. */
export function partyInviteHref(joinCode: string) {
    return `${window.location.origin}/?party=${encodeURIComponent(joinCode)}`;
}

/** The party's code in the query of an address, or undefined without one. */
export function readPartyInvite(search: string) {
    const code = new URLSearchParams(search).get("party");
    return partyCode.test(code ?? "") ? code : undefined;
}
