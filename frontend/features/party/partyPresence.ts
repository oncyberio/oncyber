import { partyStore } from "./partyStore";

/** Whether this visitor arrives with a party: Home then connects at once. */
export function partyPresent(): boolean {
    return !!partyStore().read()?.view;
}
