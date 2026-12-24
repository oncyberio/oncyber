import { GAME_MESSAGE_PREFIX } from "./contract.ts";
import { pageOrigin } from "./pageOrigin.ts";

export type GameMenuItem = {
    id: string;
    label: string;
    /** Makes the item a picture card. A file of the game's own (landscape,
     * about 640 by 340) or something already drawn, such as a canvas. The
     * pixels are sent to the page, never the address. */
    image?: string | ImageBitmapSource;
    /** A quieter second line under the picture, up to 48 characters. */
    note?: string;
};
type SentItem = {
    id: string;
    label: string;
    note?: string;
    image?: ImageBitmap;
};

const CARD_WIDTH = 640;
async function cardPicture(image: string | ImageBitmapSource) {
    let source = image;
    if (typeof source === "string") {
        const answer = await fetch(source);
        if (!answer.ok) throw new Error(`${source}: ${answer.status}`);
        source = await answer.blob();
    }
    const whole = await createImageBitmap(source);
    if (whole.width <= CARD_WIDTH && whole.height <= CARD_WIDTH * 2)
        return whole;
    const fit = Math.min(
        CARD_WIDTH / whole.width,
        (CARD_WIDTH * 2) / whole.height
    );
    const small = await createImageBitmap(whole, {
        resizeWidth: Math.max(1, Math.round(whole.width * fit)),
        resizeHeight: Math.max(1, Math.round(whole.height * fit)),
        resizeQuality: "high",
    });
    whole.close();
    return small;
}

/** The items are listed at once as plain rows; pictures follow as they load,
 * and one that can't be loaded leaves its item a row.
 * Offer game actions after the page handshake. Keep a local entry point
 * until the page confirms the complete list (old pages will never reply). */
export function connectGameMenu(options: {
    items: readonly GameMenuItem[];
    /** A page may offer one reply port for a requested photo. */
    onAction(id: string, reply?: MessagePort): void;
    onReady?(ids: string[]): void;
    window?: Window;
}) {
    const win = options.window ?? window;
    const origin = pageOrigin(win.location);
    const items: SentItem[] = options.items.map(({ id, label }) => ({
        id,
        label,
    }));
    const ids = items.map(({ id }) => id);
    let active = false;
    let disposed = false;
    const post = (items: SentItem[]) =>
        win.parent.postMessage(
            { type: GAME_MESSAGE_PREFIX + "menu", items },
            origin
        );
    const receive = (event: MessageEvent) => {
        if (disposed || event.source !== win.parent || event.origin !== origin)
            return;
        const data = event.data;
        if (data?.type === GAME_MESSAGE_PREFIX + "menu-ready") {
            if (
                active ||
                !Array.isArray(data.ids) ||
                data.ids.length !== ids.length ||
                !ids.every((id, i) => id === data.ids[i])
            )
                return;
            active = true;
            options.onReady?.([...ids]);
        } else if (
            active &&
            data?.type === GAME_MESSAGE_PREFIX + "menu-action" &&
            ids.includes(data.id)
        )
            options.onAction(data.id, event.ports?.[0]);
    };
    if (win.parent !== win) {
        win.addEventListener("message", receive);
        post(items);
        const pictures = options.items.flatMap(({ image, note }, index) =>
            image
                ? cardPicture(image).then(
                      (picture) => {
                          items[index].image = picture;
                          if (note) items[index].note = note;
                      },
                      (error) => console.warn("[oncyber] menu picture:", error)
                  )
                : []
        );
        if (pictures.length)
            void Promise.all(pictures).then(() => {
                if (!disposed && items.some(({ image }) => image)) post(items);
            });
    }
    return {
        dispose() {
            if (disposed || win.parent === win) return;
            disposed = true;
            win.removeEventListener("message", receive);
            post([]);
            items.forEach(({ image }) => image?.close());
        },
    };
}
