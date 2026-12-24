// The simulator has no provider, account, transaction or upload capability.
// The production site, dev, embeds and unrelated previews never offer it.
export function previewSite(origin: string) {
    if (origin === "https://oncyber-git-dev-commerce-oncyber.vercel.app")
        return true;
    return /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]+)?$/.test(
        origin
    );
}
