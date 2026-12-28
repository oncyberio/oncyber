// A round from the menu to its result (docs/games/rounds.md): what the
// visitor may start, the round itself (match.js runs it by the rules in
// round.js), what the interface shows of it, the one result it reports and
// the visitor's best. game.js walks and draws, and asks this file what is
// going on.
import { setHold } from "@oncyber/game-runtime/pad-hold";
import { matchAuthority } from "@oncyber/game-runtime/roster";
import manifest from "../game.json";
import { createMatch } from "./match.js";
import * as rules from "./round.js";

const { formats, solo } = manifest.party;
/** Seconds a line like "Dana joined in" stays. */
const SAID_FOR = 4;

/**
 * `bridge` is game.js's. `screen()` is the screen the game is on and
 * `show(name)` changes it: "arrival" (walking around), "menu", "match" and
 * "results". `options()` is what game.json offers a party this size.
 */
export function createPlay({
    bridge,
    services,
    signal,
    screen,
    show,
    options,
}) {
    const { link } = bridge;
    const { query } = bridge.config;
    // ?round=20: short rounds, for the check and the bot.
    const duration = Number(query.get("round")) || rules.ROUND_SECONDS;
    let focus = 0; // the menu's option the keys are on
    let auto = false; // nobody is at the controls: a check plays
    let ended = null; // how the last round went, for the results
    let said = { text: "", left: 0 };

    const self = () => link.roster.self || "self";
    // Names outlive their owners: whoever left is still on the board.
    const names = new Map();
    function nameOf(id) {
        const member = link.roster.members.find((one) => one.id === id);
        if (member) names.set(id, member.name);
        return id === self()
            ? services.identity.name
            : names.get(id) ?? "Player";
    }
    /** Ask the page for something. A page that can't says null. */
    const ask = (capability, operation, value = null) =>
        services.call(capability, operation, value, signal).catch(() => null);

    const match = createMatch({
        rules,
        link,
        authorityOf: matchAuthority,
        self,
        solo,
        formats: formats.map(({ id }) => id).filter((id) => id !== solo),
        onEvent({ type, id }) {
            if (type === "over") finish();
            else if (type === "joined")
                said = { text: `${nameOf(id)} joined in`, left: SAID_FOR };
            else if (type === "merged") {
                // Two rounds became one: report under the one that goes on.
                ask("results", "abandon");
                ask("results", "begin", { match: id });
            }
        },
    });

    // ------------------------------------------------- from menu to result

    /** Start a round, or join the one the party is playing. */
    function start(format, pilot = false) {
        leave();
        auto = pilot;
        const id = match.start(format, {
            seed: Math.random() * 2 ** 32,
            duration,
        });
        ask("results", "begin", { match: id });
        show("match");
    }

    /** The round is over: one result (docs/games/results.md), then the score. */
    function finish() {
        const { round, format } = match;
        const result = rules.result(round, {
            format,
            self: self(),
            name: nameOf,
        });
        ask("results", result ? "report" : "abandon", result);
        const beaten = keepBest(round.scores[self()] ?? 0);
        const winner = result?.teams[result.winner]?.players[0];
        ended = {
            title: !result
                ? "The round is over"
                : !winner
                ? "A tie"
                : winner.kind === "self"
                ? "You won"
                : `${winner.name} won`,
            rows: (result?.teams ?? []).map(({ score, players: [player] }) => ({
                name: player.name,
                score,
                mine: player.kind === "self",
            })),
            best: beaten ? "A new best" : best ? `Your best: ${best}` : "",
        };
        show("results");
    }

    /** Out of a round before it ends: nothing is reported. */
    function leave() {
        if (match.round && !match.round.over) ask("results", "abandon");
        match.leave();
    }

    // The visitor's best, kept between visits (docs/games/saved-data.md).
    // Null until it was read, so one that only failed to load is never
    // written over. What was saved is input, like anything from outside.
    let best = null;
    async function readBest() {
        const answer = await ask("saved", "get", { key: "best" });
        if (!answer || answer.outcome === "unavailable") return;
        const tiles = answer.value?.tiles;
        best = Number.isInteger(tiles) && tiles > 0 ? tiles : 0;
    }
    function keepBest(tiles) {
        if (best === null || tiles <= best) return false;
        best = tiles;
        ask("saved", "set", { key: "best", value: { tiles } });
        return true;
    }

    // ------------------------------------------------------------ controls

    /** The button that says yes: play, start, play again. */
    function go() {
        const joining = screen() === "arrival" && match.joinable();
        if (joining) start(joining.format);
        else if (screen() === "menu") start(options()[focus].id);
        else if (screen() !== "match") {
            focus = 0;
            show("menu");
        }
    }

    /** The button that says no: back to walking around. */
    function back() {
        if (screen() === "arrival") return;
        leave();
        show("arrival");
    }

    function press(pressed) {
        const card = screen() === "menu" || screen() === "results";
        // A tap on a controller's B closes a card. It never ends a round:
        // that takes the second game.json asks for ("hold").
        setHold("back", card ? 0 : undefined);
        if (pressed.back) back();
        // On a card the button that jumps says yes too: A, or Space.
        else if (pressed.interact || (card && pressed.jump)) go();
        else if (screen() === "menu" && (pressed.up || pressed.down)) {
            const { length } = options();
            focus = (focus + (pressed.up ? length - 1 : 1)) % length;
        }
    }

    // ----------------------------------------------- what the screen shows

    /** For ui.js, as plain data: only what the screen it is on needs. */
    function view() {
        const notice = said.left > 0 ? said.text : "";
        if (screen() === "arrival")
            return { notice, joining: !!match.joinable() };
        if (screen() === "menu")
            return {
                notice,
                focus,
                options: options().map(({ id, label }) => ({ id, label })),
            };
        if (screen() === "results") return { notice, ended };
        if (screen() !== "match") return { notice };
        const { scores, duration: total, elapsed } = match.round;
        return {
            notice,
            left: Math.ceil(total - elapsed),
            rows: Object.entries(scores).map(([id, score]) => ({
                name: nameOf(id),
                score,
                mine: id === self(),
            })),
        };
    }

    // `oncyber check` asks what is offered and what is being played, and
    // starts a format with nobody at the keyboard.
    link.report(() => ({
        options: options().map(({ id }) => ({ id, solo: id === solo })),
        phase: screen() === "match" ? "match" : "menu",
        match: match.report(),
    }));
    const stopChoosing = link.on("choose", (format) => {
        if (options().some(({ id }) => id === format)) start(format, true);
    });

    return {
        start,
        leave,
        go,
        back,
        view,
        /** Entered: read the best, and for a check play a round alone. */
        enter() {
            readBest();
            if (query.has("autoplay")) start(solo, true);
        },
        /** The party changed, and with it what it is offered. */
        party() {
            focus = 0;
        },
        /**
         * Once a frame, after walking: what was pressed (`context.pressed`)
         * and where the visitor stands, [x, z] in metres.
         */
        update(seconds, pressed, position) {
            said.left -= seconds;
            press(pressed);
            // On a phone: nothing to start while a round is on.
            const buttons = screen() === "match" ? ["jump", "run"] : null;
            bridge.showButtons?.(buttons);
            if (screen() !== "match") return;
            const claim = rules.claimAt(match.round, position);
            if (claim !== null) match.claim(claim);
            match.update(seconds);
        },
        /** The middle of the lit tile, or null when no round is on. */
        get tile() {
            return screen() === "match" ? rules.centre(match.round.tile) : null;
        },
        /** Which way to walk when a check plays, or null: the visitor walks. */
        pilot: (position) =>
            auto && screen() === "match"
                ? rules.wayToTile(match.round, position)
                : null,
        /** For the page's pausing: is anybody else in this round? */
        versus: () => match.versus,
        alone: () => screen() === "match" && !match.versus,
        away: (hidden) => match.away(hidden),
        /** What the check, the bot and you can ask about the round. */
        inspect: () => ({
            format: match.format,
            role: match.role,
            players: match.round ? rules.playing(match.round).length : 0,
            score: match.round?.scores[self()] ?? 0,
            best: best ?? 0,
        }),
        dispose() {
            match.leave();
            match.dispose();
            stopChoosing();
        },
    };
}
