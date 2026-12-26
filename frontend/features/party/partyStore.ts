import type { PartyLine } from "./partyLine";

/** Filled in by the party's own connection; until then there is no party. */
export function partyStore() {
    return store;
}
const store = {
    subscribe: (_listener: () => void) => () => {},
    read: (): PartyLine | null => null,
};
