/** @jest-environment node */
import { getTurnIceServers } from "@utils/voiceChat/turnCredentials";
import { matchConfig } from "./matchConfig";

jest.mock("@utils/voiceChat/turnCredentials", () => ({
    getTurnIceServers: jest.fn(),
}));

const turn = jest.mocked(getTurnIceServers);
const servers = [{ urls: ["turn:relay.example.org"] }];

beforeEach(() => {
    turn.mockReset().mockResolvedValue(servers);
    Object.defineProperties(globalThis, {
        RTCPeerConnection: { configurable: true, value: jest.fn() },
        crypto: { configurable: true, value: require("crypto").webcrypto },
    });
});

it("requires an explicit deployment policy", () => {
    for (const policy of [undefined, "", "1", "DIRECT", "true"])
        expect(matchConfig(policy, "ace", "ace")).toBeUndefined();
    expect(turn).not.toHaveBeenCalled();
});

it("covers the games the site names, and no other", () => {
    for (const policy of ["direct", "relay"]) {
        for (const games of [undefined, "", "*", "acer", "padel, face"])
            expect(matchConfig(policy, games, "ace")).toBeUndefined();
        expect(matchConfig(policy, "", "")).toBeUndefined();
        expect(matchConfig(policy, "hotfoot, ace", "ace")).toBeDefined();
    }
});

it("requires WebRTC and Web Crypto for either policy", () => {
    const rtc = globalThis.RTCPeerConnection;
    const none = () => {
        expect(matchConfig("relay", "ace", "ace")).toBeUndefined();
        expect(matchConfig("direct", "ace", "ace")).toBeUndefined();
    };
    Object.defineProperty(globalThis, "RTCPeerConnection", {
        value: undefined,
    });
    none();
    Object.defineProperty(globalThis, "RTCPeerConnection", { value: rtc });
    Object.defineProperty(globalThis, "crypto", { value: {} });
    none();
    expect(turn).not.toHaveBeenCalled();
});

it("never upgrades relay policy to direct, even with no TURN", async () => {
    const config = matchConfig("relay", "ace", "ace")!;
    expect(turn).not.toHaveBeenCalled();
    turn.mockResolvedValueOnce([]);
    expect(await config()).toBeNull();
    const relayed = { iceTransportPolicy: "relay", iceServers: servers };
    turn.mockClear();
    expect(await Promise.all([config(), config()])).toEqual([relayed, relayed]);
    expect(turn).toHaveBeenCalledTimes(1);
});

it("asks for no relay when links are direct", async () => {
    const config = await matchConfig("direct", "ace", "ace")!();
    const urls = config!.iceServers!.flatMap((server) => server.urls);
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.every((url) => url.startsWith("stun:"))).toBe(true);
    expect(config!.iceTransportPolicy).toBeUndefined();
    expect(turn).not.toHaveBeenCalled();
});
