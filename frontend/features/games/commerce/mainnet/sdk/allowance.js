import { encodeFunctionData } from "viem";
import { Abis, Actions, Addresses } from "viem/tempo";
import { Permissions } from "accounts";
import { AccessKey } from "accounts/internal";
import { positiveUnits } from "../cashout.ts";
import {
    CAP,
    CHAIN,
    LIFETIME,
    MAX_DRINK_FEE,
    REMEMBER_FOR,
    OUSD,
    PRICE,
    RECIPIENT,
    address,
    exactGrant,
    hash,
    isValidCap,
    same,
} from "../terms.ts";
import { browserKey, grantStore } from "./remembered.js";

const now = () => Math.floor(Date.now() / 1000);

// Viem can increase the RPC fee quote during preparation. Check the actual
// signing payload, including its fee token, after that adjustment.
function checkTransfer(
    tx,
    data,
    { remaining, cap, id, expires, store },
    balance
) {
    const call = tx?.calls?.[0];
    if (
        tx?.type !== "tempo" ||
        tx.chainId !== CHAIN ||
        !Array.isArray(tx.calls) ||
        tx.calls.length !== 1 ||
        !same(call?.to, OUSD) ||
        call.data !== data ||
        (call.value ?? 0n) !== 0n
    )
        throw Error("scope");
    // Check the registration Viem attaches to the first spend against
    // the same key and policy the player approved.
    const registration = tx.keyAuthorization;
    if (
        registration != null &&
        (registration.isAdmin ||
            !same(registration.address, id) ||
            registration.type !== "p256" ||
            registration.chainId !== BigInt(CHAIN) ||
            registration.expiry !== expires ||
            !exactGrant(
                { ...registration, chainId: CHAIN },
                expires,
                now(),
                !!store,
                cap
            ))
    )
        throw Error("scope");
    const { gas, maxFeePerGas, maxPriorityFeePerGas = 0n } = tx;
    if (
        !same(tx.feeToken, OUSD) ||
        // Sponsorship changes which fields the sender signature commits to.
        tx.feePayer !== undefined ||
        tx.feePayerSignature !== undefined ||
        tx.gasPrice !== undefined ||
        !positiveUnits(gas) ||
        !positiveUnits(maxFeePerGas) ||
        typeof maxPriorityFeePerGas !== "bigint" ||
        maxPriorityFeePerGas < 0n ||
        maxPriorityFeePerGas > maxFeePerGas
    )
        throw Error("fee");
    // Price per gas is in attodollars. Round up to whole OUSD base units.
    const scale = 1_000_000_000_000n;
    const fee = (gas * maxFeePerGas + scale - 1n) / scale;
    if (fee > MAX_DRINK_FEE) throw Error("fee");
    if (PRICE + fee > remaining) throw Error("limit");
    if (PRICE + fee > balance) throw Error("funds");
}

function validKey(key, id, owner, expires, remembered, cap) {
    const auth = key?.keyAuthorization;
    return (
        same(auth?.keyId, id) &&
        same(owner, key?.account) &&
        !same(owner, RECIPIENT) &&
        key.chainId === CHAIN &&
        !auth.isAdmin &&
        Number(auth.expiry) === expires &&
        exactGrant(
            Permissions.fromAccessKey(key),
            expires,
            now(),
            remembered,
            cap
        )
    );
}

function matchesGrant(grant) {
    return validKey(
        grant.key,
        grant.id,
        grant.owner,
        grant.expires,
        !!grant.store,
        grant.cap
    );
}

// The SDK verifies the owner's signed authorization against the current
// account configuration. toAccount also binds the public key to the key ID.
async function signed(chain, key, id) {
    let signer;
    try {
        signer = AccessKey.toAccount(key);
    } catch {
        return false;
    }
    return (
        same(signer.accessKeyAddress, id) &&
        same(signer.address, key.account) &&
        (await AccessKey.verifyAuthorization(chain, {
            account: key.account,
            keyAuthorization: key.keyAuthorization,
        }))
    );
}

export function allowance({ chain, abi, guard, keyedAccount, scope, limit }) {
    let access,
        generation = 0;
    const session = () => {
        if (!access || access.expires <= now()) throw Error("expired");
        return access;
    };
    const release = (remove = false) => {
        generation++;
        const grant = access;
        access = undefined;
        if (grant?.store && (remove || !grant.record?.key))
            return grant.store.remove(grant.record)?.catch(() => {});
    };
    function check(signal, version) {
        guard(signal);
        if (version !== generation) throw Error("expired");
    }

    // A signed grant only describes issuance. Re-read the live key policy
    // and budget before restoration and before every subsequent spend.
    async function budget({ owner, id, expires, remaining }) {
        const key = { account: owner, accessKey: id };
        const read = (functionName) =>
            chain.readContract({
                address: Addresses.accountKeychain,
                abi: Abis.accountKeychain,
                functionName,
                args: [owner, id],
            });
        const [metadata, balance, admin, [scoped, calls]] = await Promise.all([
            Actions.accessKey.getMetadata(chain, key),
            limit(owner, id),
            read("isAdminKey"),
            read("getAllowedCalls"),
        ]);
        const rules = calls?.[0]?.selectorRules;
        const rule = rules?.[0];
        if (
            !same(metadata.address, id) ||
            metadata.isRevoked !== false ||
            metadata.keyType !== "p256" ||
            metadata.spendPolicy !== "limited" ||
            metadata.expiry !== BigInt(expires) ||
            admin !== false ||
            scoped !== true ||
            calls.length !== 1 ||
            !same(calls[0].target, OUSD) ||
            rules?.length !== 1 ||
            rule.selector !== "0x95777d59" ||
            rule.recipients?.length !== 1 ||
            !same(rule.recipients[0], RECIPIENT) ||
            balance.periodEnd ||
            typeof balance.remaining !== "bigint" ||
            balance.remaining < 0n ||
            balance.remaining > remaining
        )
            return undefined;
        return balance.remaining;
    }
    function publish(grant) {
        access = grant;
        const { owner: address, expires, remaining, cap, id, store } = grant;
        return {
            address,
            expires,
            cap,
            remaining,
            ...(store ? { id, remembered: true } : {}),
        };
    }

    async function authorize(signal, account, cap = CAP) {
        guard(signal);
        if (!isValidCap(cap)) throw Error("scope");
        if (access) throw Error("busy");
        const version = ++generation;
        const store = account === undefined ? undefined : grantStore(account);
        if (
            store &&
            (typeof indexedDB === "undefined" ||
                typeof CryptoKey === "undefined")
        )
            throw Error("unavailable");
        const api = keyedAccount();
        const expiresAt = now() + (store ? REMEMBER_FOR : LIFETIME);
        // Open synchronously in the confirmation click. No storage awaits.
        const result = await api.dialog.signIn({
            mode: "popup",
            signal,
            accessKey: {
                chainId: CHAIN,
                expiry: expiresAt,
                limits: [{ token: OUSD, limit: cap }],
                scopes: [scope(RECIPIENT)],
            },
        });
        check(signal, version);
        const key = store ? browserKey(result.accessKey) : result.accessKey;
        const owner = key?.account;
        const auth = key?.keyAuthorization;
        const expires = Number(auth?.expiry);
        if (
            !validKey(key, auth?.keyId, owner, expires, !!store, cap) ||
            expires > expiresAt ||
            (result.address && !same(result.address, owner))
        )
            throw Error("scope");
        const id = auth.keyId.toLowerCase();
        const grant = {
            owner,
            id,
            expires,
            cap,
            remaining: cap,
            api,
            key,
            store,
        };
        if (
            (await chain.getChainId()) !== CHAIN ||
            !(await signed(chain, key, id))
        )
            throw Error("scope");
        check(signal, version);
        if (store) {
            // Registration occurs in the first transfer. Never persist a
            // usable key until that transfer verifies and the chain agrees.
            grant.record = await store.reserve(grant);
            try {
                check(signal, version);
            } catch (error) {
                await store.remove(grant.record);
                throw error;
            }
        }
        return publish(grant);
    }
    async function restoreGrant(
        account,
        signal,
        expectedId,
        expectedOwner,
        expectedCap = CAP
    ) {
        guard(signal);
        if (access) throw Error("busy");
        if (
            !address(expectedId) ||
            !address(expectedOwner) ||
            !isValidCap(expectedCap)
        )
            return;
        const version = ++generation;
        const store = grantStore(account);
        const record = await store.load(
            expectedId.toLowerCase(),
            expectedOwner,
            expectedCap
        );
        if (!record) return;
        check(signal, version);
        const { owner, id, expires } = record;
        let key;
        try {
            key = browserKey(record.key);
            if (
                !validKey(key, id, owner, expires, true, expectedCap) ||
                typeof record.remaining !== "bigint" ||
                record.remaining > expectedCap - PRICE ||
                record.remaining <= PRICE
            )
                throw Error("scope");
        } catch {
            return store.remove(record);
        }
        if ((await chain.getChainId()) !== CHAIN) throw Error("network");
        const remaining = (await signed(chain, key, id))
            ? await budget(record)
            : undefined;
        check(signal, version);
        if (!remaining || remaining <= PRICE || expires <= now() + 3)
            return store.remove(record);
        return publish({
            owner,
            id,
            expires,
            cap: expectedCap,
            remaining,
            api: keyedAccount(),
            key,
            store,
            record,
        });
    }

    async function prepare(memo, signal, allowed) {
        guard(signal);
        const grant = session();
        const { api, owner, id, key, store, record } = grant;
        if (grant.submitted || grant.memo === memo) throw Error("busy");
        const ready = () => {
            guard(signal);
            if (
                grant !== session() ||
                document.hidden ||
                (allowed && allowed() !== true)
            )
                throw Error("expired");
            if (!matchesGrant(grant)) throw Error("scope");
        };
        if (!hash(memo) || (await chain.getChainId()) !== CHAIN)
            throw Error("network");
        if (!matchesGrant(grant) || !(await signed(chain, key, id)))
            throw Error("scope");
        if (grant.remaining < grant.cap) {
            const remaining = await budget(grant);
            if (remaining === undefined) throw Error("scope");
            if (remaining <= PRICE) throw Error("limit");
            grant.remaining = remaining;
        } else {
            // New keys must be unregistered, including visit-only keys.
            const info = await Actions.accessKey.getMetadata(chain, {
                account: owner,
                accessKey: id,
            });
            if (
                info.isRevoked !== false ||
                info.expiry !== 0n ||
                (!same(info.address, id) && !/^0x0{40}$/i.test(info.address))
            )
                throw Error("scope");
        }
        const balance = await chain.readContract({
            address: OUSD,
            abi,
            functionName: "balanceOf",
            args: [owner],
        });
        if (!positiveUnits(balance) || balance <= PRICE) throw Error("funds");
        const client = api.viem({ session: { accessKey: key }, retry: false });
        const signer = client.account;
        if (
            !same(signer?.address, owner) ||
            signer.source !== "accessKey" ||
            !same(signer.accessKeyAddress, id) ||
            signer.type !== "local" ||
            client.chain?.id !== CHAIN
        )
            throw Error("scope");
        ready();
        if (grant.submitted) throw Error("busy");
        if (store) {
            const reserved = await store.reserve(grant, record);
            if (access !== grant) {
                await store.remove(reserved);
                throw Error("expired");
            }
            grant.record = reserved;
        }
        grant.submitted = true;
        return {
            grant,
            client,
            signer,
            ready,
            balance,
            rollback: !!record?.key,
        };
    }
    async function spend(memo, signal, allowed) {
        let prepared,
            attempted = false,
            blocked;
        try {
            prepared = await prepare(memo, signal, allowed);
            const { grant, client, signer, ready, balance } = prepared;
            const { owner, expires } = grant;
            const data = encodeFunctionData({
                abi,
                functionName: "transferWithMemo",
                args: [RECIPIENT, PRICE, memo],
            });
            // Viem prepares fees asynchronously. Repeat the consent and foreground
            // checks on the actual signing call, including after a tab switch.
            ready();
            const transaction = await client.sendTransaction({
                account: {
                    ...signer,
                    signTransaction(...args) {
                        if (attempted || blocked) throw Error("busy");
                        try {
                            ready();
                            checkTransfer(args[0], data, grant, balance);
                        } catch (error) {
                            blocked = error;
                            throw error;
                        }
                        attempted = true;
                        grant.memo = memo;
                        return signer.signTransaction(...args);
                    },
                },
                calls: [{ to: OUSD, data }],
                feeToken: OUSD,
                validBefore: Math.min(expires, now() + 30),
            });
            if (!attempted || !hash(transaction)) {
                attempted = true;
                throw Error("unconfirmed");
            }
            grant.sent = true;
            return { address: owner, transaction };
        } catch (cause) {
            // A failure after invoking the signer is ambiguous. Never turn
            // it into a retryable refusal or restore the in-flight key.
            if (attempted) throw Error("unconfirmed");
            const grant = prepared?.grant;
            if (grant && grant === access) {
                if (prepared.rollback) {
                    // A pause during preparation can safely release only
                    // our exact reservation, never another tab's revision.
                    try {
                        if (!matchesGrant(grant)) throw Error("scope");
                        grant.record = await grant.store.commit(
                            grant.record,
                            grant.key,
                            grant.remaining
                        );
                    } catch {
                        release();
                    }
                }
                grant.submitted = false;
            }
            const error = Error(
                blocked?.message || cause?.message || "unavailable"
            );
            error.notSubmitted = true;
            throw error;
        }
    }
    async function remaining() {
        const grant = session();
        const { store, record, key, owner, id } = grant;
        if (!grant.sent || !matchesGrant(grant)) throw Error("scope");
        if (!store) {
            const { remaining: left, periodEnd } = await limit(owner, id);
            if (
                grant !== access ||
                periodEnd ||
                typeof left !== "bigint" ||
                left < 0 ||
                left > grant.remaining - PRICE
            )
                throw Error("scope");
            grant.remaining = left;
            grant.sent = grant.submitted = false;
            return left;
        }
        const left = await budget(grant);
        if (
            grant !== access ||
            left === undefined ||
            left > grant.remaining - PRICE
        )
            throw Error("scope");
        if (left > PRICE) {
            grant.record = await store.commit(record, key, left);
            grant.sent = grant.submitted = false;
            grant.remaining = left;
        }
        return left;
    }
    return {
        authorize,
        restoreGrant,
        spend,
        remaining,
        release: () => release(),
        forget: () => release(true),
        async revoke(signal) {
            guard(signal);
            const grant = session();
            await grant.api.dialog.revokeAccessKey({
                mode: "popup",
                chainId: CHAIN,
                account: grant.owner,
                accessKey: grant.id,
                signal,
            });
            if (access === grant) await release(true);
        },
    };
}
