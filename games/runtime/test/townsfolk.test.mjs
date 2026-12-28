import test from "node:test";
import assert from "node:assert/strict";
import { connectTownsfolk, npc, npcs } from "../src/townsfolk.ts";

test("nearby cast, movement deduplication, trusted acting cues and leaving", () => {
    const sent = [];
    const parent = { postMessage: (...v) => sent.push(v) };
    const origin = "https://oncyber.io";
    const win = Object.assign(new EventTarget(), {
        location: new URL(origin),
        innerWidth: 800,
        innerHeight: 600,
        parent,
    });
    const link = connectTownsfolk({ window: win });
    const cue = (cast, source = parent, site = origin) =>
        win.dispatchEvent(
            Object.assign(new Event("message"), {
                origin: site,
                source,
                data: {
                    type: "oncyber:game:character-cue",
                    cast,
                    phase: "speaking",
                    beat: true,
                    bubble: true,
                },
            })
        );
    link.offer("gate", 0.4, 0.2);
    link.offer("gate", 0.4, 0.2);
    assert.equal(sent.length, 1);
    assert.equal(sent[0][1], origin);
    link.open();
    assert.equal(sent[1][0].open, true);
    cue("gate", {});
    cue("gate", parent, "null");
    cue("boats");
    assert.equal(link.phase, "idle");
    cue("gate");
    assert.equal(link.phase, "speaking");
    assert.equal(link.beat, 1);
    assert.equal(link.bubbleVisible, true);
    link.offer("boats", 0.5, 0.2);
    assert.equal(link.bubbleVisible, false);
    assert.equal(link.phase, "idle");
    link.dispose();
    cue("boats");
    assert.equal(link.phase, "idle");
    assert.equal(sent.at(-1)[0].cast, "");
});

test("a glance can't open a conversation, regaining focus is immediate", () => {
    const sent = [];
    const parent = { postMessage: (d) => sent.push(d) };
    const win = Object.assign(new EventTarget(), {
        location: new URL("https://oncyber.io"),
        innerWidth: 900,
        innerHeight: 600,
        parent,
    });
    const link = connectTownsfolk({ window: win });
    link.offer("gate", 0.5, 0.5, { facing: false });
    link.open();
    assert.equal(sent.length, 1);
    link.offer("gate", 0.5, 0.5, {
        facing: true,
        activity: "dance",
        inWorldTag: true,
    });
    link.open();
    assert.equal(sent.at(-1).open, true);
    assert.equal(sent.at(-1).activity, "dance");
    assert.equal(sent.at(-1).inWorldTag, true);
    assert.equal(sent.at(-1).talkWidth, undefined);
    const inline = {
        facing: true,
        activity: "dance",
        inWorldTag: true,
        talkWidth: 7.25,
    };
    const before = sent.length;
    link.offer("gate", 0.5, 0.5, inline);
    link.offer("gate", 0.5, 0.5, inline);
    assert.equal(sent.length, before + 1, "only the pill width changed");
    assert.equal(sent.at(-1).talkWidth, 7.25);
    link.open();
    assert.equal(sent.at(-1).talkWidth, 7.25);
    link.dispose();
});

function frame() {
    const sent = [];
    const win = Object.assign(new EventTarget(), {
        location: new URL("https://oncyber.io"),
        innerWidth: 800,
        innerHeight: 600,
        parent: { postMessage: (data) => sent.push(data) },
    });
    function cue(cast, phase, gesture) {
        win.dispatchEvent(
            Object.assign(new Event("message"), {
                origin: win.location.origin,
                source: win.parent,
                data: {
                    type: "oncyber:game:character-cue",
                    cast,
                    phase,
                    gesture,
                    beat: true,
                    bubble: phase === "speaking",
                },
            })
        );
    }
    return { win, sent, cue };
}

const guide = {
    id: "gate-2",
    name: "Mira",
    avatar: "librarian",
    role: "Guide",
    personality: "Calm and friendly",
    knowledge: "The library closes at sunset.",
    lines: ["Good morning!"],
    voice: true,
};
const near = { distance: 2, facing: true, x: 0.4, y: 0.3 };

test("npc offers only cast, geometry and focus even with extra fields", () => {
    const { win, sent } = frame();
    const talk = npc(guide, { window: win });
    talk.update({
        ...near,
        ...guide,
        id: "other",
        cast: "gate",
        open: true,
        activity: "arbitrary text",
        chat: "visitor",
        inWorldTag: true,
        talkWidth: 7.25,
        pixelsPerMetre: 100,
    });
    assert.equal(talk.focused, "gate-2");
    assert.deepEqual(sent, [
        {
            type: "oncyber:game:character-near",
            cast: "npc-gate-2",
            x: 0.4,
            y: 0.3,
            open: false,
            facing: true,
            activity: undefined,
            inWorldTag: true,
            talkWidth: 7.25,
            pixelsPerMetre: 100,
        },
    ]);
    talk.open();
    assert.deepEqual(sent[1], { ...sent[0], open: true });
    talk.leave();
    talk.leave();
    talk.open();
    assert.equal(sent.length, 3);
    assert.equal(sent[2].cast, "");
    assert.equal(talk.focused, undefined);
    talk.dispose();
});

test("only an in-range, on-screen actor can be opened", () => {
    const { win, sent } = frame();
    const talk = npc({ id: "guide" }, { window: win });
    for (const change of [
        { distance: 3.01 },
        { distance: -1 },
        { distance: NaN },
        { x: -0.01 },
        { y: 1.01 },
        { x: "0.4" },
        { y: Infinity },
        { facing: false },
        { facing: "true" },
    ]) {
        talk.update({ ...near, ...change });
        talk.open();
    }
    assert.equal(sent.length, 0);
    talk.update({ ...near, distance: 3, x: 0, y: 1 });
    assert.equal(sent.at(-1).cast, "npc-guide");
    talk.update({ ...near, y: NaN });
    assert.equal(sent.at(-1).cast, "");
    talk.dispose();
});

test("a glance keeps the current reply but cannot open a new one", () => {
    const { win, sent, cue } = frame();
    let redraws = 0;
    const talk = npc(guide, { window: win, redraw: () => redraws++ });
    talk.update(near);
    cue("npc-gate-2", "thinking", "wave");
    assert.equal(talk.gesture, undefined);
    assert.equal(talk.beat, 0);
    cue("npc-gate-2", "speaking", "nod");
    talk.update({ ...near, facing: false });
    talk.open();
    assert.equal(sent.at(-1).facing, false);
    assert.equal(sent.at(-1).open, false);
    assert.equal(talk.phase, "speaking");
    assert.equal(talk.beat, 1);
    assert.equal(talk.gesture, "nod");
    assert.equal(talk.bubbleVisible, true);
    cue("npc-gate-2", "speaking", "unrecognized");
    assert.equal(talk.gesture, undefined);
    assert.equal(talk.beat, 2);
    talk.update(near);
    talk.open();
    assert.equal(sent.at(-1).open, true);
    talk.dispose();
    const count = sent.length;
    cue("npc-gate-2", "speaking", "wave");
    talk.update(near);
    talk.open();
    talk.dispose();
    assert.equal(sent.length, count);
    assert.equal(sent.at(-1).cast, "");
    assert.equal(talk.focused, undefined);
    assert.equal(talk.phase, "idle");
    assert.equal(talk.beat, 0);
    assert.equal(redraws, 3);
});

test("npcs chooses one declared actor and resets cues on a switch", () => {
    const { win, sent, cue } = frame();
    const talk = npcs([guide, { id: "pilot" }], { window: win, range: 5 });
    const a = { ...near, id: guide.id };
    const b = { ...near, id: "pilot", distance: 4 };
    talk.update([b, { ...a, id: "unknown" }, { ...a, facing: false }]);
    assert.equal(talk.focused, b.id);
    cue("npc-pilot", "speaking", "wave");
    talk.update([{ ...a, distance: 4 }, b]);
    assert.equal(sent.length, 1, "keep the current actor on a tie");
    talk.update([b, a]);
    cue("npc-pilot", "speaking", "wave");
    assert.equal(talk.focused, a.id);
    assert.equal(talk.phase, "idle");
    assert.equal(talk.beat, 0);
    assert.equal(talk.gesture, undefined);
    assert.equal(talk.bubbleVisible, false);
    talk.update([]);
    assert.deepEqual(
        sent.map((offer) => offer.cast),
        ["npc-pilot", "npc-gate-2", ""]
    );
    talk.dispose();
});

test("invalid cast and distances fail before connecting to the page", () => {
    for (const id of ["", 1, "A", "1a", "a_b", "a".repeat(25)])
        assert.throws(() => npc({ id }), /Invalid NPC id/);
    assert.throws(() => npcs([guide, guide]), /Duplicate NPC id/);
    for (const range of [NaN, Infinity, -1, 0])
        assert.throws(() => npc(guide, { range }), /NPC range/);
});

test("standalone games have no page to offer a talk target", () => {
    const { win, cue } = frame();
    win.parent = win;
    const talk = npc(guide, { window: win });
    talk.update(near);
    talk.open();
    cue("npc-gate-2", "speaking", "wave");
    assert.equal(talk.focused, undefined);
    assert.equal(talk.phase, "idle");
    talk.dispose();
});
