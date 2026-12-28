// node -r ts-node/register --test scripts/field/probe.test.ts
import { strict as assert } from "node:assert";
import { test, type TestContext } from "node:test";
import { decodePacket, encodePacket } from "../../../frontend/features/games/room/matchWire";
import { createProbe } from "./probe";

test("one click measures both directions, separates echo and forward loss and supports reruns", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
    t.mock.method(performance, "now", () => Date.now());
    const advance = (ms: number) => {
        for (let i = 0; i < ms; i++) t.mock.timers.tick(1);
    };
    const endpoints = [{}, {}] as Record<string, RTCDataChannel>[];
    const reports: any[][] = [[], []];
    let losePacket = true,
        loseEcho = true,
        eventDelay = 5,
        disconnect = false;
    const [a, b] = endpoints.map((channels, i) => {
        const pc = {
            createDataChannel(label: string, opts: RTCDataChannelInit) {
                const reliable = label === "events";
                assert.equal(opts.id, Number(reliable));
                assert.equal(opts.ordered, reliable);
                assert.equal(opts.negotiated, true);
                assert.equal(opts.maxRetransmits, reliable ? undefined : 0);
                return (channels[label] = {
                    readyState: "open",
                    bufferedAmount: 0,
                    send(data: string | ArrayBuffer) {
                        if (disconnect) return;
                        if (!i && !reliable && losePacket && typeof data !== "string") {
                            losePacket = false;
                            return;
                        }
                        if (!i && !reliable && loseEcho && typeof data === "string") {
                            loseEcho = false;
                            return;
                        }
                        setTimeout(
                            () => {
                                const peer = endpoints[1 - i][label];
                                peer.onmessage!({ data } as MessageEvent);
                                // Duplicate and corrupt deliveries must never inflate counts.
                                if (!reliable) {
                                    peer.onmessage!({ data } as MessageEvent);
                                    peer.onmessage!({
                                        data: new ArrayBuffer(1),
                                    } as MessageEvent);
                                }
                            },
                            i && reliable ? eventDelay : 5
                        );
                    },
                } as RTCDataChannel);
            },
        };
        return createProbe(pc as RTCPeerConnection, (data) => reports[i].push(data));
    });
    a.start();
    assert.equal(a.ready(), false);
    advance(17000);
    for (const [report] of reports) {
        assert.equal(report.status, "complete");
        assert.equal(report.state.sent, 420);
        assert.equal(report.events.sent, 30);
        assert.equal(report.state.rttMs.p99, 10);
        assert.equal(report.events.rttMs.p95, 10);
        assert.equal(report.state.echoed, 419);
    }
    assert.equal(reports[0][0].input.delivered, 209);
    assert.equal(reports[0][0].input.lossPct, 0.48);
    assert.equal(reports[1][0].input.delivered, 210);
    assert.equal(reports[1][0].input.lossPct, 0);
    assert.equal(reports[1][0].input.echoed, 209);
    assert.equal(reports[1][0].input.echoLossPct, 0.48);
    assert.equal(reports[0][0].snapshot.sentBytes, reports[1][0].snapshot.receivedBytes);
    b.start();
    a.start();
    advance(17000);
    for (const list of reports) {
        assert.equal(list.length, 2);
        assert.equal(list[1].status, "complete");
        assert.equal(list[1].state.sent, 420);
        assert.equal(list[1].events.delivered, 30);
        assert.equal(list[1].state.echoLossPct, 0);
    }
    b.start();
    advance(100);
    a.stop();
    advance(100);
    assert.ok(a.ready() && b.ready());
    assert.equal(reports[1][2].status, "stopped");
    assert.equal(reports[1][2].state.echoLossPct, null);
    disconnect = true;
    a.start();
    advance(20000);
    assert.equal(reports[0][3].status, "timeout");
    assert.equal(reports[0][3].state.lossPct, null);
    // Force equal start IDs, with B's state reaching A before B's start.
    disconnect = false;
    eventDelay = 20;
    t.mock.method(crypto, "getRandomValues", () => new Uint32Array([0]));
    a.start();
    b.start();
    advance(17000);
    for (const list of reports) {
        const report = list[list.length - 1];
        assert.equal(report.status, "complete");
        assert.equal(report.state.delivered, 420);
        assert.equal(report.state.received, 420);
    }
});

// Drive the other peer by hand to control cross-channel ordering.
function responder(t: TestContext, foreground = true) {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
    t.mock.method(performance, "now", () => Date.now());
    const reports: any[] = [];
    const channels: Record<string, RTCDataChannel> = {};
    const sent: Record<string, (string | ArrayBuffer)[]> = {
        state: [],
        events: [],
    };
    const pc = {
        createDataChannel(label: string) {
            return (channels[label] = {
                readyState: "open",
                bufferedAmount: 0,
                send(data: string | ArrayBuffer) {
                    sent[label].push(data);
                },
            } as RTCDataChannel);
        },
    };
    const probe = createProbe(
        pc as RTCPeerConnection,
        (report) => reports.push(report),
        () => foreground
    );
    const receive = (label: string, data: unknown) => channels[label].onmessage!({ data } as MessageEvent);
    receive("events", "start:1");
    return { sent, receive, reports, channels, probe };
}

test("a stall skips slots without bursts or inflating network loss", (t) => {
    const { channels, receive, reports, sent } = responder(t);
    t.mock.timers.tick(1000);
    assert.equal(sent.state.length, 2);
    assert.equal(sent.events.length, 3); // go + two event frames
    Object.assign(channels.state, { bufferedAmount: 8192 });
    t.mock.timers.tick(36);
    Object.assign(channels.state, { bufferedAmount: 0 });
    for (let i = 1036; i < 15000; i++) t.mock.timers.tick(1);
    receive("events", "end:1");
    receive("events", "counts:1:197:195:29");
    t.mock.timers.tick(1000);
    const [report] = reports;
    assert.equal(report.status, "complete");
    assert.equal(report.input.dropped, 13);
    assert.equal(report.snapshot.dropped, 15);
    assert.equal(report.state.dropped, 28);
    assert.equal(report.state.sent, 392);
    assert.equal(report.state.lossPct, 0);
    assert.equal(report.state.queueBytes.max, 8192);
    assert.equal(report.events.dropped, 1);
    assert.equal(report.events.sent, 29);
});

test("rejects inconsistent counts even when a state ACK arrives later", (t) => {
    const { receive, reports } = responder(t);
    t.mock.timers.tick(15000);
    receive("events", "end:1");
    receive("events", "counts:1:0:0:0");
    receive("state", "r513");
    t.mock.timers.tick(1000);
    assert.equal(reports.length, 1);
    assert.equal(reports[0].status, "error");
    assert.equal(reports[0].state.lossPct, null);
});

test("ignores malformed ACKs, stale frames and wrong fixtures or streams", (t) => {
    const { receive, reports, sent } = responder(t);
    receive("state", "r0513");
    receive("state", "a513");
    receive("state", "r514"); // not yet sent
    receive("state", sent.events[1]);
    receive("events", sent.state[0]);
    receive("state", encodePacket([513, 0, ["wrong"]]));
    receive("state", encodePacket([1025, 0, decodePacket(sent.state[0])![2]]));
    assert.equal(sent.state.length, 1);
    assert.equal(sent.events.length, 2);
    t.mock.timers.tick(12);
    receive("state", "r513");
    receive("state", sent.state[0]);
    receive("state", sent.state[0]);
    receive("events", "stop:1");
    const [report] = reports;
    assert.equal(report.state.received, 1);
    assert.equal(report.events.received, 0);
    assert.equal(report.state.echoed, 1);
    assert.equal(report.state.rttMs.p50, 12);
    assert.deepEqual(sent.state.slice(1), ["r513"]);
});

test("a hidden responder declines a remote run and cannot start its own", (t) => {
    const { sent, probe, channels } = responder(t, false);
    probe.start();
    assert.equal(probe.running(), false);
    assert.deepEqual(sent, { state: [], events: ["stop:1"] });
    assert.equal(probe.closed(), false);
    Object.assign(channels.events, { readyState: "closed" });
    assert.equal(probe.closed(), true);
});
