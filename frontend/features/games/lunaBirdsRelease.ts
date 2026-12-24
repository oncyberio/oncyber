import type { GameFrame } from "./publish/gameRelease";
import { PARK } from "./townsfolk/npcCast";

export const LUNA_BIRDS_RELEASE = "f01519a61b09fe4a";
export const LUNA_BIRDS_SAVES = PARK + "--dev-commerce";
export const LUNA_BIRDS_ROOM = LUNA_BIRDS_SAVES + "-" + LUNA_BIRDS_RELEASE;

const deploymentId = "dpl_[a-zA-Z0-9]{10,64}";
export const PARK_DEPLOYMENT_ID = new RegExp("^" + deploymentId + "$");
const birdsSrc = new RegExp(
    "^/api/luna-park/" +
        deploymentId +
        "/" +
        LUNA_BIRDS_RELEASE +
        "/index\\.html$"
);

// The site checks the deployment and host separately. Both the registered
// game and the reviewed bundle must still support these exact features.
export function isLunaBirdsFrame(frame?: GameFrame): boolean {
    return (
        frame?.source === "branch" &&
        frame.preview === undefined &&
        frame.release === LUNA_BIRDS_RELEASE &&
        typeof frame.src === "string" &&
        birdsSrc.test(frame.src) &&
        frame.branchRoom === LUNA_BIRDS_ROOM &&
        frame.savedNamespace === LUNA_BIRDS_SAVES &&
        Array.isArray(frame.hostFeatures) &&
        frame.hostFeatures.length === 2 &&
        frame.hostFeatures.includes("commerce") &&
        frame.hostFeatures.includes("moments")
    );
}
