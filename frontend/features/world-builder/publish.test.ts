/** @jest-environment node */
import { Blob } from "node:buffer";
import { createHash } from "crypto";
import api from "@api/gamePublish/_api";
import { releaseIdOf } from "@features/games/publish/publishedGames";
import { checkArrival } from "./arrival";
import { starter } from "./plan";
import { publishWorld } from "./publish";

jest.mock("@api/gamePublish/_api", () => ({
    begin: jest.fn(),
    finish: jest.fn(),
}));
jest.mock("./arrival", () => ({ checkArrival: jest.fn() }));

const plan = starter();
const id = "world-test";
const origin = "https://oncyber.test";
const uploadId = "a".repeat(24);
const html = "<!doctype html>";
const token = "local-only";
const describeFile = (path: string, body: string) => ({
    path,
    bytes: Buffer.byteLength(body),
    md5: createHash("md5").update(body).digest("hex"),
    sha256: createHash("sha256").update(body).digest("hex"),
});
const index = describeFile("index.html", html);
const files = [index, describeFile("plan.json", JSON.stringify(plan))];
const release = releaseIdOf(files);
const site = { mode: "site" as const, url: `/api/games/uploads/${uploadId}/` };
const signed = files.map((file) => ({
    path: file.path,
    url: "https://storage.googleapis.com/test/" + file.path + "?signature=demo",
    headers: { "Content-MD5": Buffer.from(file.md5, "hex").toString("base64") },
}));
const start = (
    upload: Awaited<ReturnType<typeof api.begin>>["upload"] = site,
    stored = false
) =>
    jest
        .mocked(api.begin)
        .mockResolvedValue({ release, uploadId, stored, upload } as Awaited<
            ReturnType<typeof api.begin>
        >);
const puts: { url: string; init: RequestInit }[] = [];
const original = global.fetch;
let shell: any;
beforeEach(() => {
    jest.resetAllMocks();
    start();
    jest.mocked(api.finish).mockResolvedValue({
        id,
        release,
        status: "unlisted",
        url: "/games/" + id,
    });
    Object.defineProperty(global, "window", {
        configurable: true,
        value: { location: new URL(origin) },
    });
    puts.length = 0;
    shell = {
        files: [index],
        entry: { title: "Template" },
        manifest: { name: "Template" },
    };
    global.fetch = async (url, init) => {
        if (url === "/world-builder/release.json")
            return { ok: true, json: async () => shell } as Response;
        if (url === "/world-builder/release/index.html")
            return {
                ok: true,
                arrayBuffer: async () => new TextEncoder().encode(html).buffer,
            } as Response;
        if (init?.method !== "PUT") throw new Error("unexpected request");
        puts.push({ url: String(url), init });
        return { ok: true } as Response;
    };
});
afterEach(() => {
    global.fetch = original;
    Reflect.deleteProperty(global, "window");
});

test("checks the scene and its exact release hashes, then sends only those bytes to the site", async () => {
    expect(await publishWorld(plan, id, token)).toBe("/games/" + id);
    expect(checkArrival).toHaveBeenCalledWith(plan);
    expect(api.begin).toHaveBeenCalledWith(
        expect.objectContaining({
            id,
            manifest: { name: plan.title },
            entry: expect.objectContaining({ id, title: plan.title }),
            files,
            check: expect.objectContaining({ status: "passed", release }),
        })
    );
    expect(puts).toHaveLength(2);
    for (const { url, init } of puts) {
        expect(url).toMatch(new RegExp("^" + origin + site.url));
        expect(init).toMatchObject({
            redirect: "error",
            credentials: "omit",
            headers: { Authorization: "Bearer " + token },
        });
        const bytes = new TextDecoder().decode(init.body as ArrayBuffer);
        expect(bytes).toBe(
            url.endsWith("plan.json") ? JSON.stringify(plan) : html
        );
    }
    expect(api.finish).toHaveBeenCalledWith({ uploadId });
});

test("storage receives signed headers with neither cookies nor session token", async () => {
    start({ mode: "storage", expires: 90, files: signed });
    await publishWorld(plan, id, token);
    for (const target of signed) {
        const { init } = puts.find(({ url }) => url === target.url);
        expect(init.headers).toEqual(target.headers);
        expect(init.credentials).toBe("omit");
        expect(init.redirect).toBe("error");
    }
});

test("checks even a previously stored release and skips the upload", async () => {
    start(site, true);
    await publishWorld(plan, id, token);
    expect(checkArrival).toHaveBeenCalledTimes(1);
    expect(puts).toHaveLength(0);
    expect(api.finish).toHaveBeenCalledTimes(1);
});

test("a changed asset, unsafe file path or failed arrival never starts publishing", async () => {
    shell.files = [{ ...index, sha256: "0".repeat(64) }];
    await expect(publishWorld(plan, id, token)).rejects.toThrow(/changed/);
    shell.files = [{ ...index, path: "../index.html" }];
    await expect(publishWorld(plan, id, token)).rejects.toThrow(/Invalid/);
    shell.files = [index];
    jest.mocked(checkArrival).mockRejectedValue(new Error("load failed"));
    await expect(publishWorld(plan, id, token)).rejects.toThrow(/load failed/);
    expect(api.begin).not.toHaveBeenCalled();
});

test("checks all destinations before sending a single byte", async () => {
    start({ ...site, url: "https://example.org" + site.url });
    await expect(publishWorld(plan, id, token)).rejects.toThrow(
        /Invalid upload/
    );
    start({
        mode: "storage",
        expires: 90,
        files: [
            signed[0],
            { ...signed[1], url: "https://example.org/plan.json" },
        ],
    });
    await expect(publishWorld(plan, id, token)).rejects.toThrow(
        /Invalid storage/
    );
    expect(puts).toHaveLength(0);
    expect(api.finish).not.toHaveBeenCalled();
});

test("a partial upload never advances the live release", async () => {
    const serve = global.fetch;
    global.fetch = (url, init) =>
        init?.method === "PUT" && String(url).endsWith("plan.json")
            ? Promise.resolve({ ok: false } as Response)
            : serve(url, init);
    await expect(publishWorld(plan, id, token)).rejects.toThrow(/file failed/);
    expect(api.finish).not.toHaveBeenCalled();
});

test("the card is a separate JPEG and never changes the release identity", async () => {
    const image = new Blob([new Uint8Array([255, 216, 255, 217])], {
        type: "image/jpeg",
    });
    await publishWorld(plan, id, token, image);
    expect(api.begin).toHaveBeenCalledWith(
        expect.objectContaining({
            files,
            check: expect.objectContaining({ release }),
        })
    );
    const card = puts.find((p) => p.url.endsWith("/thumbnail.jpg"));
    expect(card.init.body).toEqual(await image.arrayBuffer());
});
