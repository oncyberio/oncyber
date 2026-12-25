/** @jest-environment node */
import { getTurnIceServers } from "@utils/voiceChat/turnCredentials";
import { matchConfig } from "./matchConfig";

jest.mock("@utils/voiceChat/turnCredentials", () => ({
    getTurnIceServers: jest.fn(),
}));

const turn = jest.mocked(getTurnIceServers);
const getItem = jest.fn();
const servers = [{ urls: ["turn:relay.example.org"] }];

beforeEach(() => {
    getItem.mockReset().mockReturnValue(null);
    turn.mockReset().mockResolvedValue(servers);
    Object.defineProperties(globalThis, {
        RTCPeerConnection: { configurable: true, value: jest.fn() },
        crypto: { configurable: true, value: require("crypto").webcrypto },
        localStorage: { configurable: true, value: { getItem } },
    });
});

it("requires an explicit deployment policy even with consent", () => {
    getItem.mockReturnValue("1");
    for (const policy of [undefined, "", "1", "DIRECT", "true"]) {
        expect(matchConfig(policy)).toBeUndefined();
    }
    expect(turn).not.toHaveBeenCalled();
});

it("requires WebRTC and Web Crypto for either policy", () => {
    getItem.mockReturnValue("1");
    const rtc = globalThis.RTCPeerConnection;
    Object.defineProperty(globalThis, "RTCPeerConnection", {
        value: undefined,
    });
    expect(matchConfig("relay")).toBeUndefined();
    expect(matchConfig("direct")).toBeUndefined();
    Object.defineProperty(globalThis, "RTCPeerConnection", { value: rtc });
    Object.defineProperty(globalThis, "crypto", { value: {} });
    expect(matchConfig("relay")).toBeUndefined();
    expect(matchConfig("direct")).toBeUndefined();
    expect(turn).not.toHaveBeenCalled();
});

it("keeps direct ICE disabled without exact, readable parent consent", () => {
    for (const value of [null, "0", "true", " 1"]) {
        getItem.mockReturnValue(value);
        expect(matchConfig("direct")).toBeUndefined();
    }
    getItem.mockImplementation(() => {
        throw new Error("storage blocked");
    });
    expect(matchConfig("direct")).toBeUndefined();
    expect(turn).not.toHaveBeenCalled();
});

it("never upgrades relay policy to direct, even with consent or no TURN", async () => {
    getItem.mockReturnValue("1");
    const config = matchConfig("relay")!;
    expect(turn).not.toHaveBeenCalled();
    turn.mockResolvedValueOnce([]);
    expect(await config()).toBeNull();
    expect(await config()).toEqual({
        iceTransportPolicy: "relay",
        iceServers: servers,
    });
});

it("shares one pending TURN request and allows STUN only with consent", async () => {
    getItem.mockReturnValue("1");
    const config = matchConfig("direct")!;
    expect(getItem).toHaveBeenCalledWith("oncyber:direct-games");
    expect(turn).not.toHaveBeenCalled();
    const [first, second] = await Promise.all([config(), config()]);
    expect(turn).toHaveBeenCalledTimes(1);
    expect(first).toEqual(second);
    const stun = {
        urls: expect.arrayContaining([expect.stringMatching(/^stun:/)]),
    };
    expect(first?.iceServers).toEqual([stun, ...servers]);
    turn.mockResolvedValueOnce([]);
    expect((await config())?.iceServers).toEqual([stun]);
});
