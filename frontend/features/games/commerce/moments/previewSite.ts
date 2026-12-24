import origins from "../mainnet/origins.json";

// The preview address whose build carries the shop. Next publishes only the
// origin selected by the deployment policy (mainnet/serverConfig.js).
export const shopSite = () =>
    process.env.NEXT_PUBLIC_GAME_TEMPO_ORIGIN === origins.dev
        ? origins.dev
        : origins.preview;

// The simulator has no provider, account, transaction or upload capability.
// The production site, embeds and unrelated previews never offer it.
export function previewSite(origin: string) {
    if (origin === shopSite()) return true;
    return /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]+)?$/.test(
        origin
    );
}
