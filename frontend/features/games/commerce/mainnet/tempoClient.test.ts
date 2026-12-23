/** @jest-environment node */
import { ORIGIN } from "./terms";

const client = require("../../../../public/tempo-client.json");

// These dependencies live in the isolated SDK, which is installed only
// for commerce builds. Run this check in ordinary frontend CI as well.
function plugin(name: string, exports: object) {
    let path: string;
    try {
        path = require.resolve(name, { paths: [__dirname + "/sdk"] });
    } catch {
        return jest.doMock(name, () => exports, { virtual: true });
    }
    jest.doMock(path, () => exports);
}

const create = jest.fn((config) => config);
plugin("accounts", {
    Accounts: { create },
    Store: { memory: () => ({}) },
    Permissions: {},
});
plugin("accounts/plugins/dialog", { dialog: () => ({}) });
plugin("accounts/plugins/viem", { viem: () => ({}) });
plugin("viem", {
    createPublicClient: () => ({}),
    http: () => ({}),
    parseAbi: () => [],
});
plugin("viem/chains", { tempo: {} });
plugin("viem/tempo", {});
jest.doMock("./sdk/allowance.js", () => ({
    allowance: ({ keyedAccount }) => ({ authorize: keyedAccount }),
}));
jest.doMock("./sdk/sweep.js", () => ({
    sweep: ({ keyedAccount }) => ({ start: keyedAccount }),
}));
const { openTempo } = require("./sdk/index.js");

test("the public client lists only its own callback and code flow", () => {
    expect(client).toEqual({
        client_id: ORIGIN + "/tempo-client.json",
        client_name: "Oncyber",
        redirect_uris: [ORIGIN + "/"],
        grant_types: ["authorization_code"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
    });
});

test("direct, cash-out and both grant clients match the published registration", () => {
    const page = { location: { origin: ORIGIN } };
    Object.assign(page, { top: page });
    Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: page,
    });
    try {
        page.location.origin = "https://another-deployment.vercel.app";
        expect(() => openTempo()).toThrow("unavailable");
        expect(create).not.toHaveBeenCalled();
        page.location.origin = ORIGIN;
        const api = openTempo();
        api.authorize();
        api.sweep.start();
        expect(create).toHaveBeenCalledTimes(4);
        for (const [config] of create.mock.calls) {
            expect(config.clientId).toBe(client.client_id);
            expect(config.redirectUri).toBe(client.redirect_uris[0]);
            expect(config.clientSecret).toBeUndefined();
            expect(config.clientAssertion).toBeUndefined();
            expect(config.scope).toBe("");
        }
    } finally {
        Reflect.deleteProperty(globalThis, "window");
    }
});
