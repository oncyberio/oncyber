/** @jest-environment node */
import { relaySources, relayUrl } from "./relayFunding";
import { OUSD, RECIPIENT } from "./terms";

const owner = "0xABaBaBaBABabABabAbAbABAbABabababaBaBABaB";
const usdc = [
    [8453, "Base", "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"],
    [1, "Ethereum", "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"],
    [42161, "Arbitrum", "0xaf88d065e77c8cC2239327C5EDb3A432268e5831"],
    [10, "Optimism", "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85"],
    [137, "Polygon", "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359"],
    [43114, "Avalanche", "0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E"],
    [792703809, "Solana", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"],
] as const;
const currency = (token: string) =>
    token.startsWith("0x") ? token.toLowerCase() : token;

test("only the seven native USDC routes are selectable, with Base first", () => {
    expect(relaySources).toHaveLength(usdc.length);
    expect(relaySources[0].name).toBe("Base");
    expect(relaySources).toEqual(
        expect.arrayContaining(
            usdc.map(([id, name, token]) => ({
                id,
                name,
                token: currency(token),
            }))
        )
    );
    expect(Object.isFrozen(relaySources)).toBe(true);
    expect(relaySources.every(Object.isFrozen)).toBe(true);
});

test.each(usdc)(
    "chain %i uses %s USDC and only the six hosted bridge parameters",
    (id, _, token) => {
        expect(relayUrl(owner, id, "14.98")).toBe(
            `https://relay.link/bridge/tempo?fromChainId=${id}` +
                `&fromCurrency=${currency(token)}` +
                `&toCurrency=0x20c0000000000000000000006a37da5c996874be` +
                `&toAddress=${owner}&amount=14.98&tradeType=EXACT_INPUT`
        );
    }
);

test.each(["0.05", "0.1", "0.10", "1", "1.23", "15", "15.0", "15.00"])(
    "keeps %s as the reviewed source amount",
    (amount) => {
        const link = new URL(relayUrl(owner, 8453, amount));
        expect(link.searchParams.get("amount")).toBe(amount);
    }
);

test.each([
    "",
    "0",
    "0.00",
    "0.04",
    "15.01",
    "16",
    "100",
    "00.05",
    "01",
    ".05",
    "1.",
    "1.000",
    "1,50",
    "1e0",
    "0x05",
    "-1",
    "+1",
    " 1",
    "1 ",
    "1\n",
    "1&toAddress=x",
    "1#redirect",
    "1".repeat(1024),
    1,
    null,
    undefined,
])("rejects invalid funding input %p", (amount) => {
    expect(relayUrl(owner, 8453, amount as string)).toBeUndefined();
});

test.each([
    RECIPIENT,
    RECIPIENT.toLowerCase(),
    OUSD,
    OUSD.toLowerCase(),
    "0x" + "0".repeat(40),
    "0x" + "f".repeat(39),
    "0x" + "g".repeat(40),
    owner.toUpperCase(),
    owner + "&amount=1",
    " " + owner,
    "",
    null,
    undefined,
])("refuses an unsafe or malformed destination %p", (destination) => {
    expect(relayUrl(destination, 8453, "1")).toBeUndefined();
});

test.each([0, -1, 4217, 84532, 8453.1, NaN, Infinity, "8453", null, undefined])(
    "refuses unsupported or coerced chain %p",
    (id) => {
        expect(relayUrl(owner, id as number, "1")).toBeUndefined();
    }
);
