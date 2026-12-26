import type { LobbyGroup } from "../../../multiplayer/protocol/lobby-groups";
import { partyJoinHref } from "@features/games/room/gamePartyJoin";
import type {
    PartyDestination,
    PartyPlay,
    PartyReturn,
    PartyView,
} from "./partyLine";

// The lobby accepts only same-site destinations with a path and no query.
// Both views live at this page. Only these two ids select a return route.
const LANDING = "/landing-carousel";
export function returnDestination(target: PartyReturn): PartyDestination {
    return {
        id: `party-return-${target}`,
        title: target === "home" ? "Home" : "the lobby",
        href: LANDING,
    };
}
export function returnTarget(
    destination: PartyDestination
): PartyReturn | null {
    if (destination.href !== LANDING) return null;
    if (destination.id === "party-return-home") return "home";
    if (destination.id === "party-return-lobby") return "lobby";
    return null;
}

/** A game is joined in the party's own room. Anywhere else is just a place. */
export function playHref({ id, destination }: LobbyGroup["play"]): string {
    const game = /^\/games\/([a-z0-9@_-]+)\/?$/i.exec(destination.href);
    return game ? partyJoinHref(game[1], id) : destination.href;
}

export function partyPlay(
    play: LobbyGroup["play"],
    self: string
): PartyPlay | null {
    return play
        ? {
              id: play.id,
              destination: play.destination,
              href: playHref(play),
              players: play.playerIds.length,
              joined: play.playerIds.includes(self),
          }
        : null;
}

/** A return is a one-off call, never a game someone could join later. */
export function partyView(
    group: LobbyGroup,
    self: string,
    call = partyPlay(group.play, self)
): PartyView {
    const shown = call && !returnTarget(call.destination) ? call : null;
    const has = (ids: string[] | undefined, id: string) => !!ids?.includes(id);
    return {
        id: group.id,
        name: group.name,
        joinCode: group.joinCode,
        leader: group.ownerId === self,
        ...(group.ownerId !== self && group.previewCardId
            ? { previewCardId: group.previewCardId }
            : {}),
        members: group.members.map((member) => ({
            id: member.id,
            name: member.name,
            avatar: member.avatar,
            vrmUrl: member.vrmUrl,
            scale: member.scale,
            self: member.id === self,
            leader: member.id === group.ownerId,
            ready: has(group.readyIds, member.id),
            away: has(group.awayIds, member.id),
            playing: !!shown && has(group.play?.playerIds, member.id),
        })),
        play: shown,
    };
}
