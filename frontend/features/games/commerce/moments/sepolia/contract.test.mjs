// Offline QA only. Execute compiled runtime with fixed constructor constants,
// in memory, without deploying a contract, constructing a wallet or sending a tx.
import { test } from "node:test";
import assert from "node:assert/strict";
import { compile } from "./compile.mjs";
import solc from "solc";
import { Common, Sepolia, Mainnet, Hardfork } from "@ethereumjs/common";
import { createEVM } from "@ethereumjs/evm";
import {
    createAddressFromString,
    hexToBytes,
    bytesToHex,
    Account,
} from "@ethereumjs/util";
import { utils } from "ethers";
import {
    abi,
    typed,
    tokenId,
    signedBy,
    priceFor,
    split,
    creator,
    oncyber,
} from "./postcard.ts";

const { compiled, output, input } = compile();
test("the portable compiler input reproduces the deployment bytecode offline", () => {
    const rebuilt = JSON.parse(solc.compile(JSON.stringify(input)));
    assert.equal(
        rebuilt.contracts["LunaMoments.sol"].LunaMoments.evm.bytecode.object,
        compiled.evm.bytecode.object
    );
    assert.ok(compiled.evm.bytecode.object.length > 0);
    const ctor = compiled.abi.find((e) => e.type === "constructor");
    assert.deepEqual(
        ctor.inputs.map((p) => p.type),
        ["address"]
    );
});
const actual = new utils.Interface(compiled.abi);
assert.equal(actual.getSighash("collect"), abi.getSighash("collect"));
const fixture = new utils.SigningKey(utils.hexZeroPad("0x01", 32));
const issuer = utils.computeAddress(fixture.publicKey),
    contract = "0x" + "77".repeat(20);
const receiver = "0x" + "22".repeat(20);
const runtime = hexToBytes("0x" + compiled.evm.deployedBytecode.object);
const vars = Object.values(output.sources).flatMap((s) =>
    s.ast.nodes.flatMap((n) => n.nodes ?? [])
);
const constants = {
    issuer,
    _hashedName: utils.id("Luna Luna Moments"),
    _hashedVersion: utils.id("1"),
};
for (const [id, offsets] of Object.entries(
    compiled.evm.deployedBytecode.immutableReferences
)) {
    const key = vars.find((n) => n.id === Number(id)).name;
    if (!(key in constants)) continue; // force OZ to rebuild the typed domain
    for (const { start } of offsets)
        runtime.set(hexToBytes(utils.hexZeroPad(constants[key], 32)), start);
}
// Public scalar-one dummy signature vector, no provider or wallet.
const wallet = "0x" + "31".repeat(20);
const card = {
    wallet,
    recipient: receiver,
    photo: utils.id("fixture"),
    nonce: utils.id("intent"),
    deadline: 240,
    priceWei: priceFor("200000000000"),
    score: 410,
    cans: 14,
    uri: "ipfs://b" + "a".repeat(58),
};
function sign(data) {
    const { domain, types } = typed(contract, data);
    return utils.joinSignature(
        fixture.signDigest(utils._TypedDataEncoder.hash(domain, types, data))
    );
}
async function machine(chain = Sepolia) {
    const evm = await createEVM({
        common: new Common({ chain, hardfork: Hardfork.Cancun }),
    });
    const to = createAddressFromString(contract);
    await evm.stateManager.putAccount(to, new Account());
    async function call(
        name,
        args = [],
        from = name === "collect" ? args[0].recipient : receiver,
        value = name === "collect" ? BigInt(args[0].priceWei) : 0n
    ) {
        const res = await evm.runCall({
            code: runtime,
            value,
            to,
            caller: createAddressFromString(from),
            data: hexToBytes(abi.encodeFunctionData(name, args)),
            gasLimit: 450000n,
            skipBalance: true,
        });
        const { returnValue, exceptionError, logs, executionGasUsed } =
            res.execResult;
        return {
            success: !exceptionError,
            gas: executionGasUsed,
            logs,
            value: exceptionError
                ? null
                : abi.decodeFunctionResult(name, bytesToHex(returnValue))[0],
        };
    }
    return { evm, call };
}
for (const recipient of [wallet, receiver])
    test(
        "atomic delivery " + (recipient === wallet ? "embedded" : "parent"),
        async () => {
            const { call } = await machine();
            const c = { ...card, recipient };
            const signature = sign(c);
            assert(signedBy(contract, c, signature, issuer));
            const out = await call("collect", [c, signature]);
            assert(out.success);
            const id = tokenId(c);
            assert(out.value.eq(id));
            console.log(
                "runtime gas excluding transaction overhead",
                String(out.gas)
            );
            const transfers = out.logs.filter(
                (l) => bytesToHex(l[1][0]) === abi.getEventTopic("Transfer")
            );
            assert.equal(transfers.length, recipient === wallet ? 1 : 2);
            assert.equal(
                bytesToHex(transfers[0][1][2]).slice(-40),
                wallet.slice(2)
            );
            assert.equal(
                (await call("ownerOf", [id])).value.toLowerCase(),
                recipient
            );
            assert.equal((await call("tokenURI", [id])).value, c.uri);
            assert(!(await call("collect", [c, signature])).success);
            const duplicate = { ...c, nonce: utils.id("second") };
            assert(
                !(await call("collect", [duplicate, sign(duplicate)])).success
            );
        }
    );
test("wrong chain, sender, changed consent, expiry and bad media fail", async () => {
    const { call } = await machine();
    const signature = sign(card);
    assert(
        !(await (await machine(Mainnet)).call("collect", [card, signature]))
            .success
    );
    assert(!(await call("collect", [card, signature], wallet)).success);
    for (const amount of [
        0n,
        BigInt(card.priceWei) - 1n,
        BigInt(card.priceWei) + 1n,
    ]) {
        assert(
            !(await call("collect", [card, signature], receiver, amount))
                .success
        );
    }
    for (const change of [
        { recipient: wallet },
        { wallet: receiver },
        { cans: 15 },
        { score: 0 },
        { uri: card.uri + "b" },
        { photo: utils.id("fake") },
        { deadline: 200 },
        { priceWei: "1200000000000000" },
        { nonce: utils.id("fake") },
    ]) {
        assert(
            !(await call("collect", [{ ...card, ...change }, signature]))
                .success
        );
    }
    for (const change of [
        { uri: "https://invalid" },
        { deadline: 900 },
        { priceWei: "1" },
        { priceWei: "30000000000000000" },
        { recipient: "0x" + "00".repeat(20) },
    ]) {
        const c = { ...card, ...change };
        assert(!(await call("collect", [c, sign(c)])).success);
    }
});
test("rejecting recipient reverts the original mint too", async () => {
    const { call, evm } = await machine();
    const address = createAddressFromString(receiver);
    await evm.stateManager.putAccount(address, new Account());
    await evm.stateManager.putCode(address, hexToBytes("0x60006000fd"));
    assert(!(await call("collect", [card, sign(card)])).success);
    assert(!(await call("ownerOf", [tokenId(card)])).success);
});

test("exact fee split and withdrawals can never redirect proceeds", async () => {
    const { evm, call } = await machine();
    assert.equal((await call("creator")).value, creator);
    assert.equal((await call("oncyber")).value, oncyber);
    assert((await call("collect", [card, sign(card)])).success);
    const parts = split(card.priceWei);
    assert.equal(parts.creatorWei, "980000000000000");
    assert.equal(parts.oncyberWei, "20000000000000");
    assert(!(await call("withdraw", [receiver])).success);
    for (const [payee, amount] of [
        [creator, parts.creatorWei],
        [oncyber, parts.oncyberWei],
    ]) {
        assert.equal(
            (await call("proceeds", [payee])).value.toString(),
            amount
        );
        assert((await call("withdraw", [payee])).success);
        const paid = await evm.stateManager.getAccount(
            createAddressFromString(payee)
        );
        assert.equal(paid.balance, BigInt(amount));
        assert(!(await call("withdraw", [payee])).success);
    }
});
