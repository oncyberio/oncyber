// The check's page hands a game the lobby's own animation clips, as the
// site's page does (frontend/features/games/motion): it says so in the
// identity it sends (`motion: true`) and answers each `motion` request with
// the set asked for. The clips are the avatar kit's copies of the lobby's
// files (games/kits/avatar/motion, kept in step by `npm run motion` there),
// served by the check's own server: the game's frame fetches nothing.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GUEST_AVATAR_PATH } from "../../games/runtime/src/avatar.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const MOTION = join(root, "games/kits/avatar/motion");
const GUEST_AVATAR = join(root, "games/kits/avatar/models/summer.vrm");
const SETS = ["locomotion", "emotes"];

/** What the page adds to its `identity` message: it hands clips over. */
export const MOTION_OFFER = "motion: true";

/**
 * Injected as source into a check page: `lobbyMotion(event, frame)` answers
 * a game's `motion` request. A set the server does not have answers null,
 * and the game plays its stand-ins.
 */
export const motionHarness = `function lobbyMotion(event, frame) {
    const type = event.data && event.data.type;
    if (typeof type !== "string" || !type.endsWith(":motion")) return;
    const { set, nonce } = event.data;
    const answer = (clips) => frame.contentWindow.postMessage({ type, set, nonce, clips }, "*");
    if (!${JSON.stringify(SETS)}.includes(set)) return answer(null);
    fetch("/__check/motion/" + set + ".json").then((r) => (r.ok ? r.json() : null)).then(answer, () => answer(null));
}`;

/**
 * Oncyber's guest avatar, at the site's own address for it: what a game's
 * runtime asks for when a visitor has no avatar (runtime/src/avatar.ts).
 * True when the request was this one's.
 */
export function serveGuestAvatar(url, res) {
    if (url.pathname !== GUEST_AVATAR_PATH) return false;
    res.writeHead(200, {
        "content-type": "model/gltf-binary",
        "access-control-allow-origin": "*",
    });
    res.end(readFileSync(GUEST_AVATAR));
    return true;
}

/**
 * Serves what the site's page gives every game: `/__check/motion/<set>.json`
 * and the guest avatar. True when the request was one of these.
 */
export function serveMotion(url, res) {
    if (serveGuestAvatar(url, res)) return true;
    const match = /^\/__check\/motion\/([a-z]+)\.json$/.exec(url.pathname);
    if (!match) return false;
    const path = join(MOTION, `${match[1]}.json`);
    if (!SETS.includes(match[1]) || !existsSync(path)) {
        res.writeHead(404);
        res.end();
        return true;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(readFileSync(path));
    return true;
}
