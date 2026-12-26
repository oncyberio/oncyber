/** @jest-environment jsdom */
import { prepareHost } from "../live";

test("only a successful, same-account preview advertises mint, with no wallet data in the game", async () => {
    // Jest 27 lacks per-file jsdom URL options.
    const location = Object.getOwnPropertyDescriptor(window, "location")!;
    const previous = global.fetch;
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const post = jest
        .spyOn(frame.contentWindow!, "postMessage")
        .mockImplementation(() => {});
    const reply = {
        appId: "test",
        issuer: "0x" + "55".repeat(20),
        contract: "0x" + "33".repeat(20),
        method: "google",
        account: "verified",
    };
    global.fetch = jest.fn(async () => ({
        ok: true,
        json: async () => reply,
    })) as any;
    try {
        const controller = new AbortController();
        const attach = await prepareHost(reply.account, controller.signal);
        expect(attach).toBeDefined();
        const host = { frame, busy: () => false, pause: () => () => {} };
        const stop = attach!(host);
        expect(post).not.toHaveBeenCalled();
        stop();
        Object.defineProperty(window, "location", {
            configurable: true,
            value: new URL(
                "https://oncyber-git-dev-commerce-oncyber.vercel.app/games/luna-luna-1987"
            ),
        });
        const detach = attach!({
            frame,
            busy: () => false,
            pause: () => () => {},
        });
        expect(post).toHaveBeenCalledWith(
            {
                type: "oncyber:game:moments-ready",
                mode: "sepolia",
                printedCard: true,
            },
            "*"
        );
        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(global.fetch).toHaveBeenCalledWith(
            "/api/commerce/moments",
            expect.objectContaining({
                body: '{"action":"available"}',
                credentials: "same-origin",
                redirect: "error",
            })
        );
        detach();
        expect(post).toHaveBeenLastCalledWith(
            { type: "oncyber:game:moments-ready", mode: "off" },
            "*"
        );
    } finally {
        post.mockRestore();
        frame.remove();
        Object.defineProperty(window, "location", location);
        global.fetch = previous;
    }
});
