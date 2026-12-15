/** @jest-environment node */
import { BigNumber, utils } from "ethers";
import { starterFunds, claimStore } from "./starter";
import pilot from "./pilot.json";
const pool = pilot.starter;
const who = (i: number) => ({
    account: "account-" + i,
    subject: "did:privy:" + i,
    wallet: "0x" + (10 + i).toString(16).padStart(2, "0").repeat(20),
    recipient: "0x" + (30 + i).toString(16).padStart(2, "0").repeat(20),
});
const fixture = () => {
    let rows: { ids: string[] }[] | undefined;
    let queue = Promise.resolve();
    const db = {
        collection: () => ({ doc: () => ({}) }),
        runTransaction: (f) => {
            const result = queue.then(() =>
                f({
                    get: async () => ({ exists: !!rows, get: () => rows }),
                    set: (_, data) => (rows = data.claims),
                })
            );
            queue = result.then(
                () => {},
                () => {}
            );
            return result;
        },
    };
    const send = jest.fn(async () => ({
        caip2: "eip155:11155111",
        hash: utils.id("fake"),
    }));
    const wallet = {
        id: pool.wallet,
        address: pool.address,
        policy_ids: [pool.policy],
        chain_type: "ethereum",
    };
    const conditions = [
        ["chain_id", "eq", "11155111"],
        ["value", "lte", "0x71afd498d0000"],
        ["data_byte_length", "eq", "0"],
    ].map(([field, operator, value]) => ({
        field_source: "ethereum_transaction",
        field,
        operator,
        value,
    }));
    const policy = {
        id: pool.policy,
        chain_type: "ethereum",
        version: "1.0",
        rules: [{ action: "ALLOW", method: "eth_sendTransaction", conditions }],
    };
    const app = {
        wallets: () => ({
            get: async () => wallet,
            ethereum: () => ({ sendTransaction: send }),
        }),
        policies: () => ({ get: async () => policy }),
    };
    const rpc = {
        send: jest.fn(async () => "0xaa36a7"),
        getTransactionCount: jest.fn(async () => rows?.length || 0),
        getGasPrice: jest.fn(async () => BigNumber.from(1000000)),
        getCode: jest.fn(async () => "0x"),
        estimateGas: jest.fn(async () => BigNumber.from(220000)),
        getBalance: jest.fn(async (to) =>
            utils.parseEther(to === pool.address ? "0.0102" : "0.0005")
        ),
    };
    const reserve = claimStore(db as any);
    const claim = (
        person = who(0),
        consent: string | undefined = "1500000000000000"
    ) =>
        starterFunds(
            rpc as any,
            app as any,
            reserve,
            person,
            consent,
            "1400000000000000"
        );
    return {
        send,
        rpc,
        claim,
        policy,
        wallet,
        read: () => claim(who(0), ""),
        rows: () => rows,
    };
};
test("verification is read only, top up only the shortfall for the parent, never refill", async () => {
    const { claim, read, send } = fixture();
    expect(await read()).toEqual({
        state: "eligible",
        amount: "1500000000000000",
        balance: "500000000000000",
    });
    expect(send).not.toHaveBeenCalled();
    expect((await claim()).state).toBe("pending");
    expect(send).toHaveBeenCalledWith(
        pool.wallet,
        expect.objectContaining({
            caip2: "eip155:11155111",
            sponsor: false,
            params: {
                transaction: expect.objectContaining({
                    to: utils.getAddress(who(0).recipient),
                    chain_id: 11155111,
                    value: utils.hexValue(1500000000000000n),
                    nonce: 0,
                    data: "0x",
                }),
            },
        })
    );
    for (const field of ["account", "subject", "recipient", "wallet"]) {
        expect((await claim({ ...who(1), [field]: who(0)[field] })).state).toBe(
            "unavailable"
        );
    }
    expect(send).toHaveBeenCalledTimes(1);
});
test("racing tabs and five unique grants cap the whole pilot", async () => {
    const { claim, send, rows } = fixture();
    const results = await Promise.all([claim(), claim()]);
    expect(results.filter((x) => x.state === "pending")).toHaveLength(1);
    for (let i = 1; i <= 4; i++)
        expect((await claim(who(i))).state).toBe("pending");
    expect((await claim(who(5))).state).toBe("unavailable");
    expect(send).toHaveBeenCalledTimes(5);
    expect(JSON.stringify(rows())).not.toContain("account-");
    expect(rows()?.every((r) => r.ids.length === 4)).toBe(true);
});
test("a lost provider response consumes the reservation and never retries", async () => {
    const { claim, send, rpc } = fixture();
    send.mockRejectedValueOnce(Error("timeout"));
    rpc.getTransactionCount.mockResolvedValue(0);
    await expect(claim()).rejects.toThrow();
    expect((await claim()).state).toBe("unavailable");
    expect(send).toHaveBeenCalledTimes(1);
});
test("no sends on a changed quote, network, issuer policy, unsafe code, gas or sufficient balance", async () => {
    const { claim, send, rpc, policy } = fixture();
    await expect(claim(who(0), "2000000000000000")).rejects.toThrow();
    rpc.send.mockResolvedValueOnce("0x1");
    await expect(claim()).rejects.toThrow();
    rpc.getGasPrice.mockResolvedValueOnce(BigNumber.from(11000000));
    expect((await claim()).state).toBe("unavailable");
    rpc.getCode.mockResolvedValueOnce("0xac");
    expect((await claim()).state).toBe("unavailable");
    rpc.getBalance.mockResolvedValueOnce(utils.parseEther("0.002"));
    expect((await claim()).state).toBe("funded");
    policy.rules[0].conditions[0].value = "1";
    await expect(claim()).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
});
