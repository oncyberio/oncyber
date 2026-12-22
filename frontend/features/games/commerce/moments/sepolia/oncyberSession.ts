// Server only. The Oncyber cookie and its signing secret never leave Oncyber.
import { createHash, createPrivateKey, randomUUID } from "crypto";
import jwt from "jsonwebtoken";
import { ORIGIN, address } from "../../mainnet/terms";
import type { Principal } from "./identity";
import type { PrivyClient } from "./provider";

export function gameSubject(appId: string, account: string) {
    const id = address(account) ? account.toLowerCase() : account;
    return (
        "oc1_" +
        createHash("sha256")
            .update(JSON.stringify([ORIGIN, appId, id]))
            .digest("hex")
    );
}

export class GameWalletConflict extends Error {}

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
    const key = createPrivateKey(privateKey.replace(/\\n/g, "\n"));
    if (
        key.asymmetricKeyType !== "ec" ||
        key.asymmetricKeyDetails?.namedCurve !== "prime256v1"
    )
        throw Error("configuration");
    const sub = gameSubject(appId, person.id);
    const users = privy.users();
    const prior = async (
        lookup: () => ReturnType<typeof users.getByWalletAddress>
    ) => {
        try {
            const previous = await lookup();
            if (
                previous.frozen_at ||
                previous.is_guest ||
                !previous.linked_accounts.some(
                    (link) =>
                        link.type === "custom_auth" &&
                        link.custom_user_id === sub &&
                        link.verified_at > 0
                )
            )
                throw new GameWalletConflict();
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

    return jwt.sign({}, key, {
        algorithm: "ES256",
        subject: sub,
        issuer: ORIGIN,
        audience: appId,
        jwtid: randomUUID(),
        expiresIn: 60,
    });
}
