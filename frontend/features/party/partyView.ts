import type { LobbyGroup } from "../../../multiplayer/protocol/lobby-groups";
import { partyJoinHref } from "@features/games/room/gamePartyJoin";
import type { PartyPlay, PartyView } from "./partyLine";

/** A game is joined in the party's own room. Anywhere else is just a place. */
export function playHref({ id, destination }: LobbyGroup["play"]): string {
    const game = /^\/games\/([a-z0-9@_-]+)\/?$/i.exec(destination.href);
    return game ? partyJoinHref(game[1], id) : destination.href;
}

/** A group of the lobby, as `self` sees it. */
export function partyView(group: LobbyGroup, self: string): PartyView {
    const { play } = group;
    const has = (ids: string[] | undefined, id: string) => !!ids?.includes(id);
    const shown: PartyPlay | null = play
        ? {
              id: play.id,
              destination: play.destination,
              href: playHref(play),
              players: play.playerIds.length,
              joined: has(play.playerIds, self),
          }
        : null;
    return {
        id: group.id,
        name: group.name,
        joinCode: group.joinCode,
        leader: group.ownerId === self,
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
            playing: has(play?.playerIds, member.id),
        })),
        play: shown,
    };
}
