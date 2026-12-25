// Server only. A Privy client downloads the keys that sign its tokens when it
// first checks one. Keeping the client for as long as this server instance
// lives spares every later request that download.
import type { PrivyClient } from "./provider";

type Credentials = { appId: string; appSecret: string };
let kept: (Credentials & { client: PrivyClient }) | undefined;

export async function privyClient({ appId, appSecret }: Credentials) {
    // Loaded here because most requests to this route never need it.
    const { PrivyClient } = await import("./provider");
    if (kept?.appId !== appId || kept.appSecret !== appSecret)
        kept = {
            appId,
            appSecret,
            client: new PrivyClient({ appId, appSecret }),
        };
    return kept.client;
}

// Checks a visitor's Privy token and reads the user it names. The two answers
// stay apart because the caller gives a different reason for each failure,
// and it may turn the visitor away before it looks at either.
export async function readLogin(credentials: Credentials, token: string) {
    const privy = await privyClient(credentials);
    const verified = privy.utils().auth().verifyAccessToken(token);
    const user = verified.then(({ user_id }) => privy.users()._get(user_id));
    user.catch(() => {});
    return { verified, user };
}
