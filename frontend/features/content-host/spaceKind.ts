import type { PlaceKind } from "@features/oncyber-menu/onScreen";

/** Rooms made to meet in: Studio's own, by their slug (Home's Hangouts). */
export const hangoutRooms: ReadonlySet<string> = new Set([
    "loft",
    "cyberwarehouse",
    "oncyberspace_01",
    "icebreakerlounge",
    "livenest",
    "theloftbywondervault",
    "thepenthouse",
    "atarixeveryrealmretrogamedenpod",
    "atarixeveryrealmbarloungepod",
    "theflathouse",
    "rockhouse",
    "ride_airyhouse",
]);

/** Whether a space is a place to be with people, or one to look around. */
export const spaceKind = (info?: {
    room?: unknown;
    tags?: unknown;
}): PlaceKind =>
    hangoutRooms.has(info?.room as string) ||
    (Array.isArray(info?.tags) && info.tags.includes("hangout"))
        ? "hangout"
        : "gallery";
