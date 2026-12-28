/**
 * The social service (parties, presence and contact policy) is a separate
 * backend. These helpers build its internal URLs and service credentials;
 * neither is ever taken from browser input.
 */
export function socialServiceHeaders() {
    return {
        "content-type": "application/json",
        authorization: `Bearer ${process.env.SOCIAL_SERVICE_SECRET || ""}`,
    };
}

export function socialServiceUrl(path: string) {
    return `${
        process.env.SOCIAL_SERVICE_URL || "http://localhost:8788"
    }${path}`;
}

export type SocialIdentity = { uid: string; name: string };

/** One question to an account's friends graph, as that account. */
export async function askFriends(
    { uid, name }: SocialIdentity,
    action: string,
    input = {}
) {
    const response = await fetch(socialServiceUrl("/internal/oncyber/social"), {
        method: "POST",
        headers: socialServiceHeaders(),
        signal: AbortSignal.timeout(6000),
        redirect: "error",
        body: JSON.stringify({
            identity: { uid, name },
            operation: "/friends/" + action,
            input,
        }),
    });
    if (!response.ok) throw new Error("SOCIAL_UNAVAILABLE");
    return response.json();
}
