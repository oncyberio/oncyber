// Who runs a round, and how the others follow it (docs/games/rounds.md).
//
// Alone, the visitor's own browser runs the round. In a party one member,
// the authority, runs it: it steps the rules and sends the whole round as a
// small snapshot on the party's match channel. Everyone else sends what
// they did (a claim) and draws what the snapshots say. When the authority
// drops, leaves, hides its tab or says nothing for three seconds, the next
// member carries the round on from the last snapshot it heard. A round in
// progress can be joined at any time.
//
// What a round is, only `rules` knows (round.js here). No renderer and no
// page in this file either: test/match.test.js plays whole rounds through a
// room made of plain objects.

/** The authority is taken to be gone after this long without a word. */
const SILENT_MS = 3000;
/** A round nobody has mentioned for this long can't be joined. */
const FORGOTTEN_MS = 4000;
/** A claim that got no answer is made again this often. */
const AGAIN_MS = 400;

/**
 * `rules`: the functions round.js lists. `link`: the party's link, from
 * the host (`bridge.link`). `authorityOf`: the runtime's `matchAuthority`.
 * `self()`: the visitor's id. `formats` and `solo` are game.json's: the
 * formats members play each other in, and the one that needs nobody.
 * `onEvent({ type })` hears `joined` (with `id`), `merged` (with `id`),
 * `taken-over` and `over`.
 */
export function createMatch({
    rules,
    link,
    authorityOf,
    self,
    formats,
    solo,
    now = () => performance.now(),
    newId = () =>
        `round-${Date.now().toString(36)}${Math.random()
            .toString(36)
            .slice(2, 10)}`,
    onEvent = () => {},
}) {
    let round = null;
    let format = "";
    let role = ""; // "solo", "authority" or "guest"
    let authority = ""; // whose word the round is
    let heard = 0; // when it last spoke
    let hidden = false;
    // A round of the party's that this visitor is not in, and the id of the
    // last one that ended: a snapshot of it may still be on its way.
    let open = null;
    let ended = "";
    // Claims sent to the authority, and when.
    const claimed = new Map();

    const member = (id) => link.roster.members.find((m) => m.id === id);
    const here = (id) => member(id)?.state === "here";
    const playing = () => !!round && !round.over;
    const send = (data, to) => link.channel.event(data, to);

    /** Take another member's word for the round. */
    function follow(next, itsFormat, from) {
        if (from !== authority) claimed.clear();
        round = next;
        format = itsFormat;
        role = "guest";
        authority = from;
        heard = now();
        if (round.over) end();
    }

    function end() {
        ended = round.id;
        onEvent({ type: "over" });
    }

    /** Whoever ran the round is gone: the next member runs it. */
    function takeOver(gone) {
        rules.leave(round, gone);
        const left = [...new Set([...rules.playing(round), self()])].filter(
            (id) => id === self() || here(id)
        );
        authority = authorityOf(link.roster, left) || self();
        heard = now();
        claimed.clear();
        // Someone else's to run: their snapshots are on the way.
        if (authority !== self()) return;
        role = "authority";
        rules.join(round, self());
        onEvent({ type: "taken-over" });
    }

    /** The one running the round steps away: whoever is next runs it. */
    function handOver() {
        // Not the snapshot that was waiting to go: it would take it back.
        link.channel.state(null);
        send(["yours", round.id]);
        link.channel.flush();
    }

    /** A snapshot of a round. */
    function hear(from, itsFormat, value) {
        const next = formats.includes(itsFormat)
            ? rules.read(value, (id) => !!member(id))
            : null;
        if (!next) return;
        if (!playing()) {
            if (next.over) ended = next.id;
            open =
                next.id === ended
                    ? null
                    : { round: next, format: itsFormat, from, at: now() };
        } else if (role === "authority") {
            // Two members run a round: the one the roster names goes on.
            if (authorityOf(link.roster, [self(), from]) === self()) return;
            if (next.id !== round.id) onEvent({ type: "merged", id: next.id });
            send(["join", next.id], from);
            follow(next, itsFormat, from);
        } else if (role === "guest" && next.id === round.id) {
            // Someone else's word counts only once the authority is gone or
            // has gone quiet: it handed the round on, or lost it.
            const quiet = !here(authority) || now() - heard > 1000;
            if (from === authority || quiet) follow(next, itsFormat, from);
        }
    }

    function receive({ from, data }) {
        if (!Array.isArray(data) || from === self() || !member(from)) return;
        const [kind, id, value] = data;
        if (kind === "round") return hear(from, id, value);
        if (kind === "yours" && open?.from === from) open = null;
        if (!playing() || id !== round.id) return;
        if (role === "authority") {
            if (kind === "claim") rules.claim(round, from, value);
            else if (kind === "leave" || kind === "yours")
                rules.leave(round, from);
            else if (kind === "join") {
                const known = rules.playing(round).includes(from);
                if (rules.join(round, from) && !known)
                    onEvent({ type: "joined", id: from });
            }
        } else if (kind === "yours" && from === authority) takeOver(from);
    }

    function lost({ member: { id } }) {
        if (open?.from === id) open = null;
        if (!playing()) return;
        if (role === "authority") rules.leave(round, id);
        else if (role === "guest" && id === authority) takeOver(id);
    }

    const stop = [
        link.on("match", receive),
        link.on("dropped", lost),
        link.on("left", lost),
    ];

    function forget() {
        round = null;
        format = role = authority = "";
        claimed.clear();
    }

    return {
        get round() {
            return round;
        },
        get format() {
            return format;
        },
        get role() {
            return role;
        },
        /** True while a round other people can be in is being played. */
        get versus() {
            return playing() && role !== "solo";
        },
        /** The party's round in progress that the visitor could join, or null. */
        joinable() {
            if (open && (!here(open.from) || now() - open.at > FORGOTTEN_MS))
                open = null;
            return open;
        },
        /**
         * Start a round, or join the party's if one is being played.
         * `settings` go to the rules' `create`. Returns the round's id,
         * which everyone in it reports the result under.
         */
        start(wanted, settings) {
            const joining = wanted === solo ? null : this.joinable();
            this.leave();
            if (joining) {
                open = null;
                follow(joining.round, joining.format, joining.from);
                send(["join", round.id], authority);
            } else {
                format = wanted;
                role = wanted === solo ? "solo" : "authority";
                authority = self();
                round = rules.create({
                    ...settings,
                    id: newId(),
                    players: [self()],
                });
            }
            return round.id;
        },
        /**
         * The visitor did something the rules may count. A claim says what
         * it is about ("lit tile 12"), so hearing it twice counts once.
         */
        claim(claim) {
            if (!playing() || hidden) return;
            if (role !== "guest") return void rules.claim(round, self(), claim);
            const key = JSON.stringify(claim);
            if (now() - (claimed.get(key) ?? -Infinity) < AGAIN_MS) return;
            claimed.set(key, now());
            send(["claim", round.id, claim], authority);
        },
        /** Once a frame. */
        update(seconds) {
            if (!playing()) return;
            if (role === "guest") {
                // The clock runs on between two snapshots.
                round.elapsed = Math.min(
                    round.duration,
                    round.elapsed + seconds
                );
                if (now() - heard > SILENT_MS) takeOver(authority);
            } else rules.step(round, seconds);
            if (role === "authority") {
                const words = ["round", format, rules.snapshot(round)];
                // The last word must arrive: an event, and at once.
                if (round.over) {
                    link.channel.state(null);
                    send(words);
                    link.channel.flush();
                } else link.channel.state(words);
            }
            if (role !== "solo") link.channel.pump();
            if (round.over && role !== "guest") end();
        },
        /** Out of the round, before it ends or once it has been shown. */
        leave() {
            if (playing() && role === "authority") handOver();
            else if (playing() && role === "guest") {
                send(["leave", round.id], authority);
                link.channel.flush();
            }
            forget();
        },
        /**
         * The tab was hidden or shown (docs/games/loading-and-pausing.md).
         * A hidden one draws no frames, so somebody else runs the round.
         */
        away(isHidden) {
            hidden = isHidden;
            if (!playing() || role === "solo") return;
            if (!hidden) {
                // Back: ask whoever kept the round going for the place.
                if (role === "guest") send(["join", round.id], authority);
                heard = now();
                return;
            }
            const others = rules
                .playing(round)
                .filter((id) => id !== self() && here(id));
            if (role !== "authority" || !others.length) return;
            handOver();
            role = "guest";
            authority = authorityOf(link.roster, others) || others[0];
            heard = now();
        },
        /** What the party check asks about the round (`link.report`). */
        report() {
            if (!playing()) return null;
            return {
                format,
                players: rules.playing(round),
                authority,
                role,
                progress: Math.round(round.elapsed * 10),
                standIns: [],
            };
        },
        dispose() {
            for (const off of stop) off();
        },
    };
}
