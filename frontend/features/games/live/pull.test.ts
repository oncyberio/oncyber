/** @jest-environment node */
import { pull } from "@api/gameLive/pull";
import type { RpcServerContext } from "@utils/rpc/server";
import { pullLiveDraft } from "@utils/firestore/gameLive";
import { liveToken } from "./liveToken";

jest.mock("@utils/rpc/server", () => ({
    proc: ({ schema, handler }) =>
        function (input) {
            return handler.call(this, schema.parse(input));
        },
    NoApi: jest.fn(),
}));
jest.mock("../catalog", () => ({ gamesPreviewEnabled: () => true }));
jest.mock("./gameLive", () => ({ liveEditingAllowed: () => true }));
jest.mock("./liveGames", () => ({ mayLiveEdit: async () => true }));
jest.mock("@utils/firestore/gameLive", () => ({ pullLiveDraft: jest.fn() }));
jest.mock("./liveToken", () => ({
    ...jest.requireActual("./liveToken"),
    liveToken: jest.fn(() => "ticket"),
}));

const now = 1_800_000_000_000;
const draft = { version: 7, code: "game()", at: now - 7 * 86_400_000 };
const game = "sky-hop";
const owner = { userId: "owner" } as RpcServerContext;
const url = "/api/games/live/sky-hop/ticket.js";
const read = jest.mocked(pullLiveDraft);

beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Date, "now").mockReturnValue(now);
});
afterEach(() => jest.restoreAllMocks());

test.each([draft.at, now - 300_001, now + 1, undefined, NaN, String(now)])(
    "automatic discovery ignores stale or invalid timestamps (%p) before signing",
    async (at) => {
        read.mockResolvedValue({ ...draft, at: at as number });
        await expect(
            pull.call(owner, { game, after: 0, auto: true })
        ).resolves.toBeNull();
        expect(liveToken).not.toHaveBeenCalled();
    }
);

test.each([now, now - 300_000])(
    "a recent push at %p is discoverable",
    async (at) => {
        read.mockResolvedValue({ ...draft, at });
        await expect(
            pull.call(owner, { game, after: 0, auto: true })
        ).resolves.toEqual({
            version: draft.version,
            at,
            url,
        });
    }
);

test("explicit visits and CLI status checks can still read an older draft", async () => {
    const { version, at } = draft;
    read.mockResolvedValueOnce(draft).mockResolvedValueOnce({ version, at });
    await expect(pull.call(owner, { game, after: 0 })).resolves.toEqual({
        version,
        at,
        url,
    });
    await expect(pull.call(owner, { game, after: version })).resolves.toEqual({
        version,
        at,
    });
    expect(liveToken).toHaveBeenCalledTimes(1);
});
