import { providers, utils } from "ethers";
import { PrivyClient } from "@privy-io/node";
import { abi, chainId, tokenId, type Card } from "./postcard";
import { checkTransfers } from "./service";
import type { Config } from "./serverConfig";

const gas = 450000,
    feeCap = 15000000000;
export function relayRequest(contract: string, card: Card, signature: string) {
    // Never accept a provider, target, value, approval or calldata from a game.
    return {
        caip2: "eip155:11155111" as const,
        idempotency_key: card.nonce.slice(2),
        params: {
            transaction: {
                chain_id: chainId,
                type: 2 as const,
                to: contract,
                value: 0,
                gas_limit: gas,
                max_fee_per_gas: feeCap,
                max_priority_fee_per_gas: 1_000_000_000,
                data: abi.encodeFunctionData("collect", [
                    card,
                    signature,
                ]) as `0x${string}`,
            },
        },
    };
}
export function chain(cfg: Config) {
    const { contract, sponsor } = cfg;
    const rpc = new providers.StaticJsonRpcProvider(
        { url: cfg.rpc, timeout: 7500 },
        chainId
    );
    async function read(name: string, args: unknown[] = [], block?: number) {
        const data = abi.encodeFunctionData(name, args);
        return abi.decodeFunctionResult(
            name,
            await rpc.call({ to: contract, data }, block)
        )[0];
    }
    async function check() {
        if (
            Number(await rpc.send("eth_chainId", [])) !== chainId ||
            utils.keccak256(await rpc.getCode(contract)) !== cfg.codeHash ||
            (await read("sponsor")) !== sponsor
        )
            throw Error("Bad deployment");
    }
    return {
        async funded() {
            await check();
            await checkedRelay();
            if ((await rpc.getBalance(sponsor)).lt(gas * feeCap))
                throw Error("Relay unavailable");
        },
        async submit(card: Card, signature: string) {
            await check();
            const request = relayRequest(contract, card, signature);
            const { data } = request.params.transaction;
            const estimated = await rpc.estimateGas({
                from: sponsor,
                to: contract,
                data,
            });
            if (
                estimated.gt(gas) ||
                card.deadline <= Date.now() / 1000 + 15 ||
                (await rpc.getBalance(sponsor)).lt(gas * feeCap)
            )
                throw Error("Unsafe quote");
            const relay = await checkedRelay();
            const sent = await relay
                .wallets()
                .ethereum()
                .sendTransaction(cfg.relayId, request);
            if (sent.caip2 !== request.caip2) throw Error("Wrong chain");
            return sent.hash;
        },
        async receipt(
            card: Card,
            hash: string
        ): Promise<"pending" | "confirmed" | "failed"> {
            await check();
            const result = await rpc.getTransactionReceipt(hash);
            if (!result || result.confirmations < 2) return "pending";
            if (
                result.status !== 1 ||
                result.from !== sponsor ||
                result.to !== contract ||
                result.transactionHash !== hash ||
                !checkTransfers(card, contract, result.logs)
            )
                return "failed";
            const id = tokenId(card);
            if (
                (
                    await read("ownerOf", [id], result.blockNumber)
                ).toLowerCase() !== card.recipient ||
                (await read("tokenURI", [id], result.blockNumber)) !== card.uri
            )
                return "failed";
            return "confirmed";
        },
    };
    async function checkedRelay() {
        const relay = new PrivyClient({
            appId: cfg.relayAppId,
            appSecret: cfg.relaySecret,
        });
        const wallet = await relay.wallets().get(cfg.relayId);
        if (
            wallet.chain_type !== "ethereum" ||
            utils.getAddress(wallet.address) !== sponsor ||
            wallet.policy_ids.length !== 1 ||
            wallet.policy_ids[0] !== cfg.policy ||
            wallet.archived_at ||
            wallet.exported_at
        )
            throw Error("Wrong relay");
        return relay;
    }
}
