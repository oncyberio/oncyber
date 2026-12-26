// Finding a match without watching a countdown: a seat kept for as long as
// it takes (`wait`), the page's "Find match" and "Cancel", and playing the
// same people again. The rules are tables.ts, the helper matchmaking.ts.
import assert from "node:assert/strict";
import test from "node:test";
import {
    MatchTables,
    TABLE_GRACE_MS,
    TABLE_REMATCH_GRACE_MS,
    TABLE_REMATCH_HOLD_MS,
    TABLE_REMATCH_MS,
    readTableOptions,
} from "../src/tables.ts";
import { createLocalTables, createMatchmaker } from "../src/matchmaking.ts";

const profile = (name) => ({ name, pfp: "", avatarUrl: "" });
function room(names) {
    const tables = new MatchTables(() => 0.5);
    names.forEach((name) => tables.enter(name, "", profile(name)));
    return tables;
}
const ids = (table) => table.members.map((m) => m.id);

/** Players in one room in memory, on a clock the test moves. */
function party(names, options = {}) {
    let time = 0;
    const local = createLocalTables(() => time);
    const players = names.map((name) => {
        const transport = local.connect(name, name);
        const maker = createMatchmaker({
            activity: "duel",
            max: 2,
            ...options,
            transport,
            now: () => time,
        });
        const seen = [];
        for (const type of ["start", "end", "refused", "find"])
            maker.on(type, (value) => seen.push([type, value?.why]));
        return { name, maker, transport, seen };
    });
    const advance = (ms) => {
        for (const until = time + ms; time < until; ) {
            time += 250;
            players.forEach((p) => p.maker.update());
        }
    };
    return { local, players, advance };
}

/** A page around one game, spoken to by hand. */
function page(options = {}) {
    let time = 0;
    let hear = () => {};
    const sent = [];
    const maker = createMatchmaker({
        ...options,
        now: () => time,
        transport: {
            send: (kind, data) => sent.push(data),
            listen: (handler) => ((hear = handler), () => {}),
        },
    });
    const seen = [];
    for (const type of ["start", "end", "refused", "find"])
        maker.on(type, (value) => seen.push([type, value?.why]));
    sent.length = 0;
    return {
        maker,
        sent,
        seen,
        hear: (data) => hear("table", data),
        idle: (more) =>
            hear("table", { state: { activity: "", phase: "idle", ...more } }),
        at: (ms) => ((time = ms), maker.update()),
    };
}
const seated = (more = {}) => ({
    state: {
        activity: "",
        phase: "gathering",
        table: "t1",
        self: "a",
        host: "a",
        min: 2,
        max: 2,
        open: true,
        members: [{ id: "a", session: "a", name: "Ada", state: "here" }],
        ...more,
    },
});

test("whoever asked to wait keeps their seat when nobody comes", () => {
    const t = room(["a", "b", "c"]);
    const ask = { min: 2, max: 4, countdown: 10, wait: true };
    assert.equal(readTableOptions(ask).wait, true);
    assert.equal("wait" in readTableOptions({ wait: "yes" }), false);
    const table = t.join("a", ask, 0).changed[0];
    // No countdown while they are alone, an hour later either.
    assert.equal(t.view(table, 0).open, true);
    assert.deepEqual(t.tick(3_600_000), { changed: [], ended: [] });
    // Someone comes: now the game's own countdown runs, so others may too.
    t.join("b", ask, 3_600_000);
    assert.equal(t.view(table, 3_600_000).startsIn, 10_000);
    // They think again: back to waiting, not "alone".
    t.leave("b", 3_601_000);
    assert.equal(t.view(table, 3_601_000).open, true);
    t.join("c", ask, 3_700_000);
    assert.equal(t.tick(3_710_000).changed[0].phase, "playing");
});

test("a full table of people who waited starts after the grace", () => {
    const t = room(["a", "b"]);
    const ask = { min: 2, max: 2, countdown: 30, wait: true };
    t.join("a", ask, 0);
    const table = t.join("b", ask, 50_000).changed[0];
    assert.equal(table.startsAt, 50_000 + TABLE_GRACE_MS);
});

test("only those who didn't ask to wait are told they are alone", () => {
    const t = room(["a", "b"]);
    const ask = { min: 3, max: 4, countdown: 5 };
    t.join("a", { ...ask, wait: true }, 0);
    // b joins with the plain countdown, and gets it.
    const table = t.join("b", ask, 1000).changed[0];
    assert.equal(t.view(table, 1000).startsIn, 5000);
    const out = t.tick(6000);
    assert.deepEqual(ids(out.changed[0]), ["a"]);
    assert.equal(out.changed[0].startsAt, 0);
    assert.equal(out.ended[0].why, "alone");
    assert.deepEqual(
        out.ended[0].members.map((m) => m.id),
        ["b"]
    );
    const mail = t.announce(out, ["a", "b"], 6000);
    assert.deepEqual(
        mail.map(([to, m]) => [to, m.phase]),
        [
            ["a", "gathering"],
            ["b", "ended"],
        ]
    );
    // b is free to sit again; a never stood up.
    assert.equal(t.tableOf("b"), null);
    assert.equal(t.tableOf("a").id, table.id);
});

test("the helper keeps looking, and says so, until the match starts", () => {
    const { players, advance } = party(["ada", "bo"], { wait: true });
    const [ada, bo] = players;
    ada.maker.join();
    advance(120_000);
    assert.equal(ada.maker.state.phase, "gathering");
    assert.equal(ada.maker.state.looking, true);
    assert.equal(ada.maker.state.needed, 1);
    assert.deepEqual(ada.seen, []);
    bo.maker.join();
    assert.equal(ada.maker.state.needed, 0);
    // Still theirs to practise in: the match has not started.
    assert.equal(ada.maker.state.looking, true);
    advance(TABLE_GRACE_MS);
    assert.equal(ada.maker.state.phase, "playing");
    assert.equal(ada.maker.state.looking, false);
    assert.deepEqual(ada.seen, [["start", undefined]]);
});

test("the plain countdown still ends alone, and one join may ask to wait", () => {
    const { players, advance } = party(["ada"], { countdown: 3 });
    const [ada] = players;
    ada.maker.join();
    assert.equal(ada.maker.state.looking, false);
    advance(3000);
    assert.deepEqual(ada.seen, [["end", "alone"]]);
    ada.maker.join({ wait: true });
    advance(30_000);
    assert.equal(ada.maker.state.looking, true);
    ada.maker.leave();
    assert.equal(ada.maker.state.looking, false);
    assert.equal(ada.maker.state.phase, "idle");
});

test("a searcher who finds a match on stays in line for the next one", () => {
    const { players, advance } = party(["ada", "bo", "cy", "di"], {
        wait: true,
    });
    const [ada, bo, cy, di] = players;
    ada.maker.join();
    bo.maker.join();
    advance(TABLE_GRACE_MS);
    cy.maker.join();
    assert.equal(cy.maker.state.phase, "idle");
    assert.equal(cy.maker.state.busy, true);
    assert.equal(cy.maker.state.looking, true);
    assert.deepEqual(cy.seen, [], "turned down for now, and not told off");
    // di waits in line too, then thinks again.
    di.maker.join();
    di.maker.leave();
    assert.equal(di.maker.state.looking, false);
    advance(10_000);
    ada.maker.end();
    assert.equal(cy.maker.state.phase, "gathering");
    assert.equal(di.maker.state.phase, "idle");
});

test("a room from before `wait`: they sit down again and never notice", () => {
    const { maker, sent, seen, hear, idle } = page({ wait: true });
    idle();
    maker.join();
    assert.equal(sent.at(-1).wait, true);
    hear(seated({ open: false, startsIn: 3000 }));
    hear(seated({ phase: "ended", why: "alone" }));
    // The notice after it is about a table that is being asked for again.
    idle({ waiting: null });
    assert.equal(sent.filter((m) => m.op === "join").length, 2);
    assert.equal(maker.state.phase, "gathering");
    hear(seated({ table: "t2" }));
    assert.equal(maker.state.table, "t2");
    assert.equal(maker.state.looking, true);
    assert.deepEqual(seen, []);
});

test("a visitor sent to find a match is seated by itself", () => {
    const { maker, sent, seen, hear, idle } = page({ max: 2 });
    idle();
    // Another activity's visitor is not this matchmaker's.
    hear({ find: { activity: "boats" } });
    assert.equal(sent.length, 0);
    hear({ find: { activity: "" } });
    assert.deepEqual(seen, [["find", undefined]]);
    assert.equal(sent[0].op, "join");
    assert.equal(sent[0].wait, true);
    assert.equal(maker.state.looking, true);
    // Asked again (a page that reconnects): already seated.
    hear(seated());
    hear({ find: { activity: "" } });
    assert.equal(sent.length, 1);
});

test("a game may decide for itself what finding a match means", () => {
    const own = page({ find: false });
    own.idle();
    own.hear({ find: { activity: "" } });
    assert.deepEqual(own.seen, [["find", undefined]]);
    assert.deepEqual(own.sent, []);
    // A handler that sits them down is not asked twice.
    const both = page();
    both.idle();
    both.maker.on("find", () => both.maker.join());
    both.hear({ find: { activity: "" } });
    assert.equal(both.sent.length, 1);
    assert.equal(both.sent[0].wait, undefined);
});

test("stopping on the page gives the seat up and tells the game why", () => {
    const { maker, sent, seen, hear, idle } = page();
    idle();
    hear({ find: { activity: "" } });
    hear(seated());
    hear({ stop: { activity: "" } });
    assert.deepEqual(sent.at(-1), { op: "leave" });
    assert.deepEqual(seen.at(-1), ["end", "cancelled"]);
    assert.equal(maker.state.looking, false);
    idle();
    // Nothing to stop: nothing is said.
    hear({ stop: { activity: "" } });
    assert.equal(seen.length, 2);
    // A match that is on is not the page's to stop.
    hear(seated({ phase: "playing", open: false }));
    hear({ stop: { activity: "" } });
    assert.equal(maker.state.phase, "playing");
});

test("what is only for the page is said only when it differs", () => {
    const { maker, sent, idle } = page({ pill: false, rematch: false });
    idle();
    maker.join();
    assert.equal(sent[0].pill, false);
    assert.equal(sent[0].rematch, false);
});

/** A match between `names` that has just ended, at 1000 ms. */
function played(names, ask = {}, others = []) {
    const t = room([...names, ...others]);
    const all = [...names, ...others];
    for (const name of all) t.request(name, { op: "sync" }, all, 0);
    for (const name of names) t.join(name, { max: names.length, ...ask }, 0);
    t.start(names[0], 0);
    const mail = t.request(names[0], { op: "end" }, all, 1000);
    const table = mail[0][1].table;
    const press = (who, now, want) =>
        t.request(who, { op: "rematch", table, want }, all, now);
    return { t, all, mail, table, press };
}
const heard = (mail, who) => mail.filter(([to]) => to === who).at(-1)?.[1];

test("two players agree and play again, together and at once", () => {
    const { t, mail, press } = played(["a", "b"]);
    const { rematch } = heard(
        mail.filter(([, m]) => m.phase === "ended"),
        "a"
    );
    assert.deepEqual(rematch.wants, []);
    assert.equal(rematch.needs, 2);
    assert.equal(rematch.endsIn, TABLE_REMATCH_MS);
    // One asks: the other hears who, and nothing starts yet.
    const asked = press("b", 2000);
    assert.deepEqual(heard(asked, "a").rematch.wants, ["b"]);
    assert.equal(t.tables.length, 0);
    // Both: seated together with the grace, and no second countdown.
    const agreed = press("a", 3000);
    assert.equal(heard(agreed, "a").phase, "gathering");
    assert.equal(heard(agreed, "b").phase, "gathering");
    assert.equal(heard(agreed, "a").startsIn, TABLE_GRACE_MS);
    assert.equal(t.tick(3000 + TABLE_GRACE_MS).changed[0].phase, "playing");
    assert.equal(t.rematches.length, 0);
});

test("one alone gets no rematch, and it runs out", () => {
    const { t, all, press } = played(["a", "b"]);
    press("a", 2000);
    press("a", 2100);
    assert.deepEqual(t.rematches[0].wants, ["a"], "asked twice, counted once");
    assert.equal(t.tick(1000 + TABLE_REMATCH_MS - 1).ended.length, 0);
    const out = t.tick(1000 + TABLE_REMATCH_MS);
    const mail = t.announce(out, all, 1000 + TABLE_REMATCH_MS);
    assert.equal(heard(mail, "a").rematch.closed, "timeout");
    assert.equal(t.tables.length, 0);
    press("a", 1000 + TABLE_REMATCH_MS + 1);
    assert.equal(t.rematches.length, 0);
});

test("most agree: the last one gets a few seconds, then they go", () => {
    const { t, press } = played(["a", "b", "c"]);
    press("a", 2000);
    press("c", 3000);
    assert.equal(t.tick(3000 + TABLE_REMATCH_GRACE_MS - 1).changed.length, 0);
    const table = t.tick(3000 + TABLE_REMATCH_GRACE_MS).changed[0];
    assert.deepEqual(ids(table), ["a", "c"]);
    // b can still take the free seat, like anyone.
    assert.equal(t.join("b", {}, 12_000).changed[0].id, table.id);
});

test("a rematch needs as many as the game does", () => {
    const { t, press } = played(["a", "b", "c"], { min: 3 });
    press("a", 2000);
    press("b", 2000);
    assert.equal(t.tick(2000 + TABLE_REMATCH_GRACE_MS).changed.length, 0);
    press("c", 2500);
    assert.equal(t.tables[0].members.length, 3);
});

test("someone leaves the room: the other is told at once", () => {
    const { t, all, press } = played(["a", "b"]);
    press("a", 2000);
    const mail = t.announce(t.exit("b", true, 2500), all, 2500);
    const { rematch } = heard(mail, "a");
    assert.equal(rematch.closed, "gone");
    assert.deepEqual(
        rematch.players.map((p) => p.id),
        ["a"]
    );
    assert.equal(t.rematches.length, 0);
});

test("thinking again takes the ask back", () => {
    const { t, press } = played(["a", "b"]);
    press("a", 2000);
    assert.deepEqual(heard(press("a", 2500, false), "b").rematch.wants, []);
    press("b", 3000);
    assert.equal(t.tables.length, 0);
});

test("strangers can't take the place while they agree, for a while", () => {
    const { t, all, press } = played(["a", "b"], {}, ["c"]);
    press("a", 2000);
    const turned = t.request("c", { op: "join" }, all, 2500);
    assert.equal(heard(turned, "c").why, "busy");
    assert.equal(heard(turned, "c").busy, true);
    // The two of them still see it free: it is held for them.
    assert.equal(t.notice("", 2500, "b").busy, false);
    // One who only stalls can't keep it: c is told when it is free.
    const freed = t.tick(2000 + TABLE_REMATCH_HOLD_MS);
    const mail = t.announce(freed, all, 2000 + TABLE_REMATCH_HOLD_MS);
    assert.equal(heard(mail, "c").busy, false);
    assert.equal(
        t.join("c", {}, 2100 + TABLE_REMATCH_HOLD_MS).changed.length,
        1
    );
});

test("a stranger who sat down first plays with them when there is room", () => {
    const { t, press } = played(["a", "b"], { max: 4 }, ["c"]);
    t.join("c", { max: 4 }, 1500);
    press("a", 2000);
    press("b", 2100);
    assert.deepEqual(ids(t.tables[0]), ["c", "a", "b"]);
    // And when there isn't, they go as soon as the place is free.
    const full = played(["a", "b"], {}, ["c", "d"]);
    full.t.join("c", { max: 2 }, 1500);
    full.press("a", 2000);
    full.press("b", 2100);
    assert.equal(full.t.tableOf("a"), null);
    full.t.leave("c", 4000);
    full.t.tick(2100 + TABLE_REMATCH_GRACE_MS);
    assert.deepEqual(ids(full.t.tables[0]), ["a", "b"]);
});

test("the game's own Play again counts as agreeing", () => {
    const { t, all, press } = played(["a", "b"]);
    press("a", 2000);
    const mail = t.request("b", { op: "join", max: 2 }, all, 3000);
    assert.equal(heard(mail, "a").phase, "gathering");
    assert.deepEqual(ids(t.tables[0]), ["b", "a"]);
});

test("nobody can ask for a match they didn't play, or while seated", () => {
    const { t, all, table, press } = played(["a", "b"], {}, ["c"]);
    assert.deepEqual(press("c", 2000), []);
    t.request("a", { op: "join", activity: "other" }, all, 2000);
    assert.equal(t.rematches.length, 0, "a sat down elsewhere");
    assert.deepEqual(t.request("a", { op: "rematch", table }, all, 2100), []);
    // A match nobody finished together is not offered again.
    const alone = room(["a", "b"]);
    alone.join("a", {}, 0);
    alone.join("b", {}, 0);
    alone.start("a", 0);
    alone.leave("a", 100);
    alone.leave("b", 200);
    assert.equal(alone.rematches.length, 0);
});

test("a game draws its own rematch from the state", () => {
    const { players, advance } = party(["ada", "bo"]);
    const [ada, bo] = players;
    assert.equal(ada.maker.rematch(), false, "nothing to play again yet");
    ada.maker.join();
    bo.maker.join();
    advance(TABLE_GRACE_MS);
    ada.maker.end({ winner: "bo" });
    assert.equal(ada.maker.state.rematch.wanted, false);
    assert.equal(ada.maker.rematch(), true);
    assert.equal(ada.maker.state.rematch.wanted, true);
    assert.deepEqual(bo.maker.state.rematch.wants, ["ada"]);
    assert.equal(bo.maker.state.rematch.wanted, false);
    bo.maker.rematch();
    assert.equal(bo.maker.state.rematch, null);
    advance(TABLE_GRACE_MS);
    assert.equal(bo.maker.state.phase, "playing");
    // The offer goes by itself when its time is up.
    ada.maker.end();
    advance(TABLE_REMATCH_MS);
    assert.equal(ada.maker.state.rematch, null);
});
