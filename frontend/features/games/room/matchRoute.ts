/** "direct" also tries a relay. "relay" tries nothing else. */
export type MatchRoute = "direct" | "relay";
/** How to connect by the way the room allows, or null: play by the room. */
export type IceConfig = (route: MatchRoute) => Promise<RTCConfiguration | null>;

/**
 * The way the room allows, from the message that carries `rtc`; null for
 * none. Anything unclear reads as the closed way: `unsaid` is what a server
 * from before `route` meant.
 */
export function readMatchRoute(
    message: any,
    unsaid: MatchRoute
): MatchRoute | null {
    if (message?.rtc !== 1) return null;
    const { route = unsaid } = message;
    return route === "direct" ? "direct" : "relay";
}
