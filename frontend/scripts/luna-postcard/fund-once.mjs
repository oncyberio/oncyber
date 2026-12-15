// Single testnet-only setup in the approved Preview build. The server
// route never handles the manager key, nor can it request a refill.
import { utils } from "ethers";
const env = process.env;
const sender = "0x422226357641B8Daf8FC23E2cc306c282e87817C",
    chainId = 11155111,
    nonce = 50;
const value = 10200000000000000n,
    gasLimit = 900000,
    maxFeePerGas = 10000000,
    maxPriorityFeePerGas = 1250000;
const target = "0x376e66fBFcA22A6276240d26310d9aF8efb10bf0";
const label = "luna87-fund-" + target.toLowerCase();
const rule = {
    name: "Only Sepolia test ETH without calldata",
    action: "ALLOW",
    method: "eth_sendTransaction",
    conditions: [
        ["chain_id", "eq", "11155111"],
        ["value", "lte", "0x71afd498d0000"],
        ["data_byte_length", "eq", "0"],
    ].map(([field, operator, value]) => ({
        field_source: "ethereum_transaction",
        field,
        operator,
        value,
    })),
};
const policy = {
    name: "Luna 1987 Sepolia starter funds",
    version: "1.0",
    chain_type: "ethereum",
    rules: [rule],
};
function check(ok) {
    if (!ok) throw Error();
}
const id = (s) => typeof s === "string" && /^[A-Za-z0-9_-]{12,48}$/.test(s);
let step = "configuration",
    status = 0;
function verify(p) {
    check(
        p.version === "1.0" &&
            p.chain_type === "ethereum" &&
            p.rules.length === 1
    );
    const r = p.rules[0];
    check(
        r.method === rule.method &&
            r.action === "ALLOW" &&
            r.conditions.length === 3
    );
    for (const c of rule.conditions) {
        const v = r.conditions.find(
            (v) => v.field_source === c.field_source && v.field === c.field
        );
        check(
            v?.operator === c.operator &&
                typeof v.value === "string" &&
                BigInt(v.value) === BigInt(c.value)
        );
    }
}
async function run() {
    check(
        env.VERCEL_ENV === "preview" &&
            env.VERCEL_GIT_COMMIT_REF === "dev-commerce" &&
            env.VERCEL === "1" &&
            env.VERCEL_GIT_REPO_OWNER === "oncyberio" &&
            env.VERCEL_GIT_REPO_SLUG === "oncyber" &&
            env.VERCEL_GIT_COMMIT_MESSAGE?.trim() ===
                "Seed the five-claim Sepolia postcard pilot once from nonce 50" &&
            Date.now() < Date.parse("2026-12-15T21:42:00Z")
    );
    check(
        BigInt(gasLimit) * BigInt(maxFeePerGas) <= 10000000000000n &&
            BigInt(rule.conditions[1].value) === 2000000000000000n
    );
    async function rpc(method, params = []) {
        status = 0;
        const res = await fetch("https://ethereum-sepolia-rpc.publicnode.com", {
            headers: { "content-type": "application/json" },
            method: "POST",
            body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
            redirect: "error",
            signal: AbortSignal.timeout(12000),
        });
        status = res.status;
        check(res.ok);
        const response = await res.json();
        if (Number.isInteger(response.error?.code))
            console.log("Luna Sepolia error", response.error.code);
        check(response.id === 1 && !response.error && response.result != null);
        return response.result;
    }
    step = "network";
    check(Number(await rpc("eth_chainId")) === chainId);
    check(
        (await rpc("eth_getBlockByNumber", ["0x0", false])).hash ===
            "0x25a5cc106eea7138acab33231d7160d69cb777ee0c2c553fcddf5138993e6dd9"
    );

    step = "source";
    check(
        utils.keccak256(await rpc("eth_getCode", [target, "latest"])) ===
            "0x87347af65db6efedac6b79ca64b9c3338bd2d29a33ae5bcab33d4bd2aecbef63"
    );
    check((await rpc("eth_getCode", [sender, "latest"])) === "0x");
    check(
        BigInt(await rpc("eth_getBalance", [sender, "latest"])) >=
            value + BigInt(gasLimit) * BigInt(maxFeePerGas)
    );
    check(
        Number(await rpc("eth_getTransactionCount", [sender, "pending"])) ===
            nonce
    );

    const { PRIVY_APP_ID: app, PRIVY_APP_SECRET: secret } = process.env;
    check(
        app &&
            secret &&
            process.env.VERCEL_ENV === "preview" &&
            process.env.VERCEL_GIT_COMMIT_REF === "dev-commerce"
    );
    async function request(path, body) {
        status = 0;
        const headers = {
            "privy-app-id": app,
            Authorization:
                "Basic " + Buffer.from(app + ":" + secret).toString("base64"),
        };
        if (body) {
            headers["content-type"] = "application/json";
            headers["privy-idempotency-key"] = label + "-" + path;
        }
        const res = await fetch("https://api.privy.io/v1/" + path, {
            method: body ? "POST" : "GET",
            headers,
            body: body && JSON.stringify(body),
            redirect: "error",
            signal: AbortSignal.timeout(12000),
        });
        status = res.status;
        check(res.ok);
        return res.json();
    }
    step = "policy";
    const p = await request("policies", policy);
    check(id(p.id));
    console.log("Luna faucet policy", p.id);
    step = "readback";
    const stored = await request("policies/" + p.id);
    check(stored.id === p.id);
    verify(stored);
    step = "wallet";
    const w = await request("wallets", {
        chain_type: "ethereum",
        policy_ids: [p.id],
        external_id: label,
        display_name: "Luna 1987 Sepolia starter funds",
    });
    check(id(w.id) && utils.isAddress(w.address));
    step = "verify";
    const v = await request("wallets/" + w.id);
    check(
        v.id === w.id &&
            v.address === w.address &&
            v.chain_type === "ethereum" &&
            !v.archived_at &&
            !v.exported_at &&
            v.policy_ids.length === 1 &&
            v.policy_ids[0] === p.id &&
            !v.additional_signers?.length
    );

    check(v.external_id === label);
    const to = utils.getAddress(v.address);
    check(
        ![
            target,
            sender,
            "0xf817DB052cAfFD5a9C2D5Df6ea8B88e34aC183f4",
            "0x0000000000000000000000000000000000000000",
        ].includes(to)
    );
    console.log("Luna verified faucet", v.id, to);
    step = "empty";
    check(
        (await rpc("eth_getCode", [to, "latest"])) === "0x" &&
            BigInt(await rpc("eth_getBalance", [to, "latest"])) === 0n &&
            Number(await rpc("eth_getTransactionCount", [to, "latest"])) === 0
    );
    step = "estimate";
    const hex = utils.hexValue;
    const init = {
        to,
        from: sender,
        value: hex(value),
        nonce: hex(nonce),
        gas: hex(gasLimit),
        maxFeePerGas: hex(maxFeePerGas),
        maxPriorityFeePerGas: hex(maxPriorityFeePerGas),
    };
    const estimated = Number(await rpc("eth_estimateGas", [init]));
    check(
        estimated > 0 &&
            estimated <= gasLimit &&
            Number(await rpc("eth_gasPrice")) < maxFeePerGas
    );
    step = "simulate";
    check((await rpc("eth_call", [init, "pending"])) === "0x");
    step = "nonce";
    for (const block of ["latest", "pending"])
        check(
            Number(await rpc("eth_getTransactionCount", [sender, block])) ===
                nonce
        );
    step = "sender";
    const tx = {
        type: 2,
        chainId,
        nonce,
        value,
        to,
        gasLimit,
        maxFeePerGas,
        maxPriorityFeePerGas,
    };
    const key = env.GOERLI_MANAGER_PRIVATE_KEY?.trim();
    check(key && /^(0x)?[a-fA-F0-9]{64}$/.test(key));
    const signer = new utils.SigningKey("0x" + key.replace(/^0x/i, ""));
    check(utils.computeAddress(signer.publicKey) === sender);
    step = "sign";
    const raw = utils.serializeTransaction(
        tx,
        signer.signDigest(utils.keccak256(utils.serializeTransaction(tx)))
    );
    const signed = utils.parseTransaction(raw);
    check(
        signed.from === sender &&
            signed.to === to &&
            signed.chainId === 11155111 &&
            signed.value.eq("10200000000000000") &&
            signed.nonce === 50 &&
            signed.data === "0x" &&
            signed.maxFeePerGas.mul(signed.gasLimit).lte("10000000000000")
    );
    step = "send";
    const hash = utils.keccak256(raw);
    check((await rpc("eth_sendRawTransaction", [raw])) === hash);
    console.log("Luna funding tx", hash);
}
try {
    await run();
} catch {
    console.log("Luna funding stopped", step, status);
}
