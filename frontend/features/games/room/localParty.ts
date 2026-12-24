import type { GameTrip } from "../contract/gameContract";
import type { PageRosterMember } from "./gameMatch";
import { localAvatar } from "../../controller/localPlayers";
import { LOCAL_MAX } from "../../../../games/runtime/src/players";

/**
 * The people on one computer, as a game's party has them. Each is an
 * ordinary roster member with `with`: the id of the member whose computer
 * they play on. The party's room knows nothing of them: each page adds its
 * own, tells the other members' pages through the relay (a page's notice,
 * like gamePartyLeave.ts; games never see or send it) and adds theirs, so
 * every screen has the same roster. Visitors without a party get a trip of
 * their own, with no room behind it.
 */
export interface LocalMember {
    /** 2 to 4. */
    slot: number;
    avatar: string;
    /** Their controller is unplugged and may come back. */
    away: boolean;
}

const KIND = "party-local";
const PARTY_MAX = 8;
/** The visitor's own id on a trip that has no room. */
export const SOLO_SELF = "self";
/** Their member id: the same on every screen, for as long as they stay. */
export const localId = (owner: string, slot: number) =>
    `${owner.slice(0, 60)}.${slot}`;
export const localName = (slot: number) => `Player ${slot}`;

export function readLocalMembers(value: unknown): LocalMember[] {
    if (!Array.isArray(value)) return [];
    const slots = new Set<number>();
    return value.slice(0, LOCAL_MAX - 1).flatMap((one) => {
        const slot = one?.slot;
        if (!Number.isInteger(slot) || slot < 2 || slot > LOCAL_MAX) return [];
        if (slots.has(slot)) return [];
        slots.add(slot);
        // Only Oncyber's own avatars, by name: never an address.
        const avatar = localAvatar(one.avatar).id;
        return [{ slot, avatar, away: one.away === true }];
    });
}
export const localPacket = (members: readonly LocalMember[]) => ({
    oncyber: KIND,
    members,
});
/** A relayed packet that says who plays beside its sender, or null. */
export function readLocalPacket(data: unknown): LocalMember[] | null {
    const packet = data as { oncyber?: unknown; members?: unknown } | null;
    if (!packet || typeof packet !== "object" || packet.oncyber !== KIND)
        return null;
    return readLocalMembers(packet.members);
}

const asMember = (
    owner: Pick<PageRosterMember, "id" | "order" | "state">,
    { slot, avatar, away }: LocalMember
): PageRosterMember => ({
    id: localId(owner.id, slot),
    session: "",
    name: localName(slot),
    pfp: localAvatar(avatar).image,
    avatarUrl: localAvatar(avatar).url,
    seat: "player",
    // They are gone while the computer they play on is.
    state: away || owner.state === "away" ? "away" : "here",
    // Right after the one they are with, on every screen.
    order: owner.order + slot / 10,
    with: owner.id,
});
const tripMember = ({ id, name, pfp, avatarUrl }: PageRosterMember) => ({
    id,
    name,
    pfp,
    avatarUrl,
});

/** A trip for a visitor who came alone but isn't playing alone. */
export function soloTrip(
    id: string,
    visitor: { name: string; pfp: string; avatarUrl: string },
    mine: readonly LocalMember[]
): GameTrip | null {
    if (!mine.length) return null;
    const self: PageRosterMember = {
        id: SOLO_SELF,
        session: "",
        name: visitor.name,
        pfp: visitor.pfp,
        avatarUrl: visitor.avatarUrl,
        seat: "player",
        state: "here",
        order: 0,
    };
    const others = mine.map((one) => asMember(self, one));
    return {
        id,
        size: others.length + 1,
        members: others.map(tripMember),
        room: "",
        self: SOLO_SELF,
        arrived: others.map(tripMember),
        roster: {
            self: SOLO_SELF,
            host: SOLO_SELF,
            online: true,
            members: [self, ...others],
        },
    };
}

/**
 * The party's trip with everyone's own players in it. Nothing changes until
 * the room has sent its roster: their ids hang on the ids it gives.
 * `bySession` is what the other pages said, by who the room says sent it.
 */
export function withLocalMembers(
    trip: GameTrip,
    mine: readonly LocalMember[],
    bySession: ReadonlyMap<string, readonly LocalMember[]>
): GameTrip {
    const { roster } = trip;
    if (!roster?.self) return trip;
    let seats = roster.members.filter((m) => m.seat === "player").length;
    const others: PageRosterMember[] = [];
    for (const owner of [...roster.members].sort((a, b) => a.order - b.order)) {
        const theirs =
            owner.id === roster.self ? mine : bySession.get(owner.session);
        for (const one of theirs ?? []) {
            const member = asMember(owner, one);
            // A party plays eight at most; past that they watch.
            if (owner.seat !== "player" || seats >= PARTY_MAX)
                member.seat = "spectator";
            else seats++;
            others.push(member);
        }
    }
    if (!others.length) return trip;
    return {
        ...trip,
        size: Math.min(PARTY_MAX, trip.size + others.length),
        members: [...trip.members, ...others.map(tripMember)].slice(
            0,
            PARTY_MAX - 1
        ),
        roster: { ...roster, members: [...roster.members, ...others] },
    };
}
