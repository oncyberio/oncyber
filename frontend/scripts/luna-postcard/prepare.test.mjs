import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareTempoClient } from "./prepare.mjs";

const preview = "https://oncyber-git-dev-commerce-oncyber.vercel.app";
const production = "https://www.oncyber.com";

test("disabled builds do not read or write a client file", async () => {
    await prepareTempoClient(undefined, undefined);
});

test("a build publishes only its own Tempo callback, even on a reused workspace", async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "tempo-client-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const file = join(directory, "tempo-client.json");
    const source = await readFile(
        new URL("../../public/tempo-client.json", import.meta.url),
        "utf8"
    );
    await writeFile(file, source);
    await prepareTempoClient(file, preview);
    assert.equal(await readFile(file, "utf8"), source);
    for (const origin of [production, preview]) {
        await prepareTempoClient(file, origin);
        assert.deepEqual(JSON.parse(await readFile(file, "utf8")), {
            client_id: origin + "/tempo-client.json",
            client_name: "Oncyber",
            redirect_uris: [origin + "/"],
            grant_types: ["authorization_code"],
            response_types: ["code"],
            token_endpoint_auth_method: "none",
        });
    }
});
