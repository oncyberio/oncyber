import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareTempoClient, checkWalletApp } from "./prepare.mjs";

const preview = "https://oncyber-git-dev-commerce-oncyber.vercel.app";
const production = "https://www.oncyber.com";

test("only the fixed Privy app can receive credentials and diagnostic errors stay private", async () => {
    const app = { appId: "cmxp5lanf003w0hjjo7n5fi7u", appSecret: "sensitive" };
    const settings = {
        id: app.appId,
        custom_jwt_auth: true,
        embedded_wallet_config: { mode: "user-controlled-server-wallets-only" },
    };
    let calls = 0;
    const check = async (url, options) => {
        calls++;
        assert.equal(url, "https://api.privy.io/v1/apps/" + app.appId);
        assert.equal(options.redirect, "error");
        assert.equal(options.headers["privy-app-id"], app.appId);
        return Response.json(settings);
    };
    assert.equal(
        await checkWalletApp({ ...app, appId: "other" }, check),
        "missing credentials"
    );
    assert.equal(calls, 0);
    assert.equal(
        await checkWalletApp(app, check),
        "app credentials and TEE verified, JWT flag on, provider exchange untested"
    );
    settings.custom_jwt_auth = false;
    assert.equal(await checkWalletApp(app, check), "JWT setting unconfirmed");
    assert.equal(
        await checkWalletApp(app, () => {
            throw Error(app.appSecret);
        }),
        "settings unavailable"
    );
    assert.equal(
        await checkWalletApp(
            app,
            () => new Response(app.appSecret, { status: 401 })
        ),
        "app credentials rejected"
    );
});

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
