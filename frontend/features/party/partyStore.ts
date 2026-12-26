import type {
    LobbyConnection,
    LobbyIdentity,
    LobbySnapshot,
} from "@features/lobby/LobbyConnection";
import type { LobbyGroup } from "../../../multiplayer/protocol/lobby-groups";
import type {
    PartyDestination,
    PartyInvite,
    PartyLine,
    PartyPlay,
    PartyView,
} from "./partyLine";
import { partyView } from "./partyView";
import {
    forgetSavedParty,
    saveParty,
    takeSavedParty,
    type SavedParty,
} from "./savedParty";

/** The lobby's own limit (MAX_MEMBERS, multiplayer/src/world/groups.ts). */
const MAX_PARTY = 8;
/** A lobby that has parties says so this soon after it lets someone in. */
const SUPPORT_MS = 3000;
/** A page that starts late is offered the game instead of taken to it. */
const FOLLOW_MS = 20_000;
/** Home's own connection comes first; without one the party gets its own. */
const OPEN_MS = 400;
const CONNECT_MS = 15_000;
const UNAVAILABLE = "Parties aren’t available here right now.";

const none: PartyInvite[] = [];

type Client = Pick<
    LobbyConnection,
    | "seat"
    | "resumeFrom"
    | "groupAction"
    | "setLobbyPresence"
    | "setPlay"
    | "connect"
    | "close"
    | "snapshot"
>;
type Open = (
    identity: LobbyIdentity,
    seat: string | undefined,
    onChange: (client: Client, next: LobbySnapshot) => void
) => Promise<Client>;

/** What the page around the party knows (PartyCompanion.tsx). */
export interface PartyPage {
    identity: LobbyIdentity & { userId: string };
    /** False on Home, whose own connection carries the party. */
    connects: boolean;
    /** The party game this page is (`PartyPlay.id`). */
    play?: string;
}

/**
 * One party, one connection, on every page.
 *
 * Home and the lobby hold the page's connection (useLobbySocial): they
 * `claim` the visitor's seat, then report what they hear. Any other page of a
 * visitor in a party opens a connection of its own. Between two of them the
 * lobby keeps the visitor's place, and gives it to whoever names the seat
 * they had. If it has forgotten them, or restarted, the party's link brings
 * them back in.
 */
export class PartyStore {
    private listeners = new Set<() => void>();
    private client: Client | null = null;
    /** The connection is this store's own, not Home's or the lobby's. */
    private own = false;
    private opening = 0;
    private page: PartyPage | null = null;
    private timer: ReturnType<typeof setTimeout> | null = null;
    private heard: LobbySnapshot | null = null;
    /** The party to be in. Outlives connections, unlike what is heard. */
    private party: SavedParty | null = null;
    /** Asked back in, on the connection that is open now. */
    private restoring = false;
    /** Parties this visitor is leaving, so that nothing brings them back. */
    private left = new Set<string>();
    /** Connected to a lobby that never spoke of parties. */
    private without = false;
    private withoutTimer: ReturnType<typeof setTimeout> | null = null;
    private seen: { group?: LobbyGroup; self?: string; view?: PartyView } = {};
    /** Someone asked for a party on a page that had no connection. */
    private wanted = 0;
    private line: PartyLine;

    constructor(private open: Open, private now = Date.now) {
        this.line = this.draw();
    }
    subscribe = (listener: () => void) => {
        this.listeners.add(listener);
        return () => void this.listeners.delete(listener);
    };
    read = (): PartyLine => this.line;

    /** The game everyone is going to now, for a page that has not answered. */
    call = (): PartyPlay | null => {
        const play = this.line.view?.play;
        const { groupClock, groups } = this.heard ?? {};
        const at = groups?.find(({ id }) => id === this.line.view?.id)?.play
            ?.at;
        return play &&
            !play.joined &&
            play.id !== this.party?.answered &&
            play.id !== this.page?.play &&
            groupClock &&
            groupClock.serverNow - at < FOLLOW_MS
            ? play
            : null;
    };
    answerCall(id: string) {
        if (!this.party || this.party.answered === id) return;
        this.party.answered = id;
        this.changed();
    }

    // The page.
    setPage(page: PartyPage | null) {
        this.page = page;
        if (this.own) this.client?.setPlay(page?.play);
        this.settle();
    }
    /** The tab goes to another page, or to sleep. */
    hide() {
        if (!this.party) return;
        this.party.at = this.now();
        this.party.seat = this.client?.seat ?? this.party.seat;
        saveParty(this.party);
    }
    /** This page is the tab's again. `returned`: the browser had put it away. */
    show(returned = false) {
        const saved = takeSavedParty(this.now());
        if (returned && !saved) this.party = null;
        if (saved && (returned || !this.party)) {
            this.party = saved;
            if (saved.seat) this.client?.resumeFrom(saved.seat);
        }
        this.changed();
        this.settle();
    }

    // The connection of Home or the lobby.
    /** The seat to come back on. Whatever this store had open makes way. */
    claim(owner: string): string | undefined {
        this.drop();
        // Signing in keeps the party. Another account starts without one.
        const { party } = this;
        if (party && party.owner !== owner && !party.owner.startsWith("Anon-"))
            this.party = null;
        if (this.party) this.party.owner = owner;
        this.changed();
        return this.party?.seat;
    }
    hold(client: Client) {
        this.client = client;
        this.own = false;
        this.listen(client.snapshot);
    }
    /** They leave it on purpose, wherever the button is. */
    leaving(groupId?: string) {
        if (groupId) this.left.add(groupId);
    }
    receive(client: Client, next: LobbySnapshot) {
        if (client === this.client) this.listen(next);
    }
    release(client: Client) {
        if (client !== this.client) return;
        if (this.party) this.party.seat = client.seat ?? this.party.seat;
        this.client = null;
        this.heard = null;
        this.changed();
        this.settle();
    }

    private listen(next: LobbySnapshot) {
        this.heard = next;
        const connected = next.status === "connected" && next.groupsSupported;
        if (!connected) this.restoring = false;
        this.watchSupport(next);
        if (next.stopped === "removed") this.party = null;
        const group = connected ? this.chosen(next) : undefined;
        if (group) {
            const view = this.view(group, next.sessionId);
            const same = this.party?.view.joinCode === view.joinCode;
            this.party = {
                owner: this.party?.owner ?? this.page?.identity.userId ?? "",
                ...(same ? this.party : {}),
                seat: this.client?.seat ?? undefined,
                view,
                at: this.now(),
            };
            this.restoring = false;
        } else if (connected && this.party) {
            if (this.left.has(this.party.view.id)) this.party = null;
            else if (!this.restoring) this.restore(this.party, next);
        }
        this.changed();
        this.settle();
    }
    private watchSupport({ status, groupsSupported }: LobbySnapshot) {
        const silent = status === "connected" && !groupsSupported;
        if (!silent) {
            if (this.withoutTimer) clearTimeout(this.withoutTimer);
            this.withoutTimer = null;
            if (status === "connected") this.without = false;
        } else if (!this.withoutTimer && !this.without)
            this.withoutTimer = setTimeout(() => {
                this.withoutTimer = null;
                this.without = true;
                this.changed();
            }, SUPPORT_MS);
    }
    /** One party at a time: the one they are in, or the newest. */
    private chosen({ groups }: LobbySnapshot): LobbyGroup | undefined {
        const { joinCode } = this.party?.view ?? {};
        const here = groups.filter(({ id }) => !this.left.has(id));
        return (
            here.find((group) => group.joinCode === joinCode) ??
            here[here.length - 1]
        );
    }
    /** The same object until the party changes, for whoever renders it. */
    private view(group: LobbyGroup, self: string): PartyView {
        if (this.seen.group !== group || this.seen.self !== self)
            this.seen = { group, self, view: partyView(group, self) };
        return this.seen.view;
    }
    /** The place is gone, the party's link is not. */
    private restore(party: SavedParty, next: LobbySnapshot) {
        const { client } = this;
        const { joinCode: code, name } = party.view;
        this.restoring = true;
        const lasts = next.partyPlaySupported;
        void client
            .groupAction(
                lasts
                    ? { action: "restore", code, name }
                    : { action: "join", code }
            )
            .then(
                () => {},
                () => {
                    // Refused by the lobby, not cut off on the way.
                    if (this.client !== client || !this.restoring) return;
                    this.restoring = false;
                    if (this.party !== party) return;
                    this.party = null;
                    this.changed();
                    this.settle();
                }
            );
    }

    /** Opens this store's own connection, or puts it away. */
    private settle() {
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
        const { page } = this;
        if (this.client) {
            if (this.own && !this.wanted && !this.party) this.drop();
            return;
        }
        if (this.opening || !page) return;
        if (!this.wanted && !(this.party && page.connects)) return;
        this.timer = setTimeout(
            () => void this.connect(),
            this.wanted ? 0 : OPEN_MS
        );
    }
    private async connect() {
        if (this.client || !this.page || this.opening) return;
        const attempt = (this.opening = this.now() + Math.random());
        const { identity } = this.page;
        const client = await this.open(
            identity,
            this.party?.seat,
            (client, next) => this.receive(client, next)
        ).catch(() => null);
        if (this.opening !== attempt) {
            void client?.close();
            return;
        }
        this.opening = 0;
        if (!client) return;
        this.client = client;
        this.own = true;
        client.setLobbyPresence(false, { state: "space" });
        client.setPlay(this.page?.play);
        this.listen(client.snapshot);
        void client.connect();
    }
    private drop() {
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
        this.opening = 0;
        const { client } = this;
        if (!client || !this.own) return;
        if (this.party) this.party.seat = client.seat ?? this.party.seat;
        this.client = null;
        this.own = false;
        this.heard = null;
        void client.close();
        this.changed();
    }

    // The line.
    private changed() {
        const next = this.draw();
        const old = this.line;
        const keys = Object.keys(next) as (keyof PartyLine)[];
        if (keys.some((key) => next[key] !== old[key])) this.line = next;
        for (const listener of [...this.listeners]) listener();
    }
    private draw(): PartyLine {
        const { heard, party, client } = this;
        return {
            view: party ? party.view : null,
            invites: this.invites(heard?.invitations),
            status: heard?.status ?? (client || party ? "connecting" : "idle"),
            supported: !this.without,
            lasting: !!heard?.partyPlaySupported,
            limit: MAX_PARTY,
            create: this.create,
            joinByCode: this.joinByCode,
            answer: this.answer,
            invite: this.invite,
            leave: this.leave,
            setReady: this.setReady,
            makeLeader: this.makeLeader,
            play: this.play,
        };
    }
    private asked: {
        from?: LobbySnapshot["invitations"];
        invites: PartyInvite[];
    } = { invites: [] };
    private invites(from?: LobbySnapshot["invitations"]) {
        if (!from?.length) return none;
        if (this.asked.from !== from)
            this.asked = {
                from,
                invites: from.map(({ id, groupId, groupName, inviter }) => ({
                    id,
                    partyId: groupId,
                    partyName: groupName,
                    from: {
                        id: inviter.id,
                        name: inviter.name,
                        avatar: inviter.avatar,
                    },
                })),
            };
        return this.asked.invites;
    }
    /** The connection, once parties can be asked for on it. */
    private async ready(): Promise<Client> {
        const able = () =>
            this.heard?.status === "connected" && this.client
                ? this.heard.groupsSupported && this.client
                : null;
        this.wanted++;
        this.settle();
        try {
            if (able()) return able();
            return await new Promise<Client>((resolve, reject) => {
                const finish = (client: Client | null) => {
                    clearTimeout(timer);
                    stop();
                    if (client) resolve(client);
                    else reject(new Error(UNAVAILABLE));
                };
                const timer = setTimeout(
                    () => finish(able() || null),
                    CONNECT_MS
                );
                const stop = this.subscribe(() => {
                    const client = able();
                    if (client) finish(client);
                });
            });
        } finally {
            this.wanted--;
        }
    }
    /** Goes into a party, and out of any other. */
    private async enter(
        run: (client: Client) => Promise<{ groupId?: string }>
    ) {
        const client = await this.ready();
        const before = this.heard?.groups.map(({ id }) => id) ?? [];
        const { groupId } = await run(client);
        if (!groupId) return "";
        const other = before.filter((id) => id !== groupId);
        this.left.delete(groupId);
        other.forEach((id) => this.left.add(id));
        const group = this.heard?.groups.find(({ id }) => id === groupId);
        if (this.party && this.party.view.id !== groupId) this.party = null;
        if (group) this.adopt(group);
        for (const id of other)
            void client
                .groupAction({ action: "leave", groupId: id })
                .catch(() => {});
        return groupId;
    }
    private adopt(group: LobbyGroup) {
        const { heard } = this;
        this.party = {
            owner: this.party?.owner ?? this.page?.identity.userId ?? "",
            seat: this.client?.seat ?? undefined,
            view: this.view(group, heard.sessionId),
            at: this.now(),
        };
        this.changed();
        this.settle();
    }
    private create = (name = "Party") =>
        this.enter((client) =>
            client.groupAction({ action: "create", name, memberIds: [] })
        );
    private joinByCode = async (code: string) => {
        await this.enter((client) =>
            client.groupAction({ action: "join", code })
        );
    };
    private answer = async (invitationId: string, accepted: boolean) => {
        const answer = (client: Client) =>
            client.groupAction({
                action: "respond-invite",
                invitationId,
                accepted,
            });
        if (accepted) await this.enter(answer);
        else await answer(await this.ready());
    };
    private async ask(action: Parameters<Client["groupAction"]>[0]) {
        const client = await this.ready();
        // Gone already, by the time the lobby is asked to let go of it.
        const groupId = this.party?.view.id;
        if (!groupId && action.action === "leave") return;
        if (!groupId) throw new Error("This party is no longer available.");
        await client.groupAction({ ...action, groupId });
    }
    private invite = (inviteeId: string) =>
        this.ask({ action: "invite", inviteeId });
    private leave = async () => {
        const party = this.party;
        if (!party) return;
        const { id } = party.view;
        this.leaving(id);
        try {
            await this.ask({ action: "leave" });
        } catch (error) {
            this.left.delete(id);
            throw error;
        }
        if (this.party?.view.id === id) this.party = null;
        forgetSavedParty();
        this.changed();
        this.settle();
    };
    private setReady = (ready: boolean) => this.ask({ action: "ready", ready });
    private makeLeader = (memberId: string) =>
        this.ask({ action: "transfer", memberId });
    private play = (destination: PartyDestination) =>
        this.ask({ action: "play", destination });
}

const store = new PartyStore(async (identity, seat, onChange) => {
    const { LobbyConnection } = await import("@features/lobby/LobbyConnection");
    const client = new LobbyConnection(
        identity,
        (next) => onChange(client, next),
        { seat }
    );
    return client;
});

let awake = false;
/** The visitor's party on this page. */
/** Stand-in friends for pictures (`/?demo=4`). Only on the demo branch. */
const DEMO = [
    ["You", "orange"],
    ["Mina", "luna"],
    ["Theo", "tide"],
    ["Ines", "ember"],
    ["Kofi", "lime"],
    ["Yara", "summer"],
    ["Sol", "onyx"],
    ["Bea", "rex"],
];
let demoed = false;
function demo() {
    if (demoed) return;
    demoed = true;
    const count = Number(
        new URLSearchParams(window.location.search).get("demo")
    );
    if (!(count >= 1 && count <= 8)) return;
    const people = DEMO.slice(0, count).map(([name, model], index) => ({
        id: model,
        name,
        avatar: `/models/regulars/${model}.webp`,
        vrmUrl: `/models/regulars/${model}.vrm`,
        scale: 1,
        self: index === 0,
        leader: index === 0,
        ready: index === 1 || index === 2,
        away: false,
        playing: false,
    }));
    const line: PartyLine = {
        ...store.read(),
        view: {
            id: "demo",
            name: "Friday",
            joinCode: "demo-party-code-0000",
            leader: true,
            members: people,
            play: null,
        },
        status: "connected",
        supported: true,
        lasting: true,
        limit: 8,
    };
    store.read = () => line;
}
export function partyStore() {
    if (typeof window !== "undefined") demo();
    if (!awake && typeof window !== "undefined") {
        awake = true;
        if (!insideFrame()) wake();
    }
    return store;
}
/** A page inside another one has no party: it is the outer page's. */
export function insideFrame() {
    return window.parent !== window;
}
function wake() {
    store.show();
    window.addEventListener("pagehide", () => store.hide());
    window.addEventListener("pageshow", (event) => {
        if (event.persisted) store.show(true);
    });
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) store.hide();
        else store.show();
    });
}
