import assert from "assert";
import { getMessageBytes, Protocol } from "colyseus";
import { createRelayMetrics, metricGame } from "../src/rooms/cyber/match/transportMetrics";

describe("game transport metrics", () => {
    it("aggregates actual Colyseus outgoing message bytes times recipients, not raw payloads or identities", () => {
        let time = 0;
        const records: any[] = [];
        const metrics = createRelayMetrics({ now: () => time, log: (record) => records.push(record) });
        const inbound = { data: [1, 0, "private"] },
            outbound = ["private-id", inbound.data];
        metrics.relay("hotfoot", "game-match", inbound, outbound, 3);
        metrics.relay("hotfoot", "game-match", inbound, outbound, 1);
        metrics.reject("hotfoot", "game-match");
        time = 60000;
        metrics.flush();
        assert.equal(records.length, 2);
        assert.equal(records[0].egressDeliveries, 4);
        assert.equal(records[0].egressMessageBytes, getMessageBytes[Protocol.ROOM_DATA]("game-match", outbound).byteLength * 4);
        assert.equal(records[0].ingressPackets, 2);
        assert.equal(records[0].rejected, 1);
        assert(!JSON.stringify(records).includes("private"));
        time += 60000;
        metrics.flush();
        assert.equal(records.length, 2);
    });
    it("measures connected client time even when all gameplay bypasses the server", () => {
        let time = 0;
        const records: any[] = [];
        const metrics = createRelayMetrics({ now: () => time, log: (r) => records.push(r) });
        metrics.presence("hotfoot", "game-match", 2);
        time = 30_000;
        metrics.presence("hotfoot", "game-match", -1);
        time = 60_000;
        metrics.flush();
        assert.equal(records[0].connectedClientMs, 90_000);
        assert.equal(records[0].peakClients, 2);
        assert.equal(records[0].egressMessageBytes, 0);
        time = 120_000;
        metrics.flush();
        assert.equal(records[2].connectedClientMs, 60_000);
        assert.equal(records[2].peakClients, 1);
    });
    it("keeps party identifiers out of metric dimensions", () => {
        assert.equal(metricGame("oncyber-hotfoot-party-secret-token-1234567"), "hotfoot");
        assert.equal(metricGame("oncyber-luna-luna-1987-social-v1"), "luna-luna-1987");
        assert.equal(metricGame("unknown-room"), "unknown");
    });
});
