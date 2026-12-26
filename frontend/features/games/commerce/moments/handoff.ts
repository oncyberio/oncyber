import type { Offer } from "./sepolia/postcard";

// Anonymous sign-in can reload the Oncyber page. Keep only the rendered
// print in this tab. Bind it to the signing-in account. Never store tokens.
const key = "oc.luna87.return-print.v1";
const ttl = 5 * 60 * 1000;
export function keepPrint(
    account: string,
    /** The print, or its PNG as a data address. */
    print: HTMLCanvasElement | string,
    offer: Offer
) {
    try {
        if (!account || typeof account !== "string") return false;
        const png =
            typeof print === "string" ? print : print.toDataURL("image/png");
        if (png.length > 4000022) return false;
        const expires = Date.now() + ttl;
        sessionStorage.setItem(
            key,
            JSON.stringify({ account, expires, ...offer, png })
        );
        window.setTimeout(() => {
            try {
                const item = sessionStorage.getItem(key);
                if (item && JSON.parse(item).expires === expires)
                    sessionStorage.removeItem(key);
            } catch {
                /* Storage may have been cleared or disabled. */
            }
        }, ttl);
        return true;
    } catch {
        return false;
    }
}
export function takePrint(account: string) {
    try {
        const value = sessionStorage.getItem(key);
        if (!value) return;
        sessionStorage.removeItem(key);
        const data = JSON.parse(value);
        const { score, cans, png, expires } = data;
        if (
            !account ||
            account !== data.account ||
            !Number.isSafeInteger(expires) ||
            expires <= Date.now() ||
            expires > Date.now() + ttl ||
            !Number.isInteger(score) ||
            score < 0 ||
            score > 999999 ||
            !Number.isInteger(cans) ||
            cans < 0 ||
            cans > 9999 ||
            typeof png !== "string" ||
            png.length > 4000022 ||
            !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(png)
        )
            return;
        return { offer: { score, cans } as Offer, png };
    } catch {
        return;
    }
}
export async function decodePrint(png: string) {
    const img = new Image();
    img.src = png;
    await img.decode();
    if (img.naturalWidth !== 1064 || img.naturalHeight !== 1064)
        throw Error("Wrong size");
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1064;
    canvas.getContext("2d")!.drawImage(img, 0, 0);
    return canvas;
}
