import { readLobbyGroupCohort } from "../../express/groupCohort";
import { Room, Client, ClientState, ServerError } from "colyseus";

import { CyberState } from "./schema/CyberState";

import { Player } from "./schema/CyberPlayerState";

import { PlayersEventHandlers } from "./events/CyberRoomEventsHandler";

import { ChatEventHandlers } from "./events/ChatEventsHandler";

import { MatchChannel, MATCH_REPLACED } from "./events/MatchChannelHandler";

import { MatchTablesHandler } from "./events/MatchTablesHandler";
import { GameSocialHandler } from "./events/GameSocialHandler";
import { MATCH_ROSTER_MAX, isGameRoom, isLunaPark, isPartyRoom, roomPatchHz } from "./match/limits";
import { seatId } from "./match/roster";
import { countRoom, readPerson, type Person } from "./match/activity";
import { LunaMovement } from "./lunaMovement";

import { PlayersCount } from "../../shared/events/PlayersCount";

import { LOGS } from "../../utils/Logs";
import { verifyOncyberToken } from "../../identity/oncyberToken";
import { sameAccount, verifiedMember } from "../../identity/gameCommerce";
import { checkIsMod, isSiteAdmin } from "../../utils/isMod";
import { admitToWorld } from "../../identity/worldAccess";
import { VoiceDirector, VOICE_PLAN_MS } from "./voice/VoiceDirector";

/** Gallery rooms count about 1.9 units a metre; game rooms count metres. */
const GALLERY_UNITS_PER_METER = 1.9;

const MAX_PLAYERS = Number(process.env.MAX_PLAYERS);

// The arena runs one LocalPresence process. Full worlds can have several
// rooms, so the owner of an avatar is shared across their exact world label.
// Keep this index out of player schema, room metadata and public presence.
type Visit = { room: CyberRoom; client: Client; arrival: number };
const avatars = new Map<string, Visit>();
const SOCKET_OPEN = 1;
let arrival = 0;

function galleryAccount(userId: unknown, token: unknown) {
    const account = verifyOncyberToken(token);
    return account && typeof userId === "string" && sameAccount(account, userId) ? account : undefined;
}

const ROOM_CONFIG = {
    spaceId: "",
    exhibitId: "",
    maxPlayers: MAX_PLAYERS,
    tickRate: 5,
};

export class CyberRoom extends Room<CyberState, Metadata> {
    public playersCount: PlayersCount;

    // Per-session/room realtime data kept OUT of the synced schema (no patch
    // traffic, no old-client decoder concerns). Used by the chat/voice layer.
    public userAttributes = new Map<string, Map<string, string>>();

    public channelAttributes = new Map<string, string>();

    public chatRate = new Map<string, { count: number; windowStart: number }>();

    public rtcRate = new Map<string, { tokens: number; last: number }>();

    // Party rooms only: the roster and the real-time match channel.
    public matchChannel: MatchChannel | null = null;

    // Game rooms, public or a party's: matchmaking tables.
    public matchTables: MatchTablesHandler | null = null;
    private gameSocial: GameSocialHandler | null = null;

    // Game rooms: who is here, for the public head counts. Never in the schema.
    private people = new Map<string, Person>();
    private stopCounting: (() => void) | null = null;
    private readonly avatarKeys = new Map<Client, string>();

    // Who connects to whom for voice (docs/voice-crowded-worlds.md).
    public voice: VoiceDirector;

    onCreate(options: any) {
        let lastServerTime = 0;
        let patchHz = ROOM_CONFIG.tickRate;

        this.setSimulationInterval(() => {
            // serverTime is not read by the client; refresh it ~1Hz instead of
            // every tick so it stops dirtying every state patch in idle rooms.
            const now = Date.now();
            if (now - lastServerTime >= 1000) {
                this.state.serverTime = now;
                // Recheck on the existing clock so joins, leaves and reconnects
                // cannot create multiple timers. Non-game rooms stay at 5 Hz.
                const next = roomPatchHz(options?.label, this.clients.length);
                if (next !== patchHz) {
                    patchHz = next;
                    this.setPatchRate(1000 / patchHz);
                }
                lastServerTime = now;
            }
        });

        // A party room holds no more than its roster does.
        this.maxClients = isPartyRoom(options?.label) ? MATCH_ROSTER_MAX : MAX_PLAYERS;

        this.setMetadata({
            spaceId: options?.label,
            exhibitId: options?.currentSpace,
            ...(options?.lobbyGroupCohort !== undefined ? { lobbyGroupCohort: readLobbyGroupCohort(options.lobbyGroupCohort) } : {}),
        });

        this.setPatchRate(1000 / patchHz);

        this.voice = new VoiceDirector(this, isGameRoom(options?.label) ? 1 : GALLERY_UNITS_PER_METER);
        this.clock.setInterval(() => this.voice.tick(), VOICE_PLAN_MS);

        const cyberState = new CyberState();

        // message listeners and handlers
        this.gameSocial = GameSocialHandler.for(this, options?.label);
        PlayersEventHandlers(this, isGameRoom(options?.label), (client, userId, token) => {
            const account = galleryAccount(userId, token);
            if (!account || !this.state.players.has(client.sessionId)) return false;
            this.claimAvatar(client, account, ++arrival);
            return true;
        });

        ChatEventHandlers(this, this.gameSocial?.enabled);

        this.matchChannel = MatchChannel.for(this, options?.label);

        this.matchTables = MatchTablesHandler.for(this, options?.label);

        this.stopCounting = countRoom({ label: options?.label, people: this.people, tables: () => this.matchTables?.tables ?? null });

        this.setState(cyberState);
        if (isLunaPark(options?.label)) {
            // setState installs the stock serializer, so replace it afterwards.
            const movement = new LunaMovement((id) => this.matchTables?.tables.tableOf(id));
            movement.reset(cyberState);
            this.setSerializer(movement);
        }

        this.playersCount = new PlayersCount(this);
    }

    update() {
        // Later for physics...
    }

    async onAuth(client: Client, options: JoinParams) {
        // Admission and gallery moderation can finish out of order.
        const sequence = ++arrival;
        // The hint selects the room; all existing destination admission still applies.
        // Direct joinById must not bypass the same cohort partition used by /join.
        if (readLobbyGroupCohort(options.lobbyGroupCohort) !== this.metadata.lobbyGroupCohort) throw new ServerError(400, "This room belongs to a different lobby travel cohort.");
        // A password-gated world's room admits only joins carrying the signed
        // proof the web API gave for its password; the room is the world's by
        // its label (metadata.spaceId), whatever this join claims.
        const admission = await admitToWorld(this.metadata.spaceId, options.accessProof);
        if (!admission.ok) {
            if (admission.reason === "no-secret") console.error("world access: WORLD_ACCESS_SECRET/SECRET_JWT_KEY not set; refusing a password-gated join");
            throw new ServerError(403, "This world needs its password. Enter it to join.");
        }
        // const request = await fetch(
        //   `${process.env.}/api/social/checkGating?walletId=${ options.userId }&spaceId=${ options.label }&nbPlayers=${ this.clients.length }&token=${ options.token }&cap=true&ts=${ Date.now()}`
        // );

        // const response = await request.json();

        // if (!response?._v?.success) {
        //   throw new ServerError(403, JSON.stringify(response))
        // };

        // if (options.label === "anarrowthroughhistory") {
        //   if (this.state.players.size >= 280) {
        //     const request = await fetch(
        //       `${process.env.}/api/gagosian?userId=${options.userId}`
        //     );

        //     const response = await request.json();

        //     if (!response.success) {
        //       throw new ServerError(400, "The party is at max capacity, please refresh until an extra spot opens up.");
        //     }

        //     return true;
        //   }
        // }

        return sequence;
    }

    private releaseAvatar(client: Client) {
        const key = this.avatarKeys.get(client);
        if (!key) return;
        this.avatarKeys.delete(client);
        if (avatars.get(key)?.client === client) avatars.delete(key);
    }

    private claimAvatar(client: Client, account: string, sequence: number, options?: JoinParams) {
        const label = this.metadata.spaceId;
        if (!label) return;
        const id = /^0x[0-9a-f]{40}$/i.test(account) ? account.toLowerCase() : account;
        const key = JSON.stringify([label, id]);
        const previous = avatars.get(key);
        if (previous?.client === client) return;
        if (previous && (previous.arrival > sequence || (options?.reconnect === true && previous.client.readyState === SOCKET_OPEN))) {
            throw new ServerError(MATCH_REPLACED, "This account is already playing in another window.");
        }
        this.releaseAvatar(client);
        this.avatarKeys.set(client, key);
        avatars.set(key, { room: this, client, arrival: sequence });
        if (!previous) return;

        // WebSocket close is asynchronous. Stop accepting packets and
        // remove the old visit before publishing the replacement avatar.
        // Only a reload with the same seat key may inherit a live match.
        const session = previous.client.sessionId;
        const matchKey = options?.matchKey;
        const resume = previous.room === this && typeof matchKey === "string" && !!matchKey &&
            (this.matchChannel?.roster.bySession(session)?.key === matchKey ||
             this.matchTables?.tables.memberOf(session)?.id === seatId(matchKey));
        previous.client.state = ClientState.LEAVING;
        previous.room.removeVisit(previous.client, !resume);
        // Legacy gallery clients recognize a statusless close as replacement.
        previous.client.leave(isGameRoom(label) ? MATCH_REPLACED : undefined);
    }

    async onJoin(client: Client, options: JoinParams, sequence: number) {
        // A mod-check failure (API hiccup) must not block the join itself.
        let isMod = false;
        const game = isGameRoom(this.metadata.spaceId);

        try {
            isMod = game ? isSiteAdmin(options.userId, options.proof) : await checkIsMod(options.userId, this.metadata.exhibitId, options.token);
        } catch (err) {
            console.log("checkIsMod failed onJoin", err);
        }

        if (client.state === ClientState.LEAVING || client.readyState !== SOCKET_OPEN) return;

        const player = new Player(client);

        // A commerce room's shared schema carries only the visit identifier.
        // Its verified account mapping lives in the private room handler.
        player.assign({
            userId: this.gameSocial?.enabled ? client.sessionId : options.userId,

            username: options.username,

            avatar: options.avatar,

            sessionId: client.sessionId,

            isAdmin: isMod,

            space: options.currentSpace || "",

            positionX: Number(options.position.x),

            positionY: Number(options.position.y),

            positionZ: Number(options.position.z),

            rotation: Number(options.rotationY),

            walletId: this.gameSocial?.enabled ? "" : options.userId,

            VRM: options.VRM,
        });

        const account = game ? verifiedMember(options, Date.now())?.account : galleryAccount(options.userId, options.token);
        if (account) this.claimAvatar(client, account, sequence, options);

        // A copied party key cannot displace another account's verified
        // avatar. A legitimate takeover already released that session.
        if (options.matchKey && this.matchChannel) {
            const occupied = this.matchChannel.roster.members.find((m) => m.key === options.matchKey && m.state === "here");
            const owner = occupied && this.clients.find((c) => c.sessionId === occupied.session);
            if (owner && this.avatarKeys.has(owner)) options = { ...options, matchKey: undefined };
        }
        this.state.extendedPlayers.set(client.sessionId, player);
        if (this.stopCounting) this.people.set(client.sessionId, readPerson(options, account));

        // Tell existing clients to bring up a voice peer connection to the
        // newcomer. The joiner derives its own initial roster from
        // state.players (already synced before any message is delivered).
        this.broadcast("rtc-join", { sessionId: client.sessionId }, { except: client });

        this.matchChannel?.join(client, options);

        this.matchTables?.join(client, options);
        this.gameSocial?.join(client, options);

        LOGS.roomOnJoin(player, "cyber");
    }

    async onLeave(client: Client, consented: boolean) {
        this.removeVisit(client, consented);
    }

    private removeVisit(client: Client, consented: boolean) {
        this.releaseAvatar(client);
        const player = this.state.players.get(client.sessionId);
        if (!player) return; // Already cleaned up during replacement.
        this.broadcast("rtc-leave", { sessionId: client.sessionId }, { except: client });

        this.matchChannel?.leave(client, consented);

        this.matchTables?.leave(client, consented);
        this.gameSocial?.leave(client);
        this.people.delete(client.sessionId);

        // Session-keyed realtime data is not part of the schema player.
        this.userAttributes.delete(client.sessionId);
        this.chatRate.delete(client.sessionId);
        this.rtcRate.delete(client.sessionId);
        this.voice?.leave(client.sessionId);

        LOGS.roomOnLeave(player);
        this.state.extendedPlayers.delete(client.sessionId);
    }

    onError(err: any) {
        console.log("err", err);
    }

    async onDispose() {
        for (const client of this.avatarKeys.keys()) this.releaseAvatar(client);
        this.gameSocial?.dispose();
        this.stopCounting?.();
        // The match channel (and its physics world) goes first, whatever
        // the players count does.
        try {
            this.matchChannel?.dispose();
        } catch (err) {
            console.log("matchChannel dispose failed", err);
        }

        try {
            this.matchTables?.dispose();
        } catch (err) {
            console.log("matchTables dispose failed", err);
        }

        try {
            await this.playersCount.dispose();
        } catch (err) {
            console.log("playersCount dispose failed", err);
        }

        this.userAttributes.clear();
        this.channelAttributes.clear();
        this.chatRate.clear();
        this.rtcRate.clear();

        LOGS.roomOnDispose({
            metadata: this.metadata,

            clients: this.clients,

            roomId: this.roomId,
        });
    }
}
