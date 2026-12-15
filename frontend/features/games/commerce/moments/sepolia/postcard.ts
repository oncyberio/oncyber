import { utils } from "ethers";

export const chainId = 11155111;
export type Offer = { score: number; cans: number };
export type Delivery = { wallet: string; recipient: string };
export type Card = Offer &
    Delivery & {
        photo: string;
        uri: string;
        nonce: string;
        deadline: number;
    };
export type Capability = {
    appId: string;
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
export function signedBy(contract: string, card: Card, signature: string) {
    const { domain } = typed(contract, card);
    return (
        utils.verifyTypedData(domain, types, card, signature).toLowerCase() ===
        card.wallet.toLowerCase()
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
    "function collect((address wallet,address recipient,bytes32 photo,string uri,uint32 score,uint16 cans,bytes32 nonce,uint64 deadline) card,bytes signature) returns(uint256)",
    "function sponsor() view returns(address)",
    "function ownerOf(uint256) view returns(address)",
    "function tokenURI(uint256) view returns(string)",
    "event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)",
]);
export const validCid = (s: unknown): s is string =>
    typeof s === "string" &&
    /^(?:Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{58})$/.test(s);
