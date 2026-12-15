import { providers, utils } from "ethers";
import { PrivyClient } from "@privy-io/node";
import {
    abi,
    chainId,
    tokenId,
    type Card,
    creator,
    oncyber,
    maxGas,
    maxPrice,
    types as postcardTypes,
    priceFor,
    signedBy,
    typed,
    split,
} from "./postcard";
import { checkTransfers } from "./service";
import type { Config } from "./serverConfig";

// Chainlink ETH/USD on Ethereum. Only public reads are allowed on mainnet.
// The amount denominated in Sepolia test ETH is an illustration, not USD.
const feed = "0x5f4ec3df9cbd43714fe2740f5e3616155c5b8419";
const aggregator = new utils.Interface([
    "function decimals() view returns (uint8)",
    "function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)",
]);
export function rateFromRound(round: readonly any[], now: number) {
    const [id, answer, , stamp, answered] = round;
    const age = now - Number(stamp);
    if (
        !Number.isSafeInteger(age) ||
        age < 0 ||
        age > 3900 ||
        BigInt(id) <= 0n ||
        BigInt(answered) < BigInt(id)
    )
        throw Error("Stale ETH/USD rate");
    const rate = String(answer);
    return { rate, priceWei: priceFor(rate) };
}
export function chain(cfg: Config) {
    const { contract, issuer } = cfg;
    const rpc = new providers.StaticJsonRpcProvider(
        { url: cfg.rpc, timeout: 7500 },
        chainId
    );
    const prices = new providers.StaticJsonRpcProvider(
        { url: cfg.prices, timeout: 7500 },
        1
    );
    const app = new PrivyClient({ appId: cfg.appId, appSecret: cfg.appSecret });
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
            (await read("issuer")) !== issuer ||
            (await read("creator")) !== creator ||
            (await read("oncyber")) !== oncyber
        )
            throw Error("Unverified Sepolia contract");
    }
    async function rate() {
        if (Number(await prices.send("eth_chainId", [])) !== 1)
            throw Error("Wrong price network");
        async function call(name: string) {
            const data = aggregator.encodeFunctionData(name);
            return aggregator.decodeFunctionResult(
                name,
                await prices.call({ to: feed, data })
            );
        }
        if ((await call("decimals"))[0] !== 8)
            throw Error("Bad price precision");
        return rateFromRound(
            await call("latestRoundData"),
            Math.floor(Date.now() / 1000)
        );
    }
    async function verifiedIssuer() {
        const wallet = await app.wallets().get(cfg.issuerId);
        if (
            wallet.id !== cfg.issuerId ||
            wallet.additional_signers?.length ||
            wallet.chain_type !== "ethereum" ||
            utils.getAddress(wallet.address) !== issuer ||
            wallet.policy_ids.length !== 1 ||
            wallet.policy_ids[0] !== cfg.policy ||
            wallet.archived_at ||
            wallet.exported_at
        )
            throw Error("Wrong issuer");
        // A policy can be updated in place. Verify its contents, not just
        // its ID, before offering the action or issuing a signature.
        const policy = await app.policies().get(cfg.policy);
        const rule = policy.rules[0];
        if (
            policy.id !== cfg.policy ||
            policy.chain_type !== "ethereum" ||
            policy.version !== "1.0" ||
            policy.rules.length !== 1 ||
            rule.method !== "eth_signTypedData_v4" ||
            rule.action !== "ALLOW" ||
            rule.conditions.length !== 3
        )
            throw Error("Wrong policy");
        const domainMatches = (field: string, value: string) =>
            rule.conditions.some(
                (c) =>
                    c.field_source === "ethereum_typed_data_domain" &&
                    c.field === field &&
                    c.operator === "eq" &&
                    typeof c.value === "string" &&
                    c.value.toLowerCase() === value
            );
        const price = rule.conditions.find(
            (c) => c.field_source === "ethereum_typed_data_message"
        );
        if (
            !domainMatches("chainId", String(chainId)) ||
            !domainMatches("verifyingContract", contract.toLowerCase()) ||
            price?.field_source !== "ethereum_typed_data_message" ||
            price.field !== "priceWei" ||
            price.operator !== "lte" ||
            price.value !== String(maxPrice) ||
            price.typed_data.primary_type !== "Postcard" ||
            Object.keys(price.typed_data.types).length !== 1 ||
            price.typed_data.types.Postcard?.length !==
                postcardTypes.Postcard.length ||
            !postcardTypes.Postcard.every(
                ({ name, type }, i) =>
                    price.typed_data.types.Postcard[i].name === name &&
                    price.typed_data.types.Postcard[i].type === type
            )
        )
            throw Error("Unsafe issuer policy");
    }
    return {
        async funding(
            reserve: ReturnType<typeof import("./starter").claimStore>,
            person: import("./starter").Player,
            amount?: string
        ) {
            await check();
            const { starterFunds } = await import("./starter");
            const { priceWei } = await rate();
            return starterFunds(rpc, app, reserve, person, amount, priceWei);
        },
        async ready() {
            await check();
            await verifiedIssuer();
            await rate();
        },
        async quote(payer: string) {
            await check();
            const price = await rate();
            if ((await rpc.getBalance(payer)).lte(price.priceWei))
                throw Error("Insufficient Sepolia ETH");
            return price;
        },
        // Authorize a single print with an unfunded signing-only Privy wallet.
        // The player pays and sends using their connected wallet in Oncyber.
        async authorize(card: Card) {
            await verifiedIssuer();
            const { domain, types, message, primaryType } = typed(
                contract,
                card
            );
            const { signature } = await app
                .wallets()
                .ethereum()
                .signTypedData(cfg.issuerId, {
                    caip2: "eip155:11155111",
                    params: {
                        typed_data: {
                            domain,
                            types,
                            message: { ...message },
                            primary_type: primaryType,
                        },
                    },
                });
            if (!signedBy(contract, card, signature, issuer))
                throw Error("Wrong signature");
            return signature;
        },
        async estimate(card: Card, signature: string) {
            await check();
            const estimate = await rpc.estimateGas({
                from: card.recipient,
                to: contract,
                value: card.priceWei,
                data: abi.encodeFunctionData("collect", [card, signature]),
            });
            const fee = await rpc.getGasPrice();
            if (estimate.gt(maxGas) || fee.lte(0))
                throw Error("Unsafe transaction");
            const gasWei = estimate.mul(fee);
            if (
                (await rpc.getBalance(card.recipient)).lt(
                    gasWei.add(card.priceWei)
                )
            )
                throw Error("Insufficient Sepolia ETH");
            return gasWei.toString();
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
                result.from.toLowerCase() !== card.recipient ||
                result.to !== contract ||
                result.transactionHash.toLowerCase() !== hash.toLowerCase() ||
                !checkTransfers(card, contract, result.logs)
            )
                return "failed";
            const id = tokenId(card);
            const events = result.logs.filter(
                (l) =>
                    l.address.toLowerCase() === contract.toLowerCase() &&
                    l.topics[0] === abi.getEventTopic("Payment")
            );
            if (events.length !== 1) return "failed";
            const paid = abi.parseLog(events[0]).args,
                expected = split(card.priceWei);
            if (
                !paid.tokenId.eq(id) ||
                paid.payer.toLowerCase() !== card.recipient ||
                !paid.creatorWei.eq(expected.creatorWei) ||
                !paid.oncyberWei.eq(expected.oncyberWei) ||
                (
                    await read("ownerOf", [id], result.blockNumber)
                ).toLowerCase() !== card.recipient ||
                (await read("tokenURI", [id], result.blockNumber)) !== card.uri
            )
                return "failed";
            return "confirmed";
        },
    };
}
