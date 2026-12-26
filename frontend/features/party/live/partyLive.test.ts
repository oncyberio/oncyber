/** @jest-environment ./features/party/live/liveEnvironment.js */
import { LobbyConnection } from "@features/lobby/LobbyConnection";
import { PartyStore } from "../partyStore";

/**
 * The party over real sockets: every page's own connection code against a
 * lobby server started beside it. Run by hand (docs/party.md).
 */
const url = process.env.PARTY_LIVE_URL;
const run = url ? describe : describe.skip;
const config = JSON.stringify([{ id: "local", httpUrl: url, protocol: 2 }]);
const sushi = { id: "sushi", title: "Sushi rush", href: "/games/sushi" };
const golf = { id: "golf", title: "Golf", href: "/games/golf" };

const open: any = async (identity: any, seat: any, onChange: any) => {
    const client: LobbyConnection = new LobbyConnection(
        identity,
        (next) => onChange(client, next),
        { endpointConfig: config, seat }
    );
    return client;
};
function tab(name: string) {
    const identity = { userId: `Anon-${name}-${Date.now()}`, username: name };
    const store = new PartyStore(open);
    let home: LobbyConnection | null = null;
    return {
        name,
        store,
        get line() {
            return store.read();
        },
        async home() {
            store.setPage({ identity, connects: false });
            home = new LobbyConnection(
                identity,
                (next) => store.receive(home, next),
                { endpointConfig: config, seat: store.claim(identity.userId) }
            );
            store.hold(home);
            await home.connect();
            if (home.snapshot.status !== "connected")
                throw new Error(
                    `${name}: ${home.snapshot.error} ${JSON.stringify(
                        home.getNetworkDiagnostics()
                    )}`
                );
        },
        go(play?: string) {
            if (home) {
                store.release(home);
                void home.close();
                home = null;
            }
            store.setPage({ identity, connects: true, play });
        },
        async drop() {
            await (home ?? (store as any).client).disconnect();
        },
        async end() {
            if (home) store.release(home);
            await home?.close();
            store.setPage(null);
            await (store as any).client?.close();
        },
    };
}
beforeAll(() => {
    // What the connection asks a browser page about itself.
    (globalThis as any).document ??= {
        hidden: false,
        addEventListener() {},
        removeEventListener() {},
    };
});
async function until(what: string, test: () => boolean, ms = 12_000) {
    const end = Date.now() + ms;
    while (!test()) {
        if (Date.now() > end) throw new Error(`Never happened: ${what}`);
        await new Promise((resolve) => setTimeout(resolve, 25));
    }
}

run("a party over real connections", () => {
    jest.setTimeout(90_000);
    it.each([2, 4])("keeps %d people together everywhere", async (count) => {
        const all = ["Ada", "Ben", "Cleo", "Dan"].slice(0, count).map(tab);
        const [lead, ...friends] = all;
        const together = () =>
            all.every(
                ({ line }) =>
                    line.status === "connected" &&
                    line.view?.members.length === count &&
                    line.view.members.every(({ away }) => !away)
            );
        await Promise.all(all.map((page) => page.home()));
        await lead.line.create("Friday");
        await until("a code", () => !!lead.line.view);
        for (const friend of friends)
            await friend.line.joinByCode(lead.line.view.joinCode);
        await until("everyone in", together);
        expect(lead.line.lasting).toBe(true);
        await friends[0].line.setReady(true);
        await until(
            "ready seen",
            () =>
                lead.line.view.members.filter(({ ready }) => ready).length === 1
        );
        for (const game of [sushi, golf]) {
            await lead.line.play(game);
            await until("the call", () =>
                all.every(
                    ({ store }) => store.call()?.destination.id === game.id
                )
            );
            const { id } = lead.store.call();
            for (const page of all) {
                page.store.answerCall(id);
                page.go(id);
            }
            await until(`everyone in ${game.title}`, () =>
                all.every(
                    ({ line }) =>
                        line.view?.play?.id === id &&
                        line.view.play.players === count
                )
            );
            expect(together()).toBe(true);
            expect(lead.line.view.leader).toBe(true);
        }
        // A connection breaks in the middle of the game and comes back.
        await friends[0].drop();
        await until("back in the game", () => together());
        expect(lead.line.view.play.players).toBe(count);
        await Promise.all(all.map((page) => page.home()));
        await until(
            "home, together",
            () => together() && all.every(({ line }) => !line.view.play)
        );
        expect(lead.line.view.name).toBe("Friday");
        await Promise.all(all.map((page) => page.end()));
    });
});
