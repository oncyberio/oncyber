import { utils } from "ethers";

export const chainId = 11155111;
export { creator, oncyber } from "./payouts.ts";
// Sepolia estimates for a new print with empty proceeds slots are ~960k.
// This is a rejection threshold. The wallet still estimates its own gas.
export const maxGas = 1500000;
export const maxPrice = 20000000000000000n;
// ETH/USD with eight decimal places. Round up to 50 wei so exactly 2% is
// transferable. Integer arithmetic keeps the maximum rounding error below 50 wei.
export function priceFor(rate: string): string {
    if (!/^[1-9][0-9]{0,16}$/.test(rate)) throw Error("Bad price feed");
    const units = BigInt(rate) * 50n;
    const wei = ((2n * 10n ** 26n + units - 1n) / units) * 50n;
    if (wei > maxPrice) throw Error("Excessive quote");
    return wei.toString();
}
export function split(price: string) {
    const wei = BigInt(price);
    if (wei <= 0n || wei > maxPrice || wei % 50n) throw Error("Invalid price");
    const fee = wei / 50n;
    return { creatorWei: (wei - fee).toString(), oncyberWei: fee.toString() };
}
export type Offer = { score: number; cans: number };
export type Delivery = { wallet: string; recipient: string };
export type Card = Offer &
    Delivery & {
        photo: string;
        uri: string;
        nonce: string;
        deadline: number;
        priceWei: string;
    };
export type Capability = {
    appId: string;
    issuer: string;
    contract: string;
    method: "google" | "wallet";
    account: string;
};
export const types = {
    Postcard: [
        { name: "wallet", type: "address" },
        { name: "recipient", type: "address" },
        { name: "photo", type: "bytes32" },
        { name: "uri", type: "string" },
        { name: "score", type: "uint32" },
        { name: "cans", type: "uint16" },
        { name: "nonce", type: "bytes32" },
        { name: "deadline", type: "uint64" },
        { name: "priceWei", type: "uint256" },
    ],
};
export function typed(contract: string, card: Card) {
    return {
        domain: {
            name: "Luna Luna Moments",
            version: "1",
            chainId,
            verifyingContract: contract,
        },
        types,
        primaryType: "Postcard" as const,
        message: card,
    };
}
export function signedBy(
    contract: string,
    card: Card,
    signature: string,
    issuer: string
) {
    const { domain } = typed(contract, card);
    return (
        utils.verifyTypedData(domain, types, card, signature).toLowerCase() ===
        issuer.toLowerCase()
    );
}
export function tokenId(card: Card) {
    return utils.keccak256(
        utils.defaultAbiCoder.encode(
            ["address", "bytes32"],
            [card.wallet, card.photo]
        )
    );
}
export const abi = new utils.Interface([
    "function collect((address wallet,address recipient,bytes32 photo,string uri,uint32 score,uint16 cans,bytes32 nonce,uint64 deadline,uint256 priceWei) card,bytes signature) payable returns(uint256)",
    "function issuer() view returns(address)",
    "function creator() view returns(address)",
    "function oncyber() view returns(address)",
    "function proceeds(address) view returns(uint256)",
    "function withdraw(address)",
    "event Payment(uint256 indexed tokenId,address indexed payer,uint256 creatorWei,uint256 oncyberWei)",
    "function ownerOf(uint256) view returns(address)",
    "function tokenURI(uint256) view returns(string)",
    "event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)",
]);
export const validCid = (s: unknown): s is string =>
    typeof s === "string" &&
    /^(?:Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{58})$/.test(s);
