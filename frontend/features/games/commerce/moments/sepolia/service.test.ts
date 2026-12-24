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
        MOMENTS_ETHEREUM_RPC: "https://prices.invalid",
        MOMENTS_ISSUER_ID: "mock",
        MOMENTS_ISSUER_POLICY: "mock-policy",
        MOMENTS_ISSUER_ADDRESS: parent,
        MOMENTS_CONTRACT: contract,
        MOMENTS_RUNTIME_HASH: photo,
        MOMENTS_SEPOLIA_RPC: "https://test.invalid",
        MOMENTS_PINATA_TOKEN: "test",
    };
    expect(trialConfig(config, origin)?.origin).toBe(origin);
    const shared = {
        ...config,
        MOMENTS_ETHEREUM_RPC: undefined,
        MOMENTS_SEPOLIA_RPC: undefined,
        MOMENTS_PINATA_TOKEN: undefined,
        NEXT_PUBLIC_ETH_MAINNET_RPC: "https://platform.invalid",
        PINATA_JWT_KEY: "platform-test",
    };
    expect(trialConfig(shared, origin)).toMatchObject({
        rpc: "https://ethereum-sepolia-rpc.publicnode.com",
        prices: "https://platform.invalid",
        pin: "platform-test",
    });
    expect(trialConfig({ ...shared, ...config }, origin)).toMatchObject({
        rpc: "https://test.invalid",
        prices: "https://prices.invalid",
        pin: "test",
    });
    for (const override of [
        { MOMENTS_PINATA_TOKEN: "" },
        { MOMENTS_SEPOLIA_RPC: "" },
        { MOMENTS_ETHEREUM_RPC: "" },
        { PINATA_JWT_KEY: undefined },
        { NEXT_PUBLIC_ETH_MAINNET_RPC: "http://platform.invalid" },
        { MOMENTS_SEPOLIA_RPC: shared.NEXT_PUBLIC_ETH_MAINNET_RPC },
        { MOMENTS_ISSUER_ADDRESS: undefined },
        { MOMENTS_ISSUER_POLICY: undefined },
        { MOMENTS_ISSUER_ID: undefined },
    ])
        expect(trialConfig({ ...shared, ...override }, origin)).toBeUndefined();
    expect(trialConfig(config, "https://test.example")).toBeUndefined();
    for (const override of [
        { VERCEL_ENV: "production" },
        { VERCEL_GIT_COMMIT_REF: "dev" },
        { MOMENTS_NETWORK: "mainnet" },
        { MOMENTS_ISSUER_ID: "" },
        { PRIVY_APP_SECRET: undefined },
        { PRIVY_APP_ID: undefined },
        { MOMENTS_CONTRACT: undefined },
        { MOMENTS_ETHEREUM_RPC: undefined },
        { MOMENTS_SEPOLIA_RPC: "http://test.invalid" },
        { MOMENTS_RUNTIME_HASH: "0x00" },
    ])
        expect(trialConfig({ ...config, ...override }, origin)).toBeUndefined();
    expect(trialConfig(config, "null")).toBeUndefined();
});
test("only the Oncyber dev-commerce preview inherits the deployed issuer and contract", () => {
    const origin = "https://oncyber-git-dev-commerce-oncyber.vercel.app";
    const hosted: NodeJS.ProcessEnv = {
        NODE_ENV: "production",
        VERCEL: "1",
        VERCEL_ENV: "preview",
        VERCEL_GIT_COMMIT_REF: "dev-commerce",
        VERCEL_GIT_REPO_OWNER: "oncyberio",
        VERCEL_GIT_REPO_SLUG: "oncyber",
        PRIVY_APP_ID: "mock",
        PRIVY_APP_SECRET: "mock",
        NEXT_PUBLIC_ETH_MAINNET_RPC: "https://rpc.invalid",
        PINATA_JWT_KEY: "mock",
    };
    expect(trialConfig(hosted, origin)?.contract).toBe(
        "0x376e66fBFcA22A6276240d26310d9aF8efb10bf0"
    );
    for (const override of [
        { VERCEL_ENV: "production" },
        { VERCEL_GIT_COMMIT_REF: "dev" },
        { VERCEL_GIT_REPO_OWNER: "fork" },
        { MOMENTS_NETWORK: "off" },
        { MOMENTS_CONTRACT: contract },
        { MOMENTS_RUNTIME_HASH: photo },
        { MOMENTS_ISSUER_ADDRESS: parent },
    ])
        expect(trialConfig({ ...hosted, ...override }, origin)).toBeUndefined();
});
test("dev mints postcards only while it is the selected payment site", () => {
    const origin = "https://oncyber-git-dev-oncyber.vercel.app";
    const hosted: NodeJS.ProcessEnv = {
        NODE_ENV: "production",
        VERCEL: "1",
        VERCEL_ENV: "preview",
        VERCEL_GIT_COMMIT_REF: "dev",
        VERCEL_GIT_REPO_OWNER: "oncyberio",
        VERCEL_GIT_REPO_SLUG: "oncyber",
        PRIVY_APP_ID: "mock",
        PRIVY_APP_SECRET: "mock",
        NEXT_PUBLIC_ETH_MAINNET_RPC: "https://rpc.invalid",
        PINATA_JWT_KEY: "mock",
        PRIVY_GAME_SIGNING_ORIGIN: origin,
        PRIVY_TEMPO_APP_ID: "cmxp5lanf003w0hjjo7n5fi7u",
        PRIVY_TEMPO_APP_SECRET: "mock",
        PRIVY_GAME_JWT_PRIVATE_KEY: "mock",
        PRIVY_GAME_SESSION_KEY: "k".repeat(32),
    };
    expect(trialConfig(hosted, origin)?.contract).toBeDefined();
    for (const override of [
        { PRIVY_GAME_SIGNING_ORIGIN: "" },
        { PRIVY_GAME_SESSION_KEY: "" },
        { PRIVY_APP_SECRET: "" },
        { VERCEL_GIT_COMMIT_REF: "dev-commerce" },
    ])
        expect(trialConfig({ ...hosted, ...override }, origin)).toBeUndefined();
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
    };
    return {
        store,
        account,
        contract,
        verify: jest.fn(async () => ({ subject, delivery })),
        publish: jest.fn(async () => ({ uri, photo })),
        quote: jest.fn(async () => ({
            rate: "200000000000",
            priceWei: "1000000000000000",
        })),
        authorize: jest.fn(async () => "signed"),
        estimate: jest.fn(async () => "1000"),
        receipt: jest.fn(async () => "confirmed" as const),
    };
}
test("starter request binds both verified wallets, rejects redirects and needs express consent", async () => {
    const funding = jest.fn(async () => ({
        state: "funded" as const,
        balance: "2000000000000000",
    }));
    const ctx = { ...context(), funding };
    const req = {
        action: "starter" as const,
        wallet,
        recipient: wallet,
        amount: "2000000000000000",
        token,
        consent: true as const,
    };
    expect(requestSchema.safeParse(req).success).toBe(true);
    for (const override of [
        { consent: false },
        { amount: "-1" },
        { to: parent },
        { amount: "1e16" },
    ])
        expect(requestSchema.safeParse({ ...req, ...override }).success).toBe(
            false
        );
    await expect(serve(ctx, { ...req, recipient: parent })).rejects.toThrow();
    expect(funding).not.toHaveBeenCalled();
    await serve(ctx, req);
    expect(funding).toHaveBeenCalledWith(
        expect.objectContaining({
            account,
            subject,
            wallet,
            recipient: wallet,
        }),
        req.amount
    );
    expect(ctx.publish).not.toHaveBeenCalled();
});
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
test("the price and destination come from the verified route, never game input", async () => {
    const ctx = context();
    await expect(serve(ctx, { ...offer, recipient: parent })).rejects.toThrow();
    expect(ctx.store.reserve).not.toHaveBeenCalled();
    const { card } = (await serve(ctx, offer)) as { card: Card };
    expect(ctx.quote).toHaveBeenCalledWith(wallet);
    expect(ctx.authorize).toHaveBeenCalledWith(card);
    expect(card.priceWei).toBe("1000000000000000");
    const review = { action: "review" as const, nonce: card.nonce, token };
    expect(await serve(ctx, review)).toMatchObject({
        gasWei: "1000",
        signature: "signed",
    });
    await expect(
        serve({ ...ctx, account: "different" }, review)
    ).rejects.toThrow();
    await expect(
        serve(ctx, { ...review, nonce: utils.id("other") })
    ).rejects.toThrow();
    expect(requestSchema.safeParse({ ...review, value: 0 }).success).toBe(
        false
    );
    expect(
        requestSchema.safeParse({ ...review, action: "collect" }).success
    ).toBe(false);
    expect(
        await serve(ctx, {
            ...review,
            action: "status",
            hash: utils.id("mock"),
        })
    ).toMatchObject({ state: "confirmed" });
    card.deadline = 1;
    await expect(serve(ctx, review)).rejects.toThrow();
});
test("unfunded wallet or broken price feed cannot pin a public image", async () => {
    const ctx = context();
    ctx.quote.mockRejectedValueOnce(Error("insufficient"));
    await expect(serve(ctx, offer)).rejects.toThrow();
    expect(ctx.publish).not.toHaveBeenCalled();
    expect(ctx.authorize).not.toHaveBeenCalled();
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

test("game wallet identity verifies the account without requesting funding or a mint", async () => {
    const ctx = { ...context(), funding: jest.fn() };
    const input = { action: "game-wallet" as const, token };
    expect(requestSchema.safeParse(input).success).toBe(true);
    expect(requestSchema.safeParse({ ...input, wallet: parent }).success).toBe(
        false
    );
    expect(await serve(ctx, input)).toEqual({
        account,
        needs: "ready",
        wallet,
    });
    expect(ctx.verify).toHaveBeenCalledWith(token);
    for (const callback of [
        ctx.quote,
        ctx.publish,
        ctx.store.reserve,
        ctx.authorize,
        ctx.funding,
    ])
        expect(callback).not.toHaveBeenCalled();
});
