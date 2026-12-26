/**
 * Puts a link on the clipboard, even one that is still being made. A page may
 * copy only while the visitor presses something, and in Safari that moment is
 * over once the page has waited for a server. There the clipboard takes the
 * promise of a text instead. Rejects when the link can't be made, or when the
 * browser doesn't let the page copy.
 */
export async function copyLink(link: string | Promise<string>) {
    const text = Promise.resolve(link);
    const { clipboard } = navigator;
    if (clipboard?.write && typeof ClipboardItem !== "undefined") {
        try {
            const item = new ClipboardItem({
                "text/plain": text.then(
                    (value) => new Blob([value], { type: "text/plain" })
                ),
            });
            return await clipboard.write([item]);
        } catch {
            // Without support for promises, or without permission: as text.
        }
    }
    const value = await text;
    await navigator.clipboard.writeText(value);
}
