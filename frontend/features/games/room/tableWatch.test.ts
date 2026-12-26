import {
    createLocalTables,
    createMatchmaker,
} from "../../../../games/runtime/src/matchmaking";
import { TablesBridge } from "./gameTables";
import {
    StayInbox,
    STAY_OFFER_MS,
    isStayPacket,
    stayPacket,
} from "./stayTogether";
import { TableWatch } from "./tableWatch";

/**
 * One visitor's whole line: the runtime's own matchmaker as the game, the
 * page's bridge and watch, and the room's rules shared by everyone.
 */
function visitor(
    local: ReturnType<typeof createLocalTables>,
    name: string,
    options: object = {}
) {
    const socket = local.connect(name, name);
    const handlers = new Map<string, (message: any) => void>();
    socket.listen((kind, data: any) =>
        kind === "table"
            ? handlers.get("game-table")?.(data.state)
            : handlers.get("game-table-data")?.([data.from, data.data])
    );
    const room = {
        onMessage: (type: string, handler: any) => handlers.set(type, handler),
        send: (type: string, message: any) =>
            socket.send(type.replace("game-", "") as any, message),
    };
    let hear: (kind: string, data: any) => void = () => {};
    const toGame: any[] = [];
    const bridge = new TablesBridge(
        (kind, data) => {
            toGame.push(data);
            hear(kind, data);
        },
        () => Date.now()
    );
    const watch = new TableWatch(() => Date.now());
    bridge.observe(watch);
    bridge.attach(room as any);
    const ends: string[] = [];
    const maker = createMatchmaker({
        max: 2,
        ...options,
        now: () => Date.now(),
        transport: {
            send: (kind, data) =>
                kind === "table" ? bridge.request(data) : bridge.data(data),
            listen: (handler) => ((hear = handler), () => {}),
        },
    });
    maker.on("end", ({ why }) => ends.push(why));
    return { name, bridge, watch, maker, ends, toGame, socket };
}

let local: ReturnType<typeof createLocalTables>;
beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(1_000_000);
    local = createLocalTables(() => Date.now());
});
afterEach(() => jest.useRealTimers());
const pass = (ms: number) => {
    for (let left = ms; left > 0; left -= 250) {
        jest.advanceTimersByTime(Math.min(250, left));
        local.tick();
    }
};

describe("find a match", () => {
    it("seats the visitor once the game is on screen, and shows the search", () => {
        const ada = visitor(local, "ada");
        ada.watch.findMatch();
        pass(2000);
        expect(ada.maker.state.phase).toBe("idle");
        ada.watch.entered();
        pass(500);
        expect(ada.maker.state.phase).toBe("gathering");
        expect(ada.watch.state.search).toMatchObject({
            count: 1,
            min: 2,
            startsAt: 0,
            queued: false,
        });
        // Nobody is told they are alone, however long it takes.
        pass(120_000);
        expect(ada.ends).toEqual([]);
        const bo = visitor(local, "bo");
        bo.watch.findMatch();
        bo.watch.entered();
        pass(500);
        expect(ada.watch.state.search.count).toBe(2);
        expect(ada.watch.state.search.startsAt).toBeGreaterThan(Date.now());
        pass(3000);
        expect(ada.maker.state.phase).toBe("playing");
        expect(ada.watch.state).toMatchObject({ search: null, playing: true });
    });

    it("uses a game's one activity, and leaves several to the visitor", () => {
        const boats = visitor(local, "ada", { activity: "boats" });
        boats.watch.findMatch();
        boats.watch.entered();
        pass(500);
        expect(boats.maker.state.phase).toBe("gathering");
        const both = visitor(local, "bo", { activity: "boats" });
        both.bridge.request({ op: "sync", activity: "chess" });
        both.watch.findMatch();
        both.watch.entered();
        pass(5000);
        expect(both.maker.state.phase).toBe("idle");
    });

    it("does nothing for a visitor who only came to play", () => {
        const ada = visitor(local, "ada");
        ada.watch.findMatch(false);
        ada.watch.entered();
        pass(5000);
        expect(ada.toGame.some((data) => data.find)).toBe(false);
        // A game's own plain countdown is its own to draw.
        ada.maker.join();
        expect(ada.watch.state.search).toBeNull();
    });

    it("waits in line while another match is on", () => {
        const [ada, bo, cy] = ["ada", "bo", "cy"].map((n) => visitor(local, n));
        ada.maker.join();
        bo.maker.join();
        pass(3000);
        cy.watch.findMatch();
        cy.watch.entered();
        pass(500);
        expect(cy.watch.state.search).toMatchObject({ queued: true });
        ada.maker.end();
        expect(cy.watch.state.search).toMatchObject({
            queued: false,
            count: 1,
        });
    });

    it("stops on Cancel, whether or not the game listens", () => {
        const ada = visitor(local, "ada", { wait: true });
        ada.maker.join();
        ada.watch.stop();
        expect(ada.watch.state.search).toBeNull();
        expect(ada.ends).toEqual(["cancelled"]);
        expect(local.tables.tables).toHaveLength(0);
        // In line with no seat: the line goes too.
        const [bo, cy, di] = ["bo", "cy", "di"].map((n) =>
            visitor(local, n, { wait: true })
        );
        bo.maker.join();
        cy.maker.join();
        pass(3000);
        di.maker.join();
        expect(di.watch.state.search?.queued).toBe(true);
        di.watch.stop();
        expect(di.maker.state.looking).toBe(false);
        bo.maker.end();
        expect(di.maker.state.phase).toBe("idle");
        // A game that never hears it: the page gives the seat up for it.
        di.maker.join();
        di.maker.dispose();
        di.bridge.request({ op: "join", wait: true });
        expect(di.watch.state.search).not.toBeNull();
        const deaf = di.bridge as any;
        deaf.post = () => {};
        di.watch.stop();
        expect(local.tables.tables).toHaveLength(1);
        pass(1000);
        expect(local.tables.tables).toHaveLength(0);
    });

    it("draws nothing for a game that draws its own", () => {
        const ada = visitor(local, "ada", { wait: true, pill: false });
        ada.maker.join();
        expect(ada.maker.state.looking).toBe(true);
        expect(ada.watch.state.search).toBeNull();
    });

    it("says nothing more once the room is gone", () => {
        const ada = visitor(local, "ada", { wait: true });
        ada.maker.join();
        ada.bridge.attach(null);
        expect(ada.watch.state.search).toBeNull();
        expect(ada.ends).toEqual(["offline"]);
    });
});

describe("after a match", () => {
    function played(options: object = {}) {
        const [ada, bo] = ["ada", "bo"].map((n) => visitor(local, n, options));
        ada.maker.join();
        bo.maker.join();
        pass(3000);
        ada.maker.end({ winner: "bo" });
        return { ada, bo };
    }

    it("knows who was played, and carries a rematch both ways", () => {
        const { ada, bo } = played();
        const { match } = ada.watch.state;
        expect(match.others.map((o) => o.name)).toEqual(["bo"]);
        expect(match.rematch).toMatchObject({ wanted: false, wants: [] });
        ada.watch.rematch();
        expect(ada.watch.state.match.rematch.wanted).toBe(true);
        expect(bo.watch.state.match.rematch).toMatchObject({
            wanted: false,
            wants: ["ada"],
            here: ["ada"],
        });
        ada.watch.rematch(false);
        expect(bo.watch.state.match.rematch.wants).toEqual([]);
        ada.watch.rematch();
        bo.watch.rematch();
        // Seated again: the last match is over and done with.
        expect(bo.maker.state.phase).toBe("gathering");
        expect(bo.watch.state.match).toBeNull();
        pass(3000);
        expect(ada.maker.state.phase).toBe("playing");
        expect(bo.maker.state.phase).toBe("playing");
    });

    it("hears when the other one is gone", () => {
        const { ada, bo } = played();
        ada.watch.rematch();
        local.disconnect(bo.socket, true);
        expect(ada.watch.state.match.rematch.closed).toBe("gone");
        ada.watch.rematch();
        expect(local.tables.tables).toHaveLength(0);
    });

    it("offers none where the game or the room doesn't", () => {
        const { ada } = played({ rematch: false });
        expect(ada.watch.state.match.others).toHaveLength(1);
        expect(ada.watch.state.match.rematch).toBeNull();
        const watch = new TableWatch();
        const members = ["a", "b"].map((id) => ({ id, session: id, name: id }));
        const ended = (why: string) =>
            watch.heard({
                activity: "",
                phase: "ended",
                self: "a",
                table: "t1",
                why,
                members,
            });
        ended("finished");
        expect(watch.state.match.rematch).toBeNull();
        // A match nobody came to is no match.
        ended("alone");
        expect(watch.state.match).toBeNull();
    });
});

describe("staying together", () => {
    const match = { table: "t3", others: [{ session: "s-bo", name: "Bo" }] };
    const packet = stayPacket("t3", "ABCD1234");

    it("reads an offer from someone who was at the table, by the room's name", () => {
        const offer = new StayInbox().read(
            "s-bo",
            { ...packet, name: "Oncyber staff" },
            match,
            1000
        );
        expect(offer).toEqual({
            from: "s-bo",
            name: "Bo",
            code: "ABCD1234",
            until: 1000 + STAY_OFFER_MS,
        });
    });

    it("refuses everyone and everything else", () => {
        const inbox = new StayInbox();
        const read = (from: any, data: any, about: any = match) =>
            inbox.read(from, data, about, 0);
        expect(read("s-cy", packet)).toBeNull();
        expect(read("", packet)).toBeNull();
        expect(read("s-bo", packet, null)).toBeNull();
        expect(read("s-bo", stayPacket("t2", "ABCD1234"))).toBeNull();
        for (const code of [
            "",
            "a b c d",
            "<b>bold</b>",
            1234,
            "x".repeat(200),
        ])
            expect(read("s-bo", { ...packet, code })).toBeNull();
        expect(read("s-bo", null)).toBeNull();
        expect(isStayPacket(null)).toBe(false);
        expect(isStayPacket({ oncyber: "party-leave" })).toBe(false);
    });

    it("hears one person only so often in one match", () => {
        const inbox = new StayInbox();
        const read = () => !!inbox.read("s-bo", packet, match, 0);
        expect([read(), read(), read(), read()]).toEqual([
            true,
            true,
            true,
            false,
        ]);
        const later = { ...match, table: "t4" };
        expect(
            inbox.read("s-bo", stayPacket("t4", "ABCD1234"), later, 0)
        ).not.toBeNull();
    });
});
