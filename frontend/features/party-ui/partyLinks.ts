/** The link that brings someone into a party: Home reads `party` and joins. */
export const partyInviteHref = (joinCode: string, origin?: string) =>
    `${origin ?? window.location.origin}/?party=${encodeURIComponent(
        joinCode
    )}`;
