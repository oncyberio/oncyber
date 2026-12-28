/**
 * What the visitor is on, as the page works it out (`gameDevice`). Not the
 * devices a game claims to support: that is `GameDevice` in catalog.ts.
 */
export type VisitorDevice = "phone" | "tablet" | "headset" | "desktop";

export function gameDevice(
    nav:
        | { userAgent?: string; maxTouchPoints?: number }
        | undefined = typeof navigator !== "undefined" ? navigator : undefined
): VisitorDevice {
    const agent = nav?.userAgent ?? "";
    if (/OculusBrowser|Quest|Pico|VisionOS|XR\b/i.test(agent)) return "headset";
    if (/iPad|Tablet|PlayBook|Silk/i.test(agent)) return "tablet";
    if (/Android/i.test(agent))
        return /Mobile/i.test(agent) ? "phone" : "tablet";
    if (/iPhone|iPod|Mobile/i.test(agent)) return "phone";
    // An iPad asks for the desktop site by default: a Mac with a touch screen.
    if (/Macintosh/i.test(agent) && (nav?.maxTouchPoints ?? 0) > 1)
        return "tablet";
    return "desktop";
}
