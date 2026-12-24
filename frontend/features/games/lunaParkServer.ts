import type { GameFrame } from "./publish/gameRelease";
import type { GameEntry } from "./catalog";
import { gameKillSwitch, killSwitchForRelease } from "./health/gameDisabled";
import {
    isLunaBirdsFrame,
    LUNA_BIRDS_RELEASE,
    LUNA_BIRDS_ROOM,
    LUNA_BIRDS_SAVES,
    LUNA_DEV_RELEASE,
    LUNA_DEV_ROOM,
    LUNA_DEV_SAVES,
    PARK_DEPLOYMENT_ID,
} from "./lunaBirdsRelease";
import { commerceOrigin } from "./commerce/mainnet/serverConfig";
import { PARK } from "./townsfolk/npcCast";

export type ParkHeaders = Record<string, string | string[] | undefined>;

// Both the asset API and the route require the deployment's own alias.
export function parkDeployment(headers?: ParkHeaders) {
    const branch = process.env.VERCEL_GIT_COMMIT_REF;
    // TEMP, this branch's preview only: never merge this commit.
    const pad = "claude/project-thread-vdtnzj";
    if (branch !== "dev" && branch !== "dev-commerce" && branch !== pad)
        return null;
    const commerce = branch === "dev-commerce";
    if (commerce && process.env.LUNA_SHARED_BUILD === "0") return null;
    const release = commerce ? LUNA_BIRDS_RELEASE : LUNA_DEV_RELEASE;
    const host = "oncyber-git-" + branch.replace("/", "-") + "-oncyber.vercel.app";
    const origin = "https://" + host;
    const deployment = process.env.VERCEL_DEPLOYMENT_ID;
    if (
        !deployment ||
        !PARK_DEPLOYMENT_ID.test(deployment) ||
        process.env.VERCEL !== "1" ||
        process.env.GAMES_PREVIEW === "0" ||
        process.env.NEXT_PUBLIC_GAMES_PREVIEW !== "1" ||
        process.env.VERCEL_ENV !== "preview" ||
        ((!commerce || process.env.VERCEL_TARGET_ENV) &&
            process.env.VERCEL_TARGET_ENV !== "preview") ||
        process.env.VERCEL_GIT_REPO_OWNER !== "oncyberio" ||
        process.env.VERCEL_GIT_REPO_SLUG !== "oncyber" ||
        ((!commerce || process.env.VERCEL_BRANCH_URL) &&
            process.env.VERCEL_BRANCH_URL !== host) ||
        process.env.VERCEL_GIT_PULL_REQUEST_ID ||
        headers?.host !== host ||
        (headers.origin !== undefined &&
            headers.origin !== "null" &&
            headers.origin !== origin) ||
        (headers["x-forwarded-host"] !== undefined &&
            headers["x-forwarded-host"] !== host) ||
        headers["x-forwarded-proto"] !== "https"
    )
        return null;
    const root = "/api/luna-park/" + deployment + "/" + release + "/";
    return { deployment, release, root, origin };
}

// The published listing still has to exist. Preserve explicit requests for a
// retained version, the old park, editing and the registered game's pause.
export function previewPark(
    game: GameEntry,
    frame: GameFrame,
    headers?: ParkHeaders
): { game: GameEntry; frame: GameFrame } | null {
    if (
        game.id !== PARK ||
        !game.registered ||
        frame.source !== "hosted" ||
        !frame.release ||
        frame.preview !== undefined ||
        killSwitchForRelease(gameKillSwitch(PARK), frame.release).paused
    )
        return null;
    const build = parkDeployment(headers);
    if (!build) return null;
    // Double dashes are reserved from game registration. The native public
    // and party rooms still use Arena's supported social and party grammar.
    const { release } = build;
    const birds = release === LUNA_BIRDS_RELEASE;
    // On dev the same build sells only while dev's address signs payments.
    const commerce = birds || commerceOrigin(process.env) === build.origin;
    const branchRoom = birds ? LUNA_BIRDS_ROOM : PARK + "--pad-" + release;
    const selected: GameFrame = {
        source: "branch",
        src: build.root + "index.html",
        branchRoom,
        savedNamespace: birds ? LUNA_BIRDS_SAVES : PARK + "--pad",
        release,
    };
    // The pinned park only keeps the features declared by the live game.
    // Never copy live prices, NPCs, or grants into the ordinary dev park.
    if (commerce) {
        selected.hostFeatures = frame.hostFeatures;
        if (!isLunaBirdsFrame(selected)) {
            if (birds) return null;
            // dev keeps its park, without the shop.
            delete selected.hostFeatures;
        }
    }
    const best = { scope: "visitor", stateVersion: 1, maxBytes: 128 } as const;
    // A visitor's record against each opponent at the chess and checkers
    // tables. Theirs alone, like the bests.
    const boards = {
        scope: "visitor",
        stateVersion: 1,
        maxBytes: 8192,
    } as const;
    // What the visitor chose under Settings in More (graphics, exposure...).
    const settings = {
        scope: "visitor",
        stateVersion: 1,
        maxBytes: 512,
    } as const;
    return {
        game: {
            ...game,
            room: null,
            socialRoom: "oncyber-" + branchRoom + "-social-v1",
            together: true,
            relay: false,
            ...(birds
                ? {}
                : {
                      saved: {
                          cans: best,
                          river: best,
                          // The river is a race on time now: its best time.
                          "river-best": best,
                          tomatoes: best,
                          inflatable: best,
                          boards,
                          settings,
                      },
                  }),
        },
        frame: selected,
    };
}
