import type { PrivyClient } from "./provider";
import { address, same } from "../../mainnet/terms";

const empty = (value: unknown) => Array.isArray(value) && value.length === 0;

// Server only. An incomplete Privy link cannot prove signing authority by
// itself. Follow its wallet ID to the owner quorum and require that only the
// authenticated Privy user can sign. Provider failures propagate to the API.
export async function verifyWalletOwner(
    privy: PrivyClient,
    subject: string,
    wallet: { id: string; address: string }
): Promise<boolean> {
    if (
        !/^did:privy:\S+$/.test(subject) ||
        !wallet.id?.trim() ||
        !address(wallet.address)
    )
        return false;
    const record = await privy.wallets().get(wallet.id);
    if (
        record.id !== wallet.id ||
        !same(record.address, wallet.address) ||
        record.chain_type !== "ethereum" ||
        !record.owner_id?.trim() ||
        record.imported_at !== null ||
        record.exported_at !== null ||
        record.archived_at != null ||
        record.custody != null ||
        !empty(record.additional_signers) ||
        (record.automations !== undefined && !empty(record.automations)) ||
        (record.authorization_threshold !== undefined &&
            record.authorization_threshold !== 1)
    )
        return false;

    const owner = await privy.keyQuorums().get(record.owner_id);
    return (
        owner.id === record.owner_id &&
        owner.authorization_threshold === 1 &&
        Array.isArray(owner.user_ids) &&
        owner.user_ids.length === 1 &&
        owner.user_ids[0] === subject &&
        empty(owner.authorization_keys) &&
        (owner.key_quorum_ids === undefined || empty(owner.key_quorum_ids))
    );
}
