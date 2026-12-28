/** @jest-environment node */
import { createHash } from "crypto";
import { EventEmitter } from "events";
import https from "https";
import { Readable } from "stream";
import { gatewayGet } from "./pinnedGateway";
import { verifyPinnedRelease } from "./pinnedUploads";

// The addresses are refused before any connection is made.
test("only https, without credentials", async () => {
    await expect(
        gatewayGet(new URL("http://gateway.example/ipfs/x/"))
    ).rejects.toThrow("Unsupported URL");
    await expect(
        gatewayGet(new URL("https://a:b@gateway.example/ipfs/x/"))
    ).rejects.toThrow("Unsupported URL");
});

test("a gateway name that resolves to this machine or a private network is refused", async () => {
    await expect(
        gatewayGet(new URL("https://localhost/ipfs/x/"), { timeoutMs: 2000 })
    ).rejects.toMatchObject({ code: "EADDRBLOCKED" });
    for (const host of ["127.0.0.1", "169.254.169.254", "10.0.0.8", "[::1]"])
        await expect(
            gatewayGet(new URL(`https://${host}/ipfs/x/`), { timeoutMs: 2000 })
        ).rejects.toThrow("Address not allowed");
});

describe("what Pinata's gateway answers", () => {
    const base = "https://gateway.example/ipfs/folder/";
    const sha256 = (text: string) =>
        createHash("sha256").update(text).digest("hex");
    /** The status and the text for each path; 404 for anything else. */
    let held: Record<string, [status: number, text: string]>;

    beforeEach(() => {
        jest.spyOn(https, "request").mockImplementation(((
            url: URL,
            _options: unknown,
            answer: (response: unknown) => void
        ) => {
            const [status, text] = held[url.href.slice(base.length)] ?? [
                404,
                "no such file",
            ];
            const request = new EventEmitter();
            return Object.assign(request, {
                destroy: () => request,
                end: () =>
                    answer(
                        Object.assign(
                            Readable.from(text ? [Buffer.from(text)] : []),
                            {
                                statusCode: status,
                                // A 204 has no length.
                                headers: text
                                    ? { "content-length": `${text.length}` }
                                    : {},
                            }
                        )
                    ),
            });
        }) as any);
    });
    afterEach(() => jest.restoreAllMocks());

    test("an empty file (204) is a file with nothing in it", async () => {
        held = { "empty.css": [204, ""], "a.js": [200, "export default 1"] };
        const { status, headers, body } = await gatewayGet(
            new URL("empty.css", base)
        );
        expect(status).toBe(200);
        expect(headers["content-length"]).toBe("0");
        const read: Buffer[] = [];
        for await (const chunk of body) read.push(chunk);
        expect(read).toEqual([]);
        expect((await gatewayGet(new URL("a.js", base))).headers).toEqual({
            "content-length": "16",
        });
        expect((await gatewayGet(new URL("no.css", base))).status).toBe(404);
    });

    test("a release that holds an empty file is the one that was checked", async () => {
        held = { "empty.css": [204, ""], "a.js": [200, "export default 1"] };
        const files = [
            { path: "empty.css", bytes: 0, sha256: sha256("") },
            { path: "a.js", bytes: 16, sha256: sha256("export default 1") },
        ];
        expect(await verifyPinnedRelease(base, files)).toEqual([]);
        // Nothing where there should be something is still a problem.
        held["a.js"] = [204, ""];
        expect(await verifyPinnedRelease(base, files)).toEqual([
            { path: "a.js", problem: "0 bytes, not 16" },
        ]);
    });
});
