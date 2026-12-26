// Runs the compiled collection in an in-memory Ethereum. No network, wallet
// or real transaction.
//
//   node --test frontend/features/games/commerce/photos/contract.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { utils } from "ethers";
import { artifact, compile } from "./compile.mjs";

const require = createRequire(
    new URL("../moments/sepolia/package.json", import.meta.url)
);
const { Common, Hardfork, Mainnet } = require("@ethereumjs/common");
const { createEVM } = require("@ethereumjs/evm");
const {
    Account,
    bytesToHex,
    createAddressFromString,
    hexToBytes,
} = require("@ethereumjs/util");

const compiled = compile();
const abi = new utils.Interface(compiled.abi);
const hex = (byte) => "0x" + byte.repeat(20);
const owner = hex("76"),
    minter = hex("31"),
    visitor = hex("22"),
    stranger = hex("99");
const about = "ipfs://bafkrei" + "a".repeat(52);
const file = "bafkrei" + "b".repeat(52);
const order = utils.id("an order");

async function collection() {
    const evm = await createEVM({
        common: new Common({ chain: Mainnet, hardfork: Hardfork.Cancun }),
    });
    const run = async (call) => {
        const { execResult, createdAddress } = await evm.runCall({
            gasLimit: 5_000_000n,
            ...call,
        });
        return { ...execResult, createdAddress };
    };
    const created = await run({
        caller: createAddressFromString(minter),
        data: hexToBytes(
            compiled.bytecode + abi.encodeDeploy([owner, about]).slice(2)
        ),
    });
    assert.equal(created.exceptionError, undefined);
    const to = created.createdAddress;
    async function call(name, args = [], from = stranger) {
        const { exceptionError, returnValue, logs, executionGasUsed } =
            await run({
                to,
                caller: createAddressFromString(from),
                data: hexToBytes(abi.encodeFunctionData(name, args)),
            });
        const raw = bytesToHex(returnValue);
        return exceptionError
            ? { error: abi.parseError(raw).name }
            : {
                  value: abi.decodeFunctionResult(name, raw)[0],
                  gas: executionGasUsed,
                  events: logs.map(([, topics, data]) =>
                      abi.parseLog({
                          topics: topics.map((t) => bytesToHex(t)),
                          data: bytesToHex(data),
                      })
                  ),
              };
    }
    return { call, evm, gas: created.executionGasUsed };
}

test("collection.json is this source, compiled", () => {
    assert.deepEqual(
        JSON.parse(
            readFileSync(new URL("collection.json", import.meta.url), "utf8")
        ),
        artifact(compiled)
    );
});

test("a new collection is the owner's, and Oncyber may add photos", async () => {
    const { call, gas } = await collection();
    assert.equal((await call("name")).value, "Luna Luna Photos");
    assert.equal((await call("symbol")).value, "LUNA87");
    assert.equal((await call("owner")).value.toLowerCase(), owner);
    assert.equal((await call("minters", [minter])).value, true);
    assert.equal((await call("minters", [owner])).value, false);
    assert.equal((await call("contractURI")).value, about);
    assert.equal(Number((await call("totalSupply")).value), 0);
    // ERC-165, ERC-721 and its metadata: what wallets look for.
    for (const id of ["0x01ffc9a7", "0x80ac58cd", "0x5b5e139f"])
        assert.equal((await call("supportsInterface", [id])).value, true);
    // Calldata and the transaction itself come on top (photo.ts).
    assert(gas < 1_700_000n, String(gas));
});

test("a photo goes straight to its visitor, numbered in order", async () => {
    const { call } = await collection();
    const first = await call("mint", [visitor, order, file], minter);
    assert.equal(first.value.toString(), "1");
    assert(first.gas < 170_000n, String(first.gas));
    assert.equal(first.events.length, 1);
    const [event] = first.events;
    assert.equal(event.name, "Transfer");
    assert.equal(event.args.from, utils.getAddress(hex("00")));
    assert.equal(event.args.to.toLowerCase(), visitor);
    assert.equal((await call("ownerOf", [1])).value.toLowerCase(), visitor);
    assert.equal((await call("tokenURI", [1])).value, "ipfs://" + file);
    assert.equal((await call("photoOf", [order])).value.toString(), "1");
    const second = await call(
        "mint",
        [visitor, utils.id("another"), file],
        minter
    );
    assert.equal(second.value.toString(), "2");
    assert.equal((await call("totalSupply")).value.toString(), "2");
    assert.equal((await call("balanceOf", [visitor])).value.toString(), "2");
    // It is theirs to give away.
    await call("transferFrom", [visitor, stranger, 1], visitor);
    assert.equal((await call("ownerOf", [1])).value.toLowerCase(), stranger);
});

test("one order can only ever become one photo", async () => {
    const { call } = await collection();
    await call("mint", [visitor, order, file], minter);
    for (const args of [
        [visitor, order, file],
        [stranger, order, "another file"],
    ])
        assert.equal((await call("mint", args, minter)).error, "AlreadyMinted");
    assert.equal((await call("totalSupply")).value.toString(), "1");
    assert.equal(
        (await call("photoOf", [utils.id("no")])).value.toString(),
        "0"
    );
});

test("nobody else adds photos, and an unfinished order adds none", async () => {
    const { call } = await collection();
    for (const from of [visitor, stranger, owner])
        assert.equal(
            (await call("mint", [visitor, order, file], from)).error,
            "NotAMinter"
        );
    for (const args of [
        [visitor, "0x" + "00".repeat(32), file],
        [visitor, order, ""],
    ])
        assert.equal((await call("mint", args, minter)).error, "Incomplete");
    assert.equal(
        (await call("mint", [hex("00"), order, file], minter)).error,
        "ERC721InvalidReceiver"
    );
    assert.equal((await call("totalSupply")).value.toString(), "0");
    assert.equal((await call("tokenURI", [1])).error, "ERC721NonexistentToken");
});

test("a wallet that is a contract gets its photo too", async () => {
    const { call, evm } = await collection();
    const address = createAddressFromString(visitor);
    await evm.stateManager.putAccount(address, new Account());
    // Turns down everything it is asked.
    await evm.stateManager.putCode(address, hexToBytes("0x60006000fd"));
    assert.equal(
        (await call("mint", [visitor, order, file], minter)).value.toString(),
        "1"
    );
});

test("only the owner decides who adds photos, and hands over in two steps", async () => {
    const { call } = await collection();
    for (const [name, args] of [
        ["setMinter", [stranger, true]],
        ["setContractURI", ["ipfs://else"]],
        ["transferOwnership", [stranger]],
    ])
        for (const from of [stranger, minter])
            assert.equal(
                (await call(name, args, from)).error,
                "OwnableUnauthorizedAccount"
            );
    const off = await call("setMinter", [minter, false], owner);
    assert.equal(off.events[0].name, "MinterChanged");
    assert.equal(
        (await call("mint", [visitor, order, file], minter)).error,
        "NotAMinter"
    );
    await call("setMinter", [stranger, true], owner);
    assert.equal(
        (await call("mint", [visitor, order, file], stranger)).value.toString(),
        "1"
    );
    const changed = await call("setContractURI", ["ipfs://else"], owner);
    assert.equal(changed.events[0].name, "ContractURIUpdated");
    assert.equal((await call("contractURI")).value, "ipfs://else");
    await call("transferOwnership", [visitor], owner);
    assert.equal((await call("owner")).value.toLowerCase(), owner);
    assert.equal(
        (await call("acceptOwnership", [], stranger)).error,
        "OwnableUnauthorizedAccount"
    );
    await call("acceptOwnership", [], visitor);
    assert.equal((await call("owner")).value.toLowerCase(), visitor);
});
