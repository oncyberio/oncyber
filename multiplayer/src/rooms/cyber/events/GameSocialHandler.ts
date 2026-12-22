import type { Client, Room } from "colyseus";
import { commerceSecret, sameAccount, sealRoomProof, verifiedMember } from "../../../identity/gameCommerce";
import { isGameRoom } from "../match/limits";
import { PacketBudget } from "../match/roster";
import { ROUND_MS, TargetRound } from "../match/targets";

const CHANNEL = "game-social";
const validId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,96}$/.test(id);

/** The trusted room label determines the game, including any branch suffix.
 * A party whose label could also name another room cannot issue proofs. */
function gameId(label: string) {
    if (!isGameRoom(label)) return;
    const shared = /^oncyber-([a-z0-9][a-z0-9-]{0,62})-social-v1$/.exec(label);
    let game = shared?.[1];
    for (let at = label.indexOf("-party-"); at >= 0; at = label.indexOf("-party-", at + 1)) {
        const slug = label.slice("oncyber-".length, at);
        if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(slug) || !/^[A-Za-z0-9_-]{16,80}$/.test(label.slice(at + 7))) continue;
        if (game) return;
        game = slug;
    }
    return game;
}

type Member = {
    client: Client;
    account: string;
    expiresAt: number;
    nextRound: number;
    round?: TargetRound;
};

/** Private request/reply on the host's room connection. No tokens, balances
 * or payment events enter the roster, game frame or table relay. */
export class GameSocialHandler {
    // A room cannot begin issuing proofs halfway through an unmasked visit.
    readonly enabled = !!commerceSecret();
    private members = new Map<string, Member>();
    private limits = new WeakMap<Client, { budget: PacketBudget; quietUntil: number }>();

    private constructor(private room: Room, private game: string) {
        room.onMessage(CHANNEL, (client, data) => this.receive(client, data, Date.now()));
    }

    static for(room: Room, label: string) {
        const game = gameId(label);
        return game ? new GameSocialHandler(room, game) : null;
    }

    join(client: Client, options: JoinParams) {
        if (!this.enabled || !validId(client.sessionId)) return;
        const member = verifiedMember(options, Date.now());
        if (member) this.members.set(client.sessionId, { client, ...member, nextRound: 0 });
    }

    leave(client: Client) {
        if (this.members.get(client.sessionId)?.client === client) this.members.delete(client.sessionId);
        this.limits.delete(client);
    }

    dispose() {
        this.members.clear();
    }

    private receive(client: Client, data: unknown, now: number) {
        if (!data || typeof data !== "object" || Array.isArray(data)) return;
        const proto = Object.getPrototypeOf(data);
        if (proto !== null && proto !== Object.prototype) return;
        const { op, request, target, round, index, x, y } = data as Record<string, unknown>;
        if (typeof request !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(request)) return;
        const error = (reason: "unavailable" | "invalid" | "limited") => client.send(CHANNEL, { request, op: "error", reason });
        let limit = this.limits.get(client);
        if (!limit) {
            limit = { budget: new PacketBudget(5, 10, now), quietUntil: 0 };
            this.limits.set(client, limit);
        }
        if (!limit.budget.take(now)) {
            if (now < limit.quietUntil) return;
            limit.quietUntil = now + 1000;
            return error("limited");
        }

        const room = this.room.roomId;
        const session = client.sessionId;
        const member = this.members.get(session);
        const secret = commerceSecret();
        if (!secret || !validId(room) || member?.client !== client || member.expiresAt <= now) return error("unavailable");

        const game = this.game;
        const account = member.account;
        const fields = Object.keys(data).length;
        if (op === "pair") {
            if (fields !== 3 || !validId(target)) return error("invalid");
            const peer = this.members.get(target);
            if (!peer || peer.expiresAt <= now || sameAccount(account, peer.account)) return error("unavailable");
            const proof = sealRoomProof(secret, { game, room, account, session, target, recipient: peer.account }, { kind: "pair" }, now, Math.min(member.expiresAt, peer.expiresAt));
            return client.send(CHANNEL, { op, request, proof });
        }

        if (op === "start" && fields === 2) {
            if (now < member.nextRound) return error("limited");
            member.nextRound = now + ROUND_MS;
            member.round = new TargetRound(now);
            return client.send(CHANNEL, { request, ...member.round.target(now) });
        }

        const active = member.round;
        if (!active || round !== active.id) return error("invalid");
        const expired = now >= active.started + ROUND_MS;
        if (op === "shoot" && fields === 6) {
            if (!expired && !active.shoot(index, x, y, now)) return error("invalid");
            if (!expired && !active.complete) return client.send(CHANNEL, { request, ...active.target(now) });
        } else if (fields !== 3 || (op !== "finish" && op !== "cancel")) return error("invalid");

        // Consume before sending, even when the visitor drops mid-response.
        // The API must also consume this same round ID with its ledger entry.
        delete member.round;
        const end = active.end();
        const proof = active.complete && !expired && end.score >= 4 ? sealRoomProof(secret, { game, room, account, session, target: session, recipient: account }, { kind: "reward", activity: "targets-v1", id: active.id, score: end.score }, now, member.expiresAt) : undefined;
        client.send(CHANNEL, { request, ...end, ...(proof && { proof }) });
    }
}
