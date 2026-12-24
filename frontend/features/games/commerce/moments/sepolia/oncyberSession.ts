// Server only. The Oncyber cookie and its signing secret never leave Oncyber.
import {
    createHash,
    createPrivateKey,
    createPublicKey,
    randomUUID,
    type JsonWebKey,
} from "crypto";
import jwt from "jsonwebtoken";
import { ORIGIN, address } from "../../mainnet/terms";
import origins from "../../mainnet/origins.json";
import type { Principal } from "./identity";
import type { PrivyClient } from "./provider";

// The first rollout used its origin in the subject hash. Freeze that
// namespace so promotion changes the issuer, never the player's wallet.
const subjectNamespace = origins.preview;

export function gameSubject(appId: string, account: string) {
    const id = address(account) ? account.toLowerCase() : account;
    return (
        "oc1_" +
        createHash("sha256")
            .update(JSON.stringify([subjectNamespace, appId, id]))
            .digest("hex")
    );
}

export class GameWalletConflict extends Error {}

function sessionKey(privateKey: string) {
    let key: ReturnType<typeof createPrivateKey>;
    try {
        key = createPrivateKey(privateKey.trim().replace(/\\n/g, "\n"));
    } catch {
        throw Error("configuration");
    }
    if (
        key.asymmetricKeyType !== "ec" ||
        key.asymmetricKeyDetails?.namedCurve !== "prime256v1"
    )
        throw Error("configuration");
    return key;
}

function verificationKey(key: ReturnType<typeof sessionKey>) {
    // This checkout uses Node 22. The repo's older Node types lack the
    // public JWK export overload. Only export from a public KeyObject.
    const publicKey = createPublicKey(key) as ReturnType<
        typeof createPublicKey
    > & {
        export(options: { format: "jwk" }): JsonWebKey;
    };
    const { crv, kty, x, y } = publicKey.export({ format: "jwk" });
    if (kty !== "EC" || crv !== "P-256" || !x || !y)
        throw Error("configuration");
    // Bind the token's key ID to this exact public key across deployments.
    const kid = createHash("sha256")
        .update(JSON.stringify({ crv, kty, x, y }))
        .digest("hex");
    return { kty, crv, x, y, kid, alg: "ES256", use: "sig" };
}

export function gameVerificationKey(privateKey: string) {
    return verificationKey(sessionKey(privateKey));
}

function sign(appId: string, sub: string, key: ReturnType<typeof sessionKey>) {
    return jwt.sign({}, key, {
        algorithm: "ES256",
        keyid: verificationKey(key).kid,
        subject: sub,
        issuer: ORIGIN,
        audience: appId,
        jwtid: randomUUID(),
        expiresIn: 60,
    });
}

type User = Awaited<ReturnType<ReturnType<PrivyClient["users"]>["_get"]>>;

export function checkBinding(user: User, sub: string) {
    const links = user.linked_accounts.filter((l) => l.type === "custom_auth");
    if (
        links.length !== 1 ||
        !(links[0].verified_at > 0) ||
        links[0].custom_user_id !== sub
    )
        throw new GameWalletConflict();
}

// A JWT login may create a Privy identity. Never replace an existing
// account found by its verified login with a different, empty wallet.
// An email lookup can only block issuance, never authorize it.
export async function gameSession(
    privy: PrivyClient,
    appId: string,
    person: Principal,
    googleEmail: string | undefined,
    privateKey: string
) {
    const key = sessionKey(privateKey);
    const sub = gameSubject(appId, person.id);
    const users = privy.users();
    let priorId: string | undefined;
    const prior = async (
        lookup: () => ReturnType<typeof users.getByWalletAddress>
    ) => {
        try {
            const previous = await lookup();
            if (
                previous.frozen_at ||
                previous.is_guest ||
                !previous.id?.startsWith("did:privy:") ||
                (priorId && previous.id !== priorId)
            )
                throw new GameWalletConflict();
            checkBinding(previous, sub);
            priorId = previous.id;
        } catch (error) {
            // Only an explicit absence means this login is unused.
            if (error?.status !== 404) throw error;
        }
    };
    if (person.method === "google") {
        if (!googleEmail) throw Error("account");
        await prior(() => users.getByEmailAddress({ address: googleEmail }));
    }
    if (person.parent)
        await prior(() => users.getByWalletAddress({ address: person.parent }));

    if (priorId) {
        const bound = await users.getByCustomAuthID({ custom_user_id: sub });
        if (bound.id !== priorId || bound.is_guest || bound.frozen_at)
            throw new GameWalletConflict();
        checkBinding(bound, sub);
    }
    return sign(appId, sub, key);
}
