/**
 * Copies a link, also one that is still being made. Safari lets a page copy
 * only during the press itself, so it is handed the promise there and then;
 * elsewhere the link is written when it is ready. False when the browser
 * refuses: show the link instead.
 */
export async function copyLink(
    link: string | Promise<string>
): Promise<boolean> {
    const clipboard = navigator.clipboard;
    if (!clipboard) return false;
    if (typeof link !== "string" && typeof ClipboardItem === "function") {
        const blob = link.then(
            (text) => new Blob([text], { type: "text/plain" })
        );
        // Whoever made the promise answers for it; here it only copies.
        blob.catch(() => {});
        try {
            await clipboard.write([new ClipboardItem({ "text/plain": blob })]);
            return true;
        } catch {
            // Not every browser takes a promise: write it plainly.
        }
    }
    try {
        await clipboard.writeText(await link);
        return true;
    } catch {
        return false;
    }
}
