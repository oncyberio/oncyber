/**
 * "Stay together" after a match: one player's page offers its party's join
 * code to the people they just played, and each of them decides. The offer
 * goes from page to page on the room's targeted channel, to that match's
 * sessions only. A game never sees one and can't send one (its packets are
 * broadcast, room/gameRoom.ts), and nothing happens without a press.
 */
const KIND = "stay-together";
const TABLE = /^t[1-9][0-9]{0,30}$/;
const CODE = /^[A-Za-z0-9_-]{4,128}$/;

/** An offer is worth answering for this long. */
export const STAY_OFFER_MS = 45_000;
/** Offers read from one person: a second code corrects a first, no more. */
const PER_SENDER = 3;

export interface StayOffer {
    /** Room session of whoever asks. */
    from: string;
    name: string;
    code: string;
    until: number;
}

export const isPartyCode = (code: unknown): code is string =>
    typeof code === "string" && CODE.test(code);

export function stayPacket(table: string, code: string) {
    return { oncyber: KIND, table, code };
}

/** True for a packet of this kind, well formed or not: never the game's. */
export const isStayPacket = (data: any): boolean => data?.oncyber === KIND;

/** The match an offer has to be about, as the room described it. */
export interface StayMatch {
    table: string;
    others: { session: string; name: string }[];
}

/**
 * Reads offers for one match at a time. Whoever sends one has to have
 * played it: the room says who a packet is from and who sat at the table,
 * and the name shown is the room's, never the packet's.
 */
export class StayInbox {
    private table = "";
    private from = new Map<string, number>();

    read(
        from: unknown,
        data: any,
        match: StayMatch | null,
        now: number
    ): StayOffer | null {
        if (
            !match ||
            !isStayPacket(data) ||
            typeof from !== "string" ||
            !TABLE.test(match.table) ||
            data.table !== match.table ||
            !isPartyCode(data.code)
        )
            return null;
        const sender = match.others.find((other) => other.session === from);
        if (!sender || !from) return null;
        if (this.table !== match.table) {
            this.table = match.table;
            this.from.clear();
        }
        const heard = this.from.get(from) ?? 0;
        if (heard >= PER_SENDER) return null;
        this.from.set(from, heard + 1);
        return {
            from,
            name: sender.name,
            code: data.code,
            until: now + STAY_OFFER_MS,
        };
    }
}
