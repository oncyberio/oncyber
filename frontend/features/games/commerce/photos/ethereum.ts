// Server only. The collection on Ethereum and the wallet that adds to it.
import { hkdfSync } from "crypto";
import { Wallet, utils } from "ethers";
import { address } from "../mainnet/terms";
import type { Rpc } from "./rpc";
import collection from "./collection.json";

export const collectionAbi = new utils.Interface([
    "constructor(address owner, string about)",
    "function mint(address to, bytes32 order, string file) returns (uint256)",
    "function photoOf(bytes32 order) view returns (uint256)",
    "function minters(address account) view returns (bool)",
]);

/** Whose collection it is. Only this wallet decides who may add to it. */
export const COLLECTION_OWNER = "0x76DB02500F7631d57BC2DcDCa9d4cf782b99E119";

/**
 * Most a photo or the collection itself may use. A transaction is only sent
 * after the network said that it would work, and only pays for what it uses.
 */
export const MINT_GAS = 220_000n;
export const CREATION_GAS = 1_600_000n;

/**
 * Oncyber's wallet that mints. Its key follows from a secret that is on the
 * server already, so there is nothing more to set up or to lose. It holds a
 * little ETH for the network and never anybody's money.
 */
export function minterWallet(secret: string) {
    const key = hkdfSync(
        "sha256",
        secret,
        "oncyber/luna-photos",
        "ethereum minter 1",
        32
    );
    return new Wallet(new Uint8Array(key));
}

export type Fees = { base: bigint; tip: bigint };
export type Job = { to?: string; data: string; gas: bigint };

const gwei = 1_000_000_000n;
const least = gwei / 100n;
const most = gwei;

/** Room for the base fee to double, which takes it at least six blocks. */
export const highest = ({ base, tip }: Fees) => base * 2n + tip;

export function ethereum(rpc: Rpc) {
    const read = async (to: string, name: string, args: unknown[]) =>
        collectionAbi.decodeFunctionResult(
            name,
            await rpc.call("eth_call", [
                { to, data: collectionAbi.encodeFunctionData(name, args) },
                "latest",
            ])
        )[0];
    return {
        async exists(to: string) {
            const code = await rpc.call("eth_getCode", [to, "latest"]);
            return typeof code === "string" && code.length > 2;
        },
        /** The number of the photo this order became, if it has. */
        async photoOf(to: string, order: string) {
            const id = String(await read(to, "photoOf", [order]));
            return id === "0" ? undefined : id;
        },
        async mayMint(to: string, account: string) {
            return (await read(to, "minters", [account])) === true;
        },
        /** How many transactions of this wallet are in a block. */
        async count(account: string) {
            return Number(
                await rpc.call("eth_getTransactionCount", [account, "latest"])
            );
        },
        async balance(account: string) {
            return BigInt(
                await rpc.call("eth_getBalance", [account, "latest"])
            );
        },
        async fees(): Promise<Fees> {
            const [block, asked] = await Promise.all([
                rpc.call("eth_getBlockByNumber", ["latest", false]),
                // Only a hint. The bounds below hold whatever it says.
                rpc.call("eth_maxPriorityFeePerGas").catch(() => "0x0"),
            ]);
            const base = BigInt(block.baseFeePerGas);
            const tip = BigInt(asked);
            return { base, tip: tip < least ? least : tip > most ? most : tip };
        },
        /** Throws when the network says that it wouldn't work. */
        async rehearse(from: string, { to, data, gas }: Job) {
            const used = BigInt(
                await rpc.call("eth_estimateGas", [
                    { from, data, ...(to && { to }) },
                ])
            );
            if (used > gas) throw Error("gas");
        },
        broadcast: rpc.broadcast,
    };
}
export type Ethereum = ReturnType<typeof ethereum>;

export const creation = (about: string): Job => ({
    data:
        collection.bytecode +
        collectionAbi.encodeDeploy([COLLECTION_OWNER, about]).slice(2),
    gas: CREATION_GAS,
});

export const printing = (
    to: string,
    order: string,
    wallet: string,
    file: string
): Job => {
    if (!address(to) || !address(wallet)) throw Error("account");
    return {
        to,
        data: collectionAbi.encodeFunctionData("mint", [wallet, order, file]),
        gas: MINT_GAS,
    };
};
