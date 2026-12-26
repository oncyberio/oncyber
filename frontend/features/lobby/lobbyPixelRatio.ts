/**
 * The lobby's drawing resolution.
 *
 * MSAA alone resolves in linear HDR and still reads jagged on avatar
 * outlines, so on a computer the lobby supersamples on top of it: 2x on
 * 1x screens, 1.5x on Retina, capped at 3. A phone already has a dense
 * screen, and every buffer the lobby keeps is the size of the screen: at
 * 3x an iPhone holds about 200 MB of them, enough with a world on top to
 * make Safari close the page. Phones draw at their native ratio, capped
 * at 2, with MSAA.
 */
export function lobbyPixelRatios(devicePixelRatio: number, phone: boolean) {
    const nativePixelRatio = Math.min(
        devicePixelRatio > 0 ? devicePixelRatio : 1,
        2
    );
    const supersampledPixelRatio = phone
        ? nativePixelRatio
        : Math.min(nativePixelRatio * (nativePixelRatio < 1.5 ? 2 : 1.5), 3);
    return { nativePixelRatio, supersampledPixelRatio };
}
