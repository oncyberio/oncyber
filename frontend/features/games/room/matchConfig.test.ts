/** @jest-environment node */
import { readFileSync } from "fs";
import { join } from "path";
import { getTurnIceServers } from "@utils/voiceChat/turnCredentials";
import { MATCH_PROTOCOL, unsaidTableRoute, matchConfig } from "./matchConfig";
import { readMatchRoute } from "./matchRoute";

jest.mock("@utils/voiceChat/turnCredentials", () => ({
    getTurnIceServers: jest.fn(),
}));

const turn = jest.mocked(getTurnIceServers);
const servers = [{ urls: ["turn:relay.example.org"] }];
/** A game built on the current runtime, with nothing configured. */
const game = { game: "ace", protocol: MATCH_PROTOCOL };
const urls = (config: RTCConfiguration | null) =>
    config!.iceServers!.flatMap((server) => server.urls);

beforeEach(() => {
    turn.mockReset().mockResolvedValue(servers);
    Object.defineProperties(globalThis, {
        RTCPeerConnection: { configurable: true, value: jest.fn() },
        crypto: { configurable: true, value: require("crypto").webcrypto },
    });
});

it("is on for a new build with nothing set, straight first and TURN second", async () => {
    const config = matchConfig(game)!;
    expect(turn).not.toHaveBeenCalled();
    const direct = await config("direct");
    expect(direct!.iceTransportPolicy).toBeUndefined();
    expect(urls(direct).some((url) => url.startsWith("stun:"))).toBe(true);
    expect(urls(direct)).toContain("turn:relay.example.org");
    // With no TURN configured, straight or not at all.
    turn.mockResolvedValueOnce([]);
    const alone = urls(await config("direct"));
    expect(alone.every((url) => url.startsWith("stun:"))).toBe(true);
});

it("never makes a relayed way direct, even with no TURN", async () => {
    for (const policy of [undefined, "", "on", "direct", "relay"]) {
        const config = matchConfig({ ...game, policy })!;
        turn.mockResolvedValueOnce([]);
        expect(await config("relay")).toBeNull();
        expect(await config("relay")).toEqual({
            iceTransportPolicy: "relay",
            iceServers: servers,
        });
    }
});

it("keeps the old forcing values", async () => {
    // "relay": through TURN whatever the room allows.
    const relay = matchConfig({ ...game, policy: "relay" })!;
    expect((await relay("direct"))!.iceTransportPolicy).toBe("relay");
    turn.mockClear();
    // "direct": without TURN.
    const direct = matchConfig({ ...game, policy: "direct" })!;
    const config = await direct("direct");
    expect(urls(config).every((url) => url.startsWith("stun:"))).toBe(true);
    expect(turn).not.toHaveBeenCalled();
});

it("turns off for everyone, or for the games named", () => {
    for (const policy of ["off", "0", "room", "DIRECT", "typo"])
        expect(matchConfig({ ...game, policy })).toBeUndefined();
    for (const except of ["ace", "padel, ace"])
        expect(matchConfig({ ...game, except })).toBeUndefined();
    for (const except of [undefined, "", "acer, padel, face"])
        expect(matchConfig({ ...game, except })).toBeDefined();
    // Off wins over any list that would turn it on.
    const tried = "ace,hotfoot";
    expect(matchConfig({ ...game, tried, except: "ace" })).toBeUndefined();
    expect(
        matchConfig({
            game: "hotfoot",
            protocol: 0,
            tried: "hotfoot",
            except: "hotfoot",
        })
    ).toBeUndefined();
});

it("keeps an older build on the room unless it was tried", () => {
    for (const protocol of [0, 1, NaN])
        expect(matchConfig({ game: "ace", protocol })).toBeUndefined();
    expect(matchConfig({ game: "hotfoot", protocol: 0 })).toBeUndefined();
    const old = { game: "ace", protocol: 0 };
    expect(matchConfig({ ...old, tried: "padel, ace" })).toBeDefined();
    expect(matchConfig({ ...old, tried: "acer" })).toBeUndefined();
    expect(matchConfig({ game: "", protocol: 2, tried: "" })).toBeUndefined();
});

it("opens tables of a room that names no route only where the site did", () => {
    expect(unsaidTableRoute("ace", "direct", "padel, ace")).toBe("direct");
    for (const [game, policy, tried] of [
        ["ace", "direct", undefined],
        ["ace", "direct", "acer"],
        ["ace", undefined, "ace"],
        ["ace", "relay", "ace"],
        ["", "direct", ""],
    ])
        expect(unsaidTableRoute(game, policy, tried)).toBe("relay");
});

it("speaks the runtime's protocol", () => {
    const runtime = readFileSync(
        join(__dirname, "../../../../games/runtime/src/match.ts"),
        "utf8"
    );
    expect(runtime).toContain(
        `export const MATCH_PROTOCOL = ${MATCH_PROTOCOL};`
    );
});

it("requires WebRTC and Web Crypto", () => {
    const rtc = globalThis.RTCPeerConnection;
    Object.defineProperty(globalThis, "RTCPeerConnection", {
        value: undefined,
    });
    expect(matchConfig(game)).toBeUndefined();
    Object.defineProperty(globalThis, "RTCPeerConnection", { value: rtc });
    Object.defineProperty(globalThis, "crypto", { value: {} });
    expect(matchConfig(game)).toBeUndefined();
});

it("asks for TURN once for links made together", async () => {
    const config = matchConfig(game)!;
    await Promise.all([config("relay"), config("direct"), config("relay")]);
    expect(turn).toHaveBeenCalledTimes(1);
});

it("reads a route it does not know as the closed one", () => {
    expect(readMatchRoute({ route: "direct" }, "direct")).toBeNull();
    expect(readMatchRoute({ rtc: 1 }, "relay")).toBe("relay");
    expect(readMatchRoute({ rtc: 1 }, "direct")).toBe("direct");
    expect(readMatchRoute({ rtc: 1, route: "direct" }, "relay")).toBe("direct");
    for (const route of ["relay", "", null, "DIRECT", 1])
        expect(readMatchRoute({ rtc: 1, route }, "direct")).toBe("relay");
});
