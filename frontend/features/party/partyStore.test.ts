/** @jest-environment jsdom */
import {
    GROUP_RECONNECT_GRACE_MS,
    LobbyGroups,
} from "../../../multiplayer/src/world/groups";
import { readLobbyGroups } from "@features/lobby/lobbyGroupValidation";
import { initialLobbySnapshot } from "@features/lobby/LobbyConnection";
import { PartyStore } from "./partyStore";
import { returnTarget } from "./partyView";
import { forgetSavedParty } from "./savedParty";

/**
 * Several visitors' pages against the lobby server's own party code
 * (multiplayer/src/world/groups.ts), without a network between them: a seat
 * is a connection id, and naming the one before it is coming back.
 */
function lobby({ lasting = true } = {}) {
    let now = 1000;
    let seats = 0;
    let requests = 0;
    const clients = new Map<string, any>();
    const people = new Map<string, any>();
    const identities = new Map<string, string>();
    const restoring: (() => void)[] = [];
    let holdRestores = false;
    const replies = new Map<string, (data: any) => void>();
    const start = () =>
        new LobbyGroups({
            member: (id) => people.get(id),
            pose: () => ({ x: 0, y: 0, z: 0, rotation: 0 }),
            send: (id, event, data: any) => {
                if (event === "lobby-group-result")
                    replies.get(data.requestId)?.(data);
                if (event === "lobby-groups") clients.get(id)?.hear(data);
            },
            place: () => undefined,
            activeWorld: () => undefined,
            identity: (id) => identities.get(id),
            now: () => now,
        });
    let service = start();

    function client(identity: any, previous: string | undefined, onChange) {
        let id = "";
        let present = true;
        let play: string | undefined;
        const self = {
            seat: previous ?? null,
            snapshot: initialLobbySnapshot(),
            update(patch: any) {
                self.snapshot = { ...self.snapshot, ...patch };
                onChange(self, self.snapshot);
            },
            hear(value: any) {
                const next = readLobbyGroups(value, id);
                expect(next).not.toBeNull();
                self.update({
                    groups: next.groups,
                    invitations: next.invitations,
                    groupsSupported: true,
                    partyPlaySupported: lasting && next.partyPlaySupported,
                    groupClock: { serverNow: next.serverNow, receivedAt: 0 },
                });
            },
            async connect() {
                id = `seat-${++seats}`;
                identities.set(
                    id,
                    identities.get(self.seat) ?? identity.userId
                );
                people.set(id, {
                    id,
                    name: identity.username,
                    avatar: "",
                    vrmUrl: "",
                    scale: 1,
                });
                self.seat = id;
                clients.set(id, self);
                self.update({ status: "connected", sessionId: id });
                service.connect(id);
                self.presence();
            },
            presence() {
                if (id && clients.has(id))
                    void self
                        .groupAction({
                            action: "active-world",
                            active: !present,
                            ...(play && !present ? { playId: play } : {}),
                        })
                        .catch(() => {});
            },
            setLobbyPresence(value: boolean) {
                present = value;
                self.presence();
            },
            setPlay(value?: string) {
                play = value;
                self.presence();
            },
            resumeFrom(seat: string) {
                self.seat = seat;
            },
            groupAction(command: any) {
                if (!clients.has(id))
                    return Promise.reject(new Error("Reconnect."));
                const requestId = `request-${++requests}`;
                return new Promise<any>((resolve, reject) => {
                    replies.set(requestId, (data) =>
                        data.error
                            ? reject(new Error(data.error))
                            : resolve(data)
                    );
                    const send = () =>
                        service.action(id, { ...command, requestId });
                    if (holdRestores && command.action === "restore")
                        restoring.push(send);
                    else send();
                });
            },
            async close() {
                if (!clients.delete(id)) return;
                service.disconnect(id);
            },
        };
        return self;
    }
    /** One tab: the store of whichever page it shows. */
    function tab(name: string) {
        const userId = `Anon-${name}`;
        const identity = { userId, username: name };
        let store: PartyStore;
        let home: ReturnType<typeof client> | null = null;
        const page = {
            get line() {
                return store.read();
            },
            get store() {
                return store;
            },
            /** What useLobbySocial does as Home shows its social parts. */
            async home() {
                store ??= new PartyStore(open, () => now);
                store.setPage({ identity, connects: false });
                const retained = store.resume(userId, () => {});
                if (retained) {
                    home = retained as any;
                    home.setLobbyPresence(true);
                    await settled();
                    return;
                }
                home = client(identity, store.claim(userId), (self, next) =>
                    store.receive(self, next)
                );
                store.hold(home as any);
                await home.connect();
                await settled();
            },
            async interrupt() {
                await home.close();
                home.update({
                    status: "offline",
                    groups: [],
                    groupsSupported: false,
                    partyPlaySupported: false,
                    groupClock: null,
                });
            },
            async reconnect() {
                await home.connect();
                await settled();
            },
            /** From one page to the next in the same document. */
            async go(play?: string, retain = false) {
                if (home) {
                    if (!retain || !store.handOff(home as any)) {
                        store.release(home as any);
                        void home.close();
                    }
                    home = null;
                }
                store.setPage({ identity, connects: true, play });
                await settled();
            },
            /** A new document: nothing is left but what the tab saved. */
            async load(play?: string) {
                store.hide();
                await home?.close();
                home = null;
                for (const client of [...clients.values()])
                    if (client.owner === store) await client.close();
                store = new PartyStore(open, () => now);
                store.show();
                store.setPage({ identity, connects: true, play });
                await settled();
            },
        };
        const open = async (who: any, seat: any, onChange: any) => {
            const own = client(who, seat, onChange);
            (own as any).owner = store;
            return own as any;
        };
        return page;
    }
    return {
        tab,
        get connections() {
            return seats;
        },
        time(value: number) {
            now = value;
            service.tick();
        },
        holdRestores() {
            holdRestores = true;
            return () => {
                holdRestores = false;
                for (const send of restoring.splice(0)) send();
            };
        },
        /** A new version of the server: it knows nobody, and they reconnect. */
        async restart() {
            const all = [...clients.values()];
            clients.clear();
            service = start();
            for (const client of all) {
                client.update({
                    status: "offline",
                    groups: [],
                    groupsSupported: false,
                });
            }
            for (const client of all) await client.connect();
            await settled();
        },
        get parties(): number {
            return (service as any).groups.size;
        },
    };
}
async function settled() {
    for (let turn = 0; turn < 4; turn++) {
        jest.advanceTimersByTime(500);
        for (let step = 0; step < 12; step++) await Promise.resolve();
    }
}
const names = (line: any) => line.view?.members.map(({ name }) => name);
const sushi = { id: "sushi", title: "Sushi rush", href: "/games/sushi" };
const golf = { id: "golf", title: "Golf", href: "/games/golf" };

beforeEach(() => {
    jest.useFakeTimers();
    forgetSavedParty();
});
afterEach(() => jest.useRealTimers());

describe("the party on every page", () => {
    it.each(["home", "lobby"] as const)(
        "returns everyone to %s on their original connection, only when the leader asks",
        async (target) => {
            const world = lobby();
            const [ada, ben, cleo] = ["Ada", "Ben", "Cleo"].map(world.tab);
            await ada.home();
            await ben.home();
            await ada.line.create("Friday");
            expect(ada.store.returnWithParty(target)).toBe(false);
            await ben.line.joinByCode(ada.line.view.joinCode);
            await ada.line.play(sushi);
            const play = ada.store.call().id;
            for (const page of [ada, ben]) {
                page.store.answerCall(play);
                await page.go(play, true);
            }
            expect(ada.line.view.play.players).toBe(2);
            expect(ben.store.returnWithParty(target)).toBe(false);
            expect(ada.store.call()).toBeNull();
            expect(ada.store.returnWithParty(target)).toBe(true);
            await ada.home();
            expect(ada.store.call()).toBeNull();
            const call = ben.store.call();
            expect(returnTarget(call.destination)).toBe(target);
            expect(ben.line.view.play).toBeNull();
            expect(ben.store.answerCall(call.id)).toBe(true);
            expect(ben.store.answerCall(call.id)).toBe(false);
            await ben.home();
            expect(world.connections).toBe(2);
            for (const page of [ada, ben]) {
                expect(page.line.status).toBe("connected");
                expect(page.line.view.play).toBeNull();
                expect(names(page.line)).toEqual(["Ada", "Ben"]);
                expect(page.store.call()).toBeNull();
            }
            // Someone joining afterwards never follows a stale return.
            await cleo.home();
            await cleo.line.joinByCode(ada.line.view.joinCode);
            expect(cleo.store.call()).toBeNull();
            expect(cleo.line.view.play).toBeNull();
            await ada.line.play(golf);
            expect(ben.store.call().destination).toEqual(golf);
            expect(cleo.store.call().destination).toEqual(golf);
        }
    );
    it.each([2, 4])(
        "keeps a party of %d through a game, another game and home",
        async (count) => {
            const world = lobby();
            const all = ["Ada", "Ben", "Cleo", "Dan"]
                .slice(0, count)
                .map(world.tab);
            for (const page of all) await page.home();
            const [lead, ...friends] = all;
            await lead.line.create("Friday");
            const { joinCode } = lead.line.view;
            for (const friend of friends)
                await friend.line.joinByCode(joinCode);
            const everyone = ["Ada", "Ben", "Cleo", "Dan"].slice(0, count);
            for (const page of all) expect(names(page.line)).toEqual(everyone);

            await friends[0].line.setReady(true);
            expect(lead.line.view.members[1].ready).toBe(true);

            for (const game of [sushi, golf]) {
                await lead.line.play(game);
                const calls = all.map(({ store }) => store.call());
                for (const call of calls) {
                    expect(call.destination).toEqual(game);
                    expect(call.href).toBe(`${game.href}?join=${calls[0].id}`);
                }
                for (const page of all) {
                    expect(page.store.callAt(calls[0].id)).toBe(0);
                    expect(page.store.callAt("older")).toBeUndefined();
                    page.store.answerCall(calls[0].id);
                    await page.go(calls[0].id);
                }
                for (const page of all) {
                    expect(names(page.line)).toEqual(everyone);
                    expect(page.line.view.play).toMatchObject({
                        id: calls[0].id,
                        players: count,
                        joined: true,
                    });
                    expect(page.store.call()).toBeNull();
                    expect(page.line.view.members[1].ready).toBe(false);
                }
                expect(lead.line.view.leader).toBe(true);
            }

            for (const page of all) await page.home();
            for (const page of all) {
                expect(names(page.line)).toEqual(everyone);
                expect(page.line.view.play).toBeNull();
            }
            expect(world.parties).toBe(1);
        }
    );

    it("broadcasts a fresh room to every member for a second launch of the same empty game", async () => {
        const world = lobby();
        const all = ["Ada", "Ben", "Cleo"].map(world.tab);
        const [ada, ...followers] = all;
        for (const page of all) await page.home();
        await ada.line.create();
        for (const page of followers)
            await page.line.joinByCode(ada.line.view.joinCode);
        await ada.line.play(sushi);
        const first = ada.store.call();
        for (const page of all) {
            expect(page.store.answerCall(first.id)).toBe(true);
            expect(page.line.view.play.players).toBe(0);
        }
        await ada.line.play(sushi);
        const second = ada.store.call();
        expect(second.id).not.toBe(first.id);
        expect(second.href).toBe(`/games/sushi?join=${second.id}`);
        for (const page of followers) {
            expect(page.store.call().href).toBe(second.href);
            expect(page.store.answerCall(first.id)).toBe(false);
            expect(page.store.answerCall(second.id)).toBe(true);
        }
    });

    it("keeps Play together bound to the same party while the leader reconnects", async () => {
        const world = lobby();
        const [ada, ben] = ["Ada", "Ben"].map(world.tab);
        await ada.home();
        await ben.home();
        await ada.line.create();
        await ben.line.joinByCode(ada.line.view.joinCode);
        await ada.interrupt();
        expect(ada.line.lasting).toBe(true);
        const launch = ada.line.play(sushi);
        expect(ben.store.call()).toBeNull();
        await ada.reconnect();
        await launch;
        expect(ada.store.call().href).toContain("/games/sushi?join=");
        expect(ben.store.call().href).toBe(ada.store.call().href);
    });

    it("waits for the restored membership before addressing a replacement group ID", async () => {
        const world = lobby();
        const [ada, ben] = ["Ada", "Ben"].map(world.tab);
        await ada.home();
        await ben.home();
        await ada.line.create();
        await ben.line.joinByCode(ada.line.view.joinCode);
        const original = ada.line.view.id;
        const restore = world.holdRestores();
        await world.restart();
        const launch = ada.line.play(sushi);
        await settled();
        expect(world.parties).toBe(0);
        restore();
        await launch;
        expect(ada.line.view.id).not.toBe(original);
        expect(ben.store.call().href).toBe(ada.store.call().href);
    });

    it("keeps a follower's original cue while disconnected and after the leader arrives", async () => {
        const world = lobby();
        const [ada, ben] = ["Ada", "Ben"].map(world.tab);
        await ada.home();
        await ben.home();
        await ada.line.create();
        await ben.line.joinByCode(ada.line.view.joinCode);
        await ada.line.play(sushi);
        const call = ben.store.call();
        await ben.interrupt();
        expect(ben.store.call()).toBe(call);
        expect(ben.store.callAt(call.id)).toBe(0);
        world.time(4000);
        ada.store.answerCall(call.id);
        await ada.go(call.id, true);
        await ben.reconnect();
        expect(ben.store.call()).toMatchObject({ id: call.id, players: 1 });
        expect(ben.store.callAt(call.id)).toBe(0);
        expect(ben.store.answerCall(call.id)).toBe(true);
        expect(ben.store.answerCall(call.id)).toBe(false);
    });

    it("comes back after a reload, with nothing but what the tab kept", async () => {
        const world = lobby();
        const [ada, ben] = ["Ada", "Ben"].map(world.tab);
        await ada.home();
        await ben.home();
        await ada.line.create("Friday");
        await ben.line.joinByCode(ada.line.view.joinCode);
        world.time(5000);
        ben.store.hide();
        const restoring = new PartyStore(
            async () => null,
            () => 5000
        );
        restoring.show();
        expect(restoring.read().lasting).toBe(true);
        await ben.load();
        expect(names(ben.line)).toEqual(["Ada", "Ben"]);
        expect(ben.line.view.members[1].self).toBe(true);
        // Another tab, or this one asleep, is given nothing to take a seat with.
        expect(window.sessionStorage).toHaveLength(0);
        // Long after the lobby gave the place away, the link still works.
        ben.store.hide();
        await ben.go();
        world.time(20 * 60_000);
        expect(names(ada.line)).toEqual(["Ada", "Ben"]);
    });

    it("brings the party back when the lobby server restarted", async () => {
        const world = lobby();
        const [ada, ben] = ["Ada", "Ben"].map(world.tab);
        await ada.home();
        await ben.home();
        await ada.line.create("Friday");
        const { joinCode } = ada.line.view;
        await ben.line.joinByCode(joinCode);
        await world.restart();
        expect(names(ada.line)).toEqual(["Ada", "Ben"]);
        expect(names(ben.line)).toEqual(["Ada", "Ben"]);
        expect(ada.line.view.joinCode).toBe(joinCode);
        expect(world.parties).toBe(1);
    });

    it("rejoins by the link in a lobby that cannot keep parties yet", async () => {
        const world = lobby({ lasting: false });
        const [ada, ben] = ["Ada", "Ben"].map(world.tab);
        await ada.home();
        await ben.home();
        expect(ada.line.lasting).toBe(false);
        await ada.line.create("Friday");
        await ben.line.joinByCode(ada.line.view.joinCode);
        await world.restart();
        // Nobody holds that party any more, so nobody is said to be in it.
        expect(ada.line.view).toBeNull();
        expect(ben.line.view).toBeNull();
    });

    it("is in one party at a time, and stays out of one it left", async () => {
        const world = lobby();
        const [ada, ben] = ["Ada", "Ben"].map(world.tab);
        await ada.home();
        await ben.home();
        await ada.line.create("Friday");
        await ben.line.create("Mine");
        await ben.line.joinByCode(ada.line.view.joinCode);
        await settled();
        expect(ben.line.view.name).toBe("Friday");
        expect(world.parties).toBe(1);
        await ben.line.leave();
        await settled();
        expect(ben.line.view).toBeNull();
        expect(names(ada.line)).toEqual(["Ada"]);
        // On a page of its own, the connection goes with the party.
        await ada.go();
        expect(names(ada.line)).toEqual(["Ada"]);
        await ada.line.leave();
        await settled();
        expect(ada.line).toMatchObject({ view: null, status: "idle" });
        expect(world.parties).toBe(0);
    });

    it("takes a page along only while the call is fresh and unanswered", async () => {
        const world = lobby();
        const [ada, ben, cleo] = ["Ada", "Ben", "Cleo"].map(world.tab);
        for (const page of [ada, ben, cleo]) await page.home();
        await ada.line.create("Friday");
        for (const page of [ben, cleo])
            await page.line.joinByCode(ada.line.view.joinCode);
        await ada.line.play(sushi);
        const call = ben.store.call();
        ben.store.answerCall(call.id);
        expect(ben.store.call()).toBeNull();
        // Staying is remembered on the next page, and the game stays open.
        await ben.load();
        expect(ben.store.call()).toBeNull();
        expect(ben.line.view.play).toMatchObject({
            id: call.id,
            joined: false,
        });
        // Whoever comes back too late chooses for themselves.
        await cleo.go();
        world.time(1000 + GROUP_RECONNECT_GRACE_MS * 3);
        await cleo.load();
        expect(cleo.line.view.play.id).toBe(call.id);
        expect(cleo.store.call()).toBeNull();
    });

    it("hands the party over, and starts without one for another account", async () => {
        const world = lobby();
        const [ada, ben] = ["Ada", "Ben"].map(world.tab);
        await ada.home();
        await ben.home();
        await ada.line.create("Friday");
        await ben.line.joinByCode(ada.line.view.joinCode);
        await ada.line.makeLeader(ada.line.view.members[1].id);
        expect(ben.line.view.leader).toBe(true);
        expect(ada.line.view.leader).toBe(false);
        await expect(ada.line.play(sushi)).rejects.toThrow("party leader");
        // A guest who signs in keeps it; a different account does not get it.
        expect(ben.store.claim("account-1")).toBeTruthy();
        expect(ben.line.view).not.toBeNull();
        expect(ben.store.claim("account-2")).toBeUndefined();
        expect(ben.line.view).toBeNull();
    });
});
