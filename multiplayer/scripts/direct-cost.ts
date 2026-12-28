// Run from multiplayer/ with node -r ts-node/register scripts/direct-cost.ts
import assert from "node:assert/strict";
import { getMessageBytes, Protocol } from "@colyseus/core/build/Protocol";
import type { Client, Room } from "colyseus";
import { encodePacket, type Packet } from "../../frontend/features/games/room/matchWire";
import { MatchChannel } from "../src/rooms/cyber/events/MatchChannelHandler";
import { MATCH_PLAYER_SEATS } from "../src/rooms/cyber/match/limits";

const frame = getMessageBytes[Protocol.ROOM_DATA];
const kind = "game-match";

function measure(occupants: number) {
    let out = 0;
    const recipients: number[] = [];
    const clients = Array.from({ length: occupants }, (_, i) => ({
        sessionId: "client-" + i,
        send(type: string, body: unknown) {
            assert.notEqual(type, "game-match-limit");
            if (type !== kind) return;
            recipients.push(i);
            out += frame(type, body).byteLength;
        },
    })) as Client[];
    let relay: (client: Client, packet: Packet) => void;
    const room = {
        clients,
        clock: { setInterval: () => ({ clear() {} }) },
        onMessage(type: string, fn: typeof relay) {
            if (type === kind) relay = fn;
        },
    } as unknown as Room;
    const channel = MatchChannel.for(room, "oncyber-test-party-0123456789abcdef");
    clients.forEach((c, i) => channel.join(c, { matchKey: "test-match-key-00-" + i }));
    const players = channel.roster.members.filter((m) => m.seat === "player").length;
    assert.equal(players, Math.min(MATCH_PLAYER_SEATS, occupants));
    assert.equal(channel.roster.members.length, occupants);

    // Measure one representative tick per route, then scale by send rate.
    function sample(targeted: boolean) {
        out = 0;
        let deliveries = 0,
            hostUpload = 0,
            room = 0,
            peer = 0,
            residual = 0;
        for (let i = 0; i < players; i++) {
            const hz = i === 0 ? 25 : 28;
            const state = i === 0 ? ["s", 101, Array.from({ length: players }, (_, k) => [k, 450 + k, -240, 8, 1, 0])] : ["i", 101, [40, -80, 2, "000100000000000", 0, 0, 0]];
            const data = [1500, 0, state];
            const packet = targeted && i ? { data, to: channel.roster.host } : { data };
            const start = out;
            recipients.length = 0;
            relay(clients[i], packet);
            assert.deepEqual(recipients, packet.to ? [0] : clients.flatMap((_, j) => (i === j ? [] : [j])));
            deliveries += recipients.length * hz;
            room += (out - start) * hz;
            // Healthy links still route broadcasts via the room with watchers.
            const viaRoom = !packet.to && players < occupants;
            const bytes = viaRoom ? frame(kind, packet).byteLength : encodePacket(data)!.byteLength * recipients.length;
            if (viaRoom) residual += (out - start) * hz;
            else peer += bytes * hz;
            if (!i) hostUpload = bytes * hz;
        }
        return { deliveries, room, peer, hostUpload, residual };
    }
    const broadcast = sample(false);
    const targeted = sample(true);
    channel.dispose();
    const hour = (bps: number) => ((bps * 3600) / 1e6).toFixed(2);
    console.log([occupants, players, (players * (players - 1)) / 2, broadcast.deliveries, targeted.deliveries, ...[broadcast.room, targeted.room, targeted.residual, targeted.peer, targeted.hostUpload].map(hour)].join(" "));
}

console.log("members players pairs fanout/s targeted/s roomMB targetedMB residualMB peerMB hostMB");
[2, 4, 8, 16, 32].forEach(measure);
