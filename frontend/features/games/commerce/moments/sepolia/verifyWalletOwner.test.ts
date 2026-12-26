/** @jest-environment node */
import type { PrivyClient } from "./provider";
import { verifyWalletOwner } from "./verifyWalletOwner";

const subject = "did:privy:visitor";
const wallet = { id: "game-wallet", address: "0x" + "ab".repeat(20) };
const record = {
    ...wallet,
    address: "0x" + "AB".repeat(20),
    chain_type: "ethereum",
    owner_id: "quorum",
    imported_at: null,
    exported_at: null,
    additional_signers: [],
};
const owner = {
    id: record.owner_id,
    authorization_threshold: 1,
    authorization_keys: [],
    user_ids: [subject],
};

function provider() {
    const getWallet = jest.fn().mockResolvedValue(record);
    const getOwner = jest.fn().mockResolvedValue(owner);
    const client = {
        wallets: () => ({ get: getWallet }),
        keyQuorums: () => ({ get: getOwner }),
    } as unknown as PrivyClient;
    return { getWallet, getOwner, client };
}

test("resolves the exact verified wallet to its sole Privy user", async () => {
    const { client, getWallet, getOwner } = provider();
    expect(await verifyWalletOwner(client, subject, wallet)).toBe(true);
    expect(getWallet).toHaveBeenCalledWith(wallet.id);
    expect(getOwner).toHaveBeenCalledWith(record.owner_id);
});

test("invalid identifiers never cause a provider lookup", async () => {
    const { client, getWallet } = provider();
    expect(await verifyWalletOwner(client, "visitor", wallet)).toBe(false);
    for (const patch of [{ id: "" }, { address: "0x" + "00".repeat(20) }])
        expect(
            await verifyWalletOwner(client, subject, { ...wallet, ...patch })
        ).toBe(false);
    expect(getWallet).not.toHaveBeenCalled();
});

test.each([
    { id: "another" },
    { address: "0x" + "cd".repeat(20) },
    { chain_type: "solana" },
    { owner_id: null },
    { imported_at: 12 },
    { imported_at: undefined },
    { exported_at: 12 },
    { archived_at: 12 },
    { custody: {} },
    { additional_signers: [{ signer_id: "other" }] },
    { additional_signers: undefined },
    { automations: [{}] },
    { authorization_threshold: 2 },
])("rejects an unsafe or incomplete wallet %p", async (patch) => {
    const { client, getWallet, getOwner } = provider();
    getWallet.mockResolvedValue({ ...record, ...patch });
    expect(await verifyWalletOwner(client, subject, wallet)).toBe(false);
    expect(getOwner).not.toHaveBeenCalled();
});

test.each([
    { id: "another" },
    { authorization_threshold: 2 },
    { authorization_threshold: null },
    { user_ids: ["did:privy:other"] },
    { user_ids: [subject, "did:privy:other"] },
    { user_ids: null },
    { authorization_keys: [{}] },
    { authorization_keys: undefined },
    { key_quorum_ids: ["nested"] },
])("rejects a shared, unproven or mismatched owner %p", async (patch) => {
    const { client, getOwner } = provider();
    getOwner.mockResolvedValue({ ...owner, ...patch });
    expect(await verifyWalletOwner(client, subject, wallet)).toBe(false);
});

test("a provider outage never grants signing authority", async () => {
    const { client, getOwner } = provider();
    getOwner.mockRejectedValue(Error("provider unavailable"));
    await expect(verifyWalletOwner(client, subject, wallet)).rejects.toThrow(
        "provider unavailable"
    );
});
