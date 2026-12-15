/** @jest-environment node */
import { utils } from "ethers";
import sharp from "sharp";
// Resolve the real native addon with Node (Jest cannot resolve sharp's
// conditional .node export). No fixture substitution for image decoding.
jest.mock("sharp", () =>
    (process as any).getBuiltinModule("module").createRequire(__filename)(
        "sharp"
    )
);
import { principal, deliveryFor } from "./identity";
import { publishPrint } from "./media";
import { abi, typed, tokenId, type Card } from "./postcard";
import { serve, checkTransfers, requestSchema, type Entry } from "./service";
import { trialConfig } from "./serverConfig";

const signer = new utils.SigningKey(utils.hexZeroPad("0x01", 32));
const wallet = utils.computeAddress(signer.publicKey).toLowerCase(),
    parent = "0x" + "42".repeat(20),
    contract = "0x" + "66".repeat(20);
const subject = "did:privy:trial",
    account = "GoogleAccount",
    googleSubject = "google-id";
const linked = {
    id: parent,
    data: { type: "web3", chainType: "ethereum", accountId: parent },
};
const google = {
    walletId: account.toLowerCase(),
    type: "web2",
    providerId: "google.com",
};
const login = {
    type: "google_oauth",
    verified_at: 123,
    subject: googleSubject,
};
const external = {
    type: "wallet",
    chain_type: "ethereum",
    verified_at: 123,
    address: parent,
    wallet_client: "unknown",
};
const embedded = {
    ...external,
    id: "embedded",
    address: wallet,
    wallet_client: "privy",
    connector_type: "embedded",
    wallet_client_type: "privy",
    user_can_sign: true,
    delegated: false,
    imported: false,
};
const basic = principal(account, google, [], googleSubject);
const delivery = deliveryFor(basic, subject, [login, embedded]);
const cid = "b" + "a".repeat(58),
    uri = "ipfs://" + cid;
const photo = utils.id("image"),
    token = "fixture-only-sign-in";
test("Google retains the card, verified external primary or linked parent receives it", () => {
    expect(delivery).toEqual({ needs: "ready", wallet, recipient: wallet });
    expect(
        deliveryFor(
            principal(parent, { walletId: parent, type: "web3" }, []),
            subject,
            [external, embedded]
        )
    ).toMatchObject({ wallet, recipient: parent });
    const user = principal(
        account,
        { ...google, linkedAccounts: [parent] },
        [linked],
        googleSubject
    );
    expect(deliveryFor(user, subject, [login, embedded])).toEqual({
        needs: "link",
        parent,
    });
    expect(
        deliveryFor(user, subject, [login, external, embedded])
    ).toMatchObject({ wallet, recipient: parent });
    expect(deliveryFor(basic, subject, [login])).toEqual({ needs: "create" });
});
test("incomplete, mismatched or ambiguous identities fail closed", () => {
    for (const list of [
        [embedded],
        [login, embedded, embedded],
        [login, { ...embedded, delegated: true }],
        [login, { ...embedded, imported: true }],
        [{ ...login, subject: "other" }, embedded],
    ])
        expect(() => deliveryFor(basic, subject, list)).toThrow();
    expect(() =>
        principal(
            account,
            { ...google, linkedAccounts: [parent] },
            [],
            googleSubject
        )
    ).toThrow();
    expect(() =>
        principal(parent, { ...google, walletId: parent }, [])
    ).toThrow();
    expect(() =>
        principal(
            account,
            { ...google, linkedAccounts: [parent, wallet] },
            [
                linked,
                { id: wallet, data: { ...linked.data, accountId: wallet } },
            ],
            googleSubject
        )
    ).toThrow();
});
test("server only accepts explicitly configured test hosts", () => {
    const origin = "https://oncyber-git-dev-commerce-oncyber.vercel.app";
    const config: NodeJS.ProcessEnv = {
        NODE_ENV: "production",
        VERCEL_ENV: "preview",
        VERCEL_GIT_COMMIT_REF: "dev-commerce",
        MOMENTS_NETWORK: "sepolia",
        PRIVY_APP_ID: "mock",
        PRIVY_APP_SECRET: "test",
        MOMENTS_RELAY_APP_ID: "mock-relay",
        MOMENTS_RELAY_SECRET: "different",
        MOMENTS_RELAY_ID: "mock",
        MOMENTS_RELAY_POLICY: "mock-policy",
        MOMENTS_RELAY_ADDRESS: parent,
        MOMENTS_CONTRACT: contract,
        MOMENTS_RUNTIME_HASH: photo,
        MOMENTS_SEPOLIA_RPC: "https://test.invalid",
        MOMENTS_PINATA_TOKEN: "test",
    };
    expect(trialConfig(config, origin)?.origin).toBe(origin);
    expect(trialConfig(config, "https://test.example")).toBeUndefined();
    for (const override of [
        { VERCEL_ENV: "production" },
        { VERCEL_GIT_COMMIT_REF: "dev" },
        { MOMENTS_NETWORK: "mainnet" },
        { MOMENTS_RELAY_ID: "" },
        { PRIVY_APP_SECRET: undefined },
        { PRIVY_APP_ID: undefined },
        { MOMENTS_CONTRACT: undefined },
        { MOMENTS_RELAY_SECRET: "test" },
        { MOMENTS_SEPOLIA_RPC: "http://test.invalid" },
        { MOMENTS_RUNTIME_HASH: "0x00" },
    ])
        expect(trialConfig({ ...config, ...override }, origin)).toBeUndefined();
    expect(trialConfig(config, "null")).toBeUndefined();
});
test("validate, re-encode and pin exact public media and metadata only after consent", async () => {
    const create = async (size: number) =>
        (
            await sharp({
                create: {
                    width: size,
                    height: size,
                    channels: 3,
                    background: "red",
                },
            })
                .png()
                .toBuffer()
        ).toString("base64");
    const png = await create(1064);
    const pin = jest.fn(
        async (_bytes: Buffer, _type: string, _name: string) => cid
    );
    const offer = { score: 514, cans: 13 };
    await expect(publishPrint(await create(32), offer, pin)).rejects.toThrow();
    expect(pin).not.toHaveBeenCalled();
    const stored = await publishPrint(png, offer, pin);
    const metadata = JSON.parse(pin.mock.calls[1][0].toString());
    expect(metadata.image).toBe(uri);
    expect(metadata.image_sha256).toBe(utils.sha256(pin.mock.calls[0][0]));
    expect(metadata.attributes.map((a) => a.value)).toEqual([514, 13]);
    expect(stored.uri).toBe(uri);
    const request = {
        action: "publish",
        ...offer,
        token,
        wallet,
        recipient: wallet,
        consent: true,
        png,
    };
    expect(requestSchema.safeParse(request).success).toBe(true);
    for (const override of [
        { contract },
        { consent: false },
        { price: 0 },
        { cans: -1 },
        { to: parent },
        { score: 1e9 },
        { nonce: photo },
        { data: "0x" },
        { chainId: 1 },
    ])
        expect(
            requestSchema.safeParse({ ...request, ...override }).success
        ).toBe(false);
});
function context() {
    let entry: Entry;
    const store = {
        reserve: jest.fn(async () => {}),
        create: async (e: Entry) => {
            entry = e;
        },
        read: async () => ({ ...entry }),
        claim: async () => {
            if (entry.state !== "ready") return false;
            entry.state = "submitting";
            return true;
        },
        sent: async (_: Entry, hash: string) => {
            entry.state = "sent";
            entry.hash = hash;
        },
    };
    return {
        store,
        account,
        contract,
        verify: jest.fn(async () => ({ subject, delivery })),
        publish: jest.fn(async () => ({ uri, photo })),
        submit: jest.fn(async () => utils.id("mock tx")),
        receipt: jest.fn(async () => "confirmed" as const),
    };
}
const offer = {
    action: "publish" as const,
    consent: true as const,
    score: 15,
    cans: 2,
    token,
    png: "mock",
    wallet,
    recipient: wallet,
};
function consent(card: Card) {
    const d = typed(contract, card);
    return {
        action: "collect" as const,
        token,
        nonce: card.nonce,
        signature: utils.joinSignature(
            signer.signDigest(
                utils._TypedDataEncoder.hash(d.domain, d.types, card)
            )
        ),
    };
}
test("reject switched recipients, account changes, signature edits and expired requests", async () => {
    const ctx = context();
    await expect(serve(ctx, { ...offer, recipient: parent })).rejects.toThrow();
    expect(ctx.publish).not.toHaveBeenCalled();
    const { card } = (await serve(ctx, offer)) as { card: Card };
    const ok = consent(card);
    await expect(
        serve(ctx, consent({ ...card, recipient: parent }))
    ).rejects.toThrow();
    await expect(
        serve({ ...ctx, account: "someone else" }, ok)
    ).rejects.toThrow();
    await expect(
        serve(
            { ...ctx, verify: async () => ({ subject: "else", delivery }) },
            ok
        )
    ).rejects.toThrow();
    card.deadline = 1;
    await expect(serve(ctx, consent(card))).rejects.toThrow();
    expect(ctx.submit).not.toHaveBeenCalled();
});
test("two clicks, one submission, no success until receipt", async () => {
    const ctx = context();
    const { card } = (await serve(ctx, offer)) as { card: Card };
    const body = consent(card);
    const a = await Promise.all([serve(ctx, body), serve(ctx, body)]);
    expect(a).toContainEqual(expect.objectContaining({ state: "pending" }));
    expect(ctx.submit).toHaveBeenCalledTimes(1);
    expect(
        await serve(ctx, { action: "status", nonce: card.nonce, token })
    ).toMatchObject({ state: "confirmed" });
    expect(ctx.receipt).toHaveBeenCalledTimes(1);
});
test("a lost relay response cannot silently send twice", async () => {
    const ctx = context();
    const { card } = (await serve(ctx, offer)) as { card: Card };
    const body = consent(card);
    ctx.submit.mockRejectedValueOnce(new Error("timeout"));
    await expect(serve(ctx, body)).rejects.toThrow();
    expect(await serve(ctx, body)).toEqual({ state: "submitting" });
    expect(ctx.submit).toHaveBeenCalledTimes(1);
});
test("receipt checks require both ordered transfers from the correct contract", async () => {
    const ctx = context();
    const { card } = (await serve(ctx, offer)) as { card: Card };
    const c = { ...card, recipient: parent };
    const log = (a: string, b: string) => ({
        address: contract,
        ...abi.encodeEventLog(abi.getEvent("Transfer"), [a, b, tokenId(c)]),
    });
    const mint = log("0x" + "0".repeat(40), wallet),
        transfer = log(wallet, parent);
    expect(checkTransfers(c, contract, [mint, transfer])).toBe(true);
    expect(checkTransfers(c, contract, [mint])).toBe(false);
    expect(checkTransfers(c, contract, [transfer, mint])).toBe(false);
    expect(
        checkTransfers(c, contract, [mint, { ...transfer, address: wallet }])
    ).toBe(false);
});
