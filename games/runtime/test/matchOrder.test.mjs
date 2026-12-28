// Direct links and the room carry one match at once, so a state and an event
// can overtake one another and a state can be lost. A channel with `order`
// (the party link's and the matchmaker's) hides all of that from the game.
import assert from "node:assert/strict";
import test from "node:test";
import { MATCH_MAX_BYTES, createMatchChannel } from "../src/match.ts";

/** Two or more players. Nothing arrives until the test says so. */
function players(...ids) {
    const clock = { time: 1000 };
    const out = {};
    for (const id of ids) {
        const sent = [];
        const got = [];
        const channel = createMatchChannel({
            now: () => clock.time,
            post: (packet, to, sure) => sent.push({ packet, to, sure }),
            order: {
                self: () => id,
                deliver: ({ data }) => got.push(data),
            },
        });
        out[id] = { channel, sent, got };
    }
    const wait = (ms) => (clock.time += ms);
    return { ...out, wait };
}
/** Puts one value on the wire and returns its packet. */
function say(player, kind, value, to, options) {
    player.channel[kind](value, to, options);
    const { length } = player.sent;
    player.channel.pump();
    assert.equal(player.sent.length, length + 1);
    return player.sent.at(-1).packet;
}

test("a state waits for the event sent before it, whichever comes first", () => {
    const { a, b, wait } = players("a", "b");
    b.channel.accept("a", say(a, "state", "s1"));
    wait(40);
    const goal = say(a, "event", "goal");
    wait(40);
    const s2 = say(a, "state", "s2");
    wait(40);
    const s3 = say(a, "state", "s3");
    b.channel.accept("a", s2);
    b.channel.accept("a", s3);
    assert.deepEqual(b.got, ["s1"]);
    b.channel.accept("a", goal);
    // Only the newest of what waited.
    assert.deepEqual(b.got, ["s1", "goal", "s3"]);
});

test("a state older than an event already handed over is dropped", () => {
    const { a, b, wait } = players("a", "b");
    const s1 = say(a, "state", "s1");
    wait(40);
    b.channel.accept("a", say(a, "event", "goal"));
    b.channel.accept("a", s1);
    assert.deepEqual(b.got, ["goal"]);
    assert.equal(b.channel.stats.stale, 1);
});

test("an event that never comes holds states back a second and a half at most", () => {
    const { a, b, wait } = players("a", "b");
    b.channel.accept("a", say(a, "state", "s1"));
    wait(40);
    say(a, "event", "refused by the room");
    for (let i = 0; i < 5; i++) {
        wait(400);
        b.channel.accept("a", say(a, "state", "later" + i));
    }
    assert.deepEqual(b.got, ["s1", "later4"]);
    // And with nothing more to hear, the game's own frames let it go.
    say(a, "event", "refused too");
    wait(40);
    b.channel.accept("a", say(a, "state", "last"));
    wait(1500);
    b.channel.pump();
    assert.equal(b.got.at(-1), "last");
});

test("the very first event is waited for too, but a late arrival waits for it only briefly", () => {
    const { a, b, c, wait } = players("a", "b", "c");
    const start = say(a, "event", "start");
    wait(40);
    const s = say(a, "state", "s");
    b.channel.accept("a", s);
    c.channel.accept("a", s); // c arrived after the event
    b.channel.accept("a", start);
    assert.deepEqual(b.got, ["start", "s"]);
    assert.deepEqual(c.got, []);
    wait(300);
    c.channel.pump();
    assert.deepEqual(c.got, ["s"]);
    c.channel.accept("a", say(a, "state", "s2"));
    assert.deepEqual(c.got, ["s", "s2"]);
});

test("an event to one member holds back only that member", () => {
    const { a, b, c, wait } = players("a", "b", "c");
    const s1 = say(a, "state", "s1");
    b.channel.accept("a", s1);
    c.channel.accept("a", s1);
    wait(40);
    const secret = say(a, "event", "for b", "b");
    wait(40);
    const s2 = say(a, "state", "s2");
    b.channel.accept("a", s2);
    c.channel.accept("a", s2);
    assert.deepEqual(b.got, ["s1"]);
    assert.deepEqual(c.got, ["s1", "s2"]);
    b.channel.accept("a", secret);
    assert.deepEqual(b.got, ["s1", "for b", "s2"]);
});

test("the last state goes once more, surely, and is news only to whoever lost it", () => {
    const { a, b, c, wait } = players("a", "b", "c");
    b.channel.accept("a", say(a, "state", "board")); // c's copy is lost
    wait(100);
    assert.equal(a.channel.pump(), 0);
    wait(150);
    assert.equal(a.channel.pump(), 1);
    const again = a.sent.at(-1);
    assert.equal(again.sure, true);
    b.channel.accept("a", again.packet);
    c.channel.accept("a", again.packet);
    assert.deepEqual(b.got, ["board"]);
    assert.deepEqual(c.got, ["board"]);
    wait(5000);
    assert.equal(a.channel.pump(), 0);
});

test("a hand dealt to one player is repeated even while states go to all", () => {
    const { a, b, wait } = players("a", "b");
    const hand = say(a, "state", "cards", "b");
    for (let i = 0; i < 10; i++) {
        wait(40);
        a.channel.state("table" + i);
        a.channel.pump();
    }
    assert.ok(hand);
    for (const { packet } of a.sent.slice(1)) b.channel.accept("a", packet);
    assert.equal(b.got.filter((x) => x === "cards").length, 1);
});

test("a steady sender repeats nothing and adds nothing to its packets", () => {
    const { a, wait } = players("a");
    for (let i = 0; i < 90; i++) {
        a.channel.state(i);
        a.channel.pump();
        wait(34);
    }
    assert.equal(a.sent.length, 90);
    assert.ok(a.sent.every(({ packet, sure }) => packet.length === 3 && !sure));
});

test("last words are sent surely, with what went out a moment before", () => {
    const { a, b, wait } = players("a", "b");
    say(a, "state", "final"); // lost
    wait(16);
    a.channel.event("over");
    a.channel.flush();
    const [, over, again] = a.sent;
    assert.equal(again.sure, true);
    b.channel.accept("a", over.packet);
    b.channel.accept("a", again.packet);
    assert.deepEqual(b.got, ["over", "final"]);
    a.channel.state("bye");
    a.channel.flush();
    assert.equal(a.sent.at(-1).sure, true);
});

test("a loose state waits for nothing, is dropped for nothing and goes once", () => {
    const { a, b, wait } = players("a", "b");
    b.channel.accept("a", say(a, "state", "in1", undefined, { loose: true }));
    wait(40);
    const early = say(a, "state", "in2", undefined, { loose: true });
    wait(40);
    const check = say(a, "event", "checkpoint");
    wait(40);
    const late = say(a, "state", "in3", undefined, { loose: true });
    wait(400);
    assert.equal(a.channel.pump(), 0);
    b.channel.accept("a", check);
    b.channel.accept("a", early);
    b.channel.accept("a", late);
    assert.deepEqual(b.got, ["in1", "checkpoint", "in2", "in3"]);
});

test("a value that only just fits is sent without its order, never refused", () => {
    const { a, wait } = players("a");
    say(a, "event", "e");
    wait(40);
    const packet = say(a, "state", "x".repeat(MATCH_MAX_BYTES - 9));
    assert.equal(packet.length, 3);
    assert.equal(a.channel.stats.dropped, 0);
});

test("a build from before this reads the same value from the same packet", () => {
    const { a, wait } = players("a");
    say(a, "event", "e");
    wait(40);
    const old = createMatchChannel({ post() {} });
    const packet = say(a, "state", { score: 1 });
    assert.equal(packet.length, 4);
    assert.deepEqual(old.receive("a", packet).data, { score: 1 });
});

test("lost, late and crossed at random, each sender still reads in order", () => {
    let seed = 7;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const { a, b, wait } = players("a", "b");
    const wire = [];
    let time = 0;
    let sent = 0;
    let n = 0;
    const events = [];
    for (let frame = 0; frame < 6000; frame++) {
        wait(16);
        time += 16;
        // The page: states straight, one in ten lost. Events and what must
        // arrive by the room, slower, in order.
        if (frame < 5800) {
            if (frame % 2 === 0) a.channel.state(["s", ++n]);
            if (random() < 0.03) {
                a.channel.event(["e", ++n]);
                events.push(n);
            }
        }
        a.channel.pump();
        for (; sent < a.sent.length; sent++) {
            const { packet, sure } = a.sent[sent];
            if (packet[1] === 1 || sure)
                wire.push({ at: time + 90, packet, room: sent });
            else if (random() > 0.1)
                wire.push({ at: time + 20 + random() * 60, packet });
        }
        wire.sort((x, y) => x.at - y.at || x.room - y.room);
        while (wire.length && wire[0].at <= time)
            b.channel.accept("a", wire.shift().packet);
        b.channel.pump();
    }
    assert.deepEqual(
        b.got.filter(([kind]) => kind === "e").map(([, i]) => i),
        events
    );
    // Events leave ahead of a state of the same frame, so compare what was
    // handed over with the order the packets left in.
    const states = b.got.filter(([kind]) => kind === "s").map(([, i]) => i);
    assert.ok(states.length > 2000);
    assert.ok(states.every((i, at) => !at || i > states[at - 1]));
    assert.equal(states.at(-1), n);
    let newest = 0;
    const order = new Map(
        a.sent.map(({ packet }) => [packet[2][1], packet[0]])
    );
    for (const [, value] of b.got) {
        const seq = order.get(value);
        assert.ok(seq > newest, `${value} out of order`);
        newest = seq;
    }
});
