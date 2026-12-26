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
    PartyReturn,
    PartyView,
} from "./partyLine";
import {
    partyPlay,
    partyView,
    returnDestination,
    returnTarget,
} from "./partyView";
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
> &
    Partial<Pick<LobbyConnection, "setPartyVoice">>;
type Open<C extends Client> = (
    identity: LobbyIdentity,
    seat: string | undefined,
    onChange: (client: Client, next: LobbySnapshot) => void
) => Promise<C>;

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
 * Home and the lobby hand their live connection to the party for a soft
 * trip, then take it back on return. A new document needs a new connection:
 * the lobby keeps the visitor's place for whoever names the same seat.
 */
export class PartyStore<C extends Client = Client> {
    private listeners = new Set<() => void>();
    private client: C | null = null;
    private social?: (snapshot: LobbySnapshot) => void;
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
    private seen: {
        group?: LobbyGroup;
        self?: string;
        view?: PartyView;
        call?: PartyPlay;
        cue?: number;
    } = {};
    /** Someone asked for a party on a page that had no connection. */
    private wanted = 0;
    private line: PartyLine;

    constructor(private open: Open<C>, private now = Date.now) {
        this.line = this.draw();
    }
    subscribe = (listener: () => void) => {
        this.listeners.add(listener);
        return () => void this.listeners.delete(listener);
    };
    read = (): PartyLine => this.line;

    /** The game everyone is going to now, for a page that has not answered. */
    call = (): PartyPlay | null => {
        const play = this.seen.view === this.line.view ? this.seen.call : null;
        return play &&
            !play.joined &&
            play.id !== this.party?.answered &&
            play.id !== this.page?.play &&
            !this.left.has(this.line.view.id) &&
            this.seen.cue !== undefined
            ? play
            : null;
    };
    /** Convert this play's server cue to the page's performance clock. */
    callAt(id: string) {
        if (this.seen.call?.id === id) return this.seen.cue;
    }
    answerCall(id: string) {
        if (this.call()?.id !== id) return false;
        this.party.answered = id;
        this.changed();
        return true;
    }
    /** Send on the current seat before the leader starts their local exit.
     * Never queue a trip to send after a reconnect or a change of party. */
    returnWithParty(target: PartyReturn): boolean {
        const { client, line } = this;
        const { view } = line;
        if (
            !client ||
            line.status !== "connected" ||
            !line.lasting ||
            !view?.leader ||
            view.members.length < 2 ||
            this.restoring ||
            this.left.has(view.id)
        )
            return false;
        void client
            .groupAction({
                action: "play",
                groupId: view.id,
                destination: returnDestination(target),
            })
            .catch(() => {
                // A rejected trip must not trap the leader on this page.
            });
        return true;
    }

    // The page.
    setPage(page: PartyPage | null) {
        this.page = page;
        if (page && this.own && this.party?.owner !== page.identity.userId)
            this.claim(page.identity.userId);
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
    hold(client: C, social?: (snapshot: LobbySnapshot) => void) {
        this.client = client;
        this.social = social;
        this.own = false;
        this.listen(client.snapshot);
    }
    /** Home unmounted. Keep a party member's socket and retire only the UI. */
    handOff(client: Client): boolean {
        if (client !== this.client || !this.party || client.snapshot.stopped)
            return false;
        this.social = undefined;
        this.own = true;
        client.setLobbyPresence(false, { state: "space" });
        client.setPlay(this.page?.play);
        return true;
    }
    /** Attach the new Home to the same person's connection. */
    resume(owner: string, social: (snapshot: LobbySnapshot) => void): C | null {
        if (
            !this.own ||
            !this.client ||
            this.party?.owner !== owner ||
            this.client.snapshot.stopped
        )
            return null;
        this.own = false;
        this.social = social;
        this.client.setPlay(undefined);
        return this.client;
    }
    /** They leave it on purpose, wherever the button is. */
    leaving(groupId?: string) {
        if (groupId) this.left.add(groupId);
    }
    receive(client: Client, next: LobbySnapshot) {
        if (client !== this.client) return;
        this.social?.(next);
        this.listen(next);
    }
    release(client: Client) {
        if (client !== this.client) return;
        if (this.party) this.party.seat = client.seat ?? this.party.seat;
        this.client = null;
        this.social = undefined;
        this.own = false;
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
                // A return is for existing followers only. The leader is
                // already going, and someone joining later starts here.
                ...(group.play &&
                returnTarget(group.play.destination) &&
                (!same || view.leader)
                    ? { answered: group.play.id }
                    : {}),
                seat: this.client?.seat ?? undefined,
                lasting: next.partyPlaySupported,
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
        if (this.seen.group !== group || this.seen.self !== self) {
            const call = partyPlay(group.play, self);
            const clock = this.heard?.groupClock;
            // Set the cue once, on first receipt. The next snapshot can
            // arrive after the leader entered, or after a socket reconnect.
            // Neither should cancel an existing trip or restart its notice.
            const cue =
                call && this.seen.call?.id === call.id
                    ? this.seen.cue
                    : call &&
                      clock &&
                      clock.serverNow - group.play.at < FOLLOW_MS
                    ? clock.receivedAt + (group.play.at - clock.serverNow)
                    : undefined;
            this.seen = {
                group,
                self,
                call,
                cue,
                view: partyView(group, self, call),
            };
        }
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
        this.client?.setPartyVoice?.(this.party?.view.id);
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
            // A dropped socket clears its capabilities before reconnect.
            // Never turn the same party's Play together into Play alone.
            lasting: heard?.groupsSupported
                ? !!heard.partyPlaySupported
                : !!party?.lasting,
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
    private async ready(joinCode?: string): Promise<Client> {
        const able = () => {
            if (
                this.heard?.status !== "connected" ||
                !this.heard.groupsSupported
            )
                return null;
            if (
                joinCode &&
                this.restoring &&
                this.party?.view.joinCode === joinCode
            )
                return null;
            return this.client;
        };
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
                    if (client || this.without) finish(client || null);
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
            lasting: heard.partyPlaySupported,
            view: this.view(group, heard.sessionId),
            ...(group.play && returnTarget(group.play.destination)
                ? { answered: group.play.id }
                : {}),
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
    private play = async (destination: PartyDestination) => {
        const code = this.party?.view.joinCode;
        if (!code) throw new Error("This party is no longer available.");
        // A fresh connection may be restoring our group under a new ID.
        // Bind this press to that party, never a different one joined later.
        const client = await this.ready(code);
        if (!this.heard?.partyPlaySupported) throw new Error(UNAVAILABLE);
        const view = this.party?.view;
        if (
            !view ||
            view.joinCode !== code ||
            this.left.has(view.id) ||
            client !== this.client
        )
            throw new Error("This party is no longer available.");
        await client.groupAction({
            action: "play",
            groupId: view.id,
            destination,
        });
    };
}

const store = new PartyStore<LobbyConnection>(
    async (identity, seat, onChange) => {
        const { LobbyConnection } = await import(
            "@features/lobby/LobbyConnection"
        );
        const client = new LobbyConnection(
            identity,
            (next) => onChange(client, next),
            { seat }
        );
        return client;
    }
);

let awake = false;
/** The visitor's party on this page. */
export function partyStore() {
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
