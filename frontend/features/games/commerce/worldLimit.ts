import { utils } from "ethers";
import { CheckoutError } from "./checkout";
import type { Storefront } from "../../../../games/runtime/src/storefront";

// One browser-bound signer for one testnet shop. There is never a copy of
// the external wallet's private key. The optional test account is local only.
export type Limit = {
    owner: string;
    testKey?: string;
    privy?: boolean;
    spenderKey: string;
    remaining: number;
    pending: boolean;
};
type Envelope = {
    // Public payer only. The account menu can read this without opening the
    // encrypted signing material. Never use this field to authorize payments.
    payer?: { address: string; external: boolean; privy?: boolean };
    revision: number;
    key: CryptoKey;
    iv: Uint8Array;
    box: ArrayBuffer;
};

export function limitScope(
    account: string,
    shop: Storefront,
    chain: number,
    token: string
) {
    if (!account) throw new CheckoutError("Sign in to continue.");
    return utils.id(
        JSON.stringify([
            "luna-luna-1987",
            account,
            chain,
            token,
            shop.recipient,
            shop.products,
        ])
    );
}

function transact(scope: string, next?: Envelope) {
    return new Promise<Envelope | undefined>((resolve, reject) => {
        const open = indexedDB.open("oncyber-test-allowances", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("worlds");
        open.onerror = open.onblocked = () =>
            reject(new Error("Storage unavailable"));
        open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction(
                "worlds",
                next ? "readwrite" : "readonly"
            );
            const store = tx.objectStore("worlds");
            const req = store.get(scope);
            req.onsuccess = () => {
                if (!next) return;
                // Compare and replace in one transaction. Two tabs cannot
                // spend against the same local limit or overwrite a new one.
                if ((req.result?.revision ?? 0) !== next.revision - 1)
                    return tx.abort();
                store.put(next, scope);
            };
            tx.oncomplete = () => {
                db.close();
                resolve(next ?? req.result);
            };
            tx.onabort = () => {
                db.close();
                reject(new Error("Storage changed"));
            };
        };
    });
}

export async function worldPayer(scope: string, io = transact) {
    const record = await io(scope);
    if (!record) return null;
    if (record.payer) return record.payer;
    // Older checkout records have no public index. Read the original owner
    // without migrating the record or invalidating another tab's revision.
    const { value } = await worldLimit(scope, async () => record);
    return {
        address: value.owner,
        external: !value.testKey && !value.privy,
        ...(value.privy && { privy: true }),
    };
}

export async function worldLimit(scope: string, io = transact) {
    const context = new TextEncoder().encode(scope);
    try {
        let stored = await io(scope);
        const value: Limit | undefined =
            stored &&
            JSON.parse(
                new TextDecoder().decode(
                    await crypto.subtle.decrypt(
                        {
                            name: "AES-GCM",
                            iv: stored.iv,
                            additionalData: context,
                        },
                        stored.key,
                        stored.box
                    )
                )
            );
        return {
            value,
            async save(limit: Limit) {
                try {
                    const key =
                        stored?.key ??
                        (await crypto.subtle.generateKey(
                            { name: "AES-GCM", length: 256 },
                            false,
                            ["encrypt", "decrypt"]
                        ));
                    const iv = crypto.getRandomValues(new Uint8Array(12));
                    const box = await crypto.subtle.encrypt(
                        { name: "AES-GCM", iv, additionalData: context },
                        key,
                        new TextEncoder().encode(JSON.stringify(limit))
                    );
                    stored = await io(scope, {
                        key,
                        box,
                        iv,
                        payer: {
                            address: limit.owner,
                            external: !limit.testKey && !limit.privy,
                            ...(limit.privy && { privy: true }),
                        },
                        revision: (stored?.revision ?? 0) + 1,
                    });
                } catch {
                    throw new CheckoutError(
                        "The allowance changed or couldn’t be saved. Reload Luna Luna to recheck it."
                    );
                }
            },
        };
    } catch {
        throw new CheckoutError(
            "Couldn’t read your Luna Luna allowance. Check site storage and reload."
        );
    }
}
