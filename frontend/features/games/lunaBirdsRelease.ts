import type { GameFrame } from "./publish/gameRelease";
import { PARK } from "./townsfolk/npcCast";

export const LUNA_BIRDS_RELEASE = "d4c04c9e0475c5ec";
export const LUNA_BIRDS_SAVES = PARK + "--dev-commerce";
export const LUNA_BIRDS_ROOM = LUNA_BIRDS_SAVES + "-" + LUNA_BIRDS_RELEASE;

/**
 * The park's newest build, which dev serves (luna-park.bin). While dev's
 * address signs payments, this build sells there too.
 */
export const LUNA_DEV_RELEASE = "574aa1f020c49f16";
export const LUNA_DEV_SAVES = PARK + "--dev";
export const LUNA_DEV_ROOM = LUNA_DEV_SAVES + "-" + LUNA_DEV_RELEASE;

const deploymentId = "dpl_[a-zA-Z0-9]{10,64}";
export const PARK_DEPLOYMENT_ID = new RegExp("^" + deploymentId + "$");
const packSrc = (release: string) =>
    new RegExp(
        "^/api/luna-park/" + deploymentId + "/" + release + "/index\\.html$"
    );
const shops = [
    {
        release: LUNA_BIRDS_RELEASE,
        room: LUNA_BIRDS_ROOM,
        saves: LUNA_BIRDS_SAVES,
        src: packSrc(LUNA_BIRDS_RELEASE),
    },
    {
        release: LUNA_DEV_RELEASE,
        room: LUNA_DEV_ROOM,
        saves: LUNA_DEV_SAVES,
        src: packSrc(LUNA_DEV_RELEASE),
    },
];

// The site checks the deployment and host separately. Both the registered
// game and the reviewed bundle must still support these exact features.
export function isLunaBirdsFrame(frame?: GameFrame): boolean {
    const shop = shops.find((one) => one.release === frame?.release);
    return (
        !!shop &&
        frame?.source === "branch" &&
        frame.preview === undefined &&
        typeof frame.src === "string" &&
        shop.src.test(frame.src) &&
        frame.branchRoom === shop.room &&
        frame.savedNamespace === shop.saves &&
        Array.isArray(frame.hostFeatures) &&
        frame.hostFeatures.length === 2 &&
        frame.hostFeatures.includes("commerce") &&
        frame.hostFeatures.includes("moments")
    );
}
