// Server only. Photos are sold where the site signs payments, and nowhere
// else. They need no setting of their own.
import { tempoOrigin, tempoPrivyApp } from "../mainnet/serverConfig";
import { ORIGIN } from "../mainnet/terms";

/** Set once the collection exists, so that no other one is ever started. */
const COLLECTION: string | undefined = undefined;
/**
 * Whether the server may create that collection as soon as its wallet has
 * ETH. It can't be undone, so this stays off until the owner says so. The
 * shop stays closed meanwhile.
 */
const MAY_CREATE = false;

export function photoSettings(env: NodeJS.ProcessEnv) {
    const secret = env.PRIVY_GAME_SESSION_KEY?.trim();
    const pin = env.PINATA_JWT_KEY?.trim();
    if (
        env.LUNA_PHOTOS === "off" ||
        env.GAMES_PREVIEW === "0" ||
        tempoOrigin(env) !== ORIGIN ||
        !tempoPrivyApp(env) ||
        !(secret?.length >= 32) ||
        !pin
    )
        return;
    return {
        origin: ORIGIN,
        secret,
        pin,
        collection: COLLECTION,
        mayCreate: MAY_CREATE,
        tempo: ["https://rpc.tempo.xyz"],
        // The site's own address for Ethereum first. A public one stands in
        // when it doesn't answer, and carries transactions too.
        ethereum: [
            env.NEXT_PUBLIC_ETH_MAINNET_RPC?.trim(),
            "https://ethereum-rpc.publicnode.com",
        ],
    };
}
export type PhotoSettings = NonNullable<ReturnType<typeof photoSettings>>;
