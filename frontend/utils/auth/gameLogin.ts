import { createHash, createHmac, timingSafeEqual } from "crypto";
import { serialize } from "cookie";
import type { IncomingHttpHeaders } from "http";
import { cookieSettings } from "../cookieSettings";
import {
    tempoEmbeddedEnabled,
    tempoOrigin,
} from "../../features/games/commerce/mainnet/serverConfig";

function proofName(account: string) {
    const id = createHash("sha256")
        .update(account.toLowerCase())
        .digest("hex")
        .slice(0, 24);
    return "__Host-oc-game-" + id;
}

function gameLoginKey() {
    const key = process.env.PRIVY_GAME_SESSION_KEY;
    if (key?.length >= 32 && tempoEmbeddedEnabled(process.env)) return key;
}

// Site-wide login secrets may be present in other Preview deployments.
// Use a separate MAC for wallet sign-in challenges on this deployment.
export function gameChallengeMac(value: string) {
    const key = gameLoginKey();
    if (key)
        return createHmac("sha256", key)
            .update(
                JSON.stringify(["challenge", tempoOrigin(process.env), value])
            )
            .digest("hex");
}

// A general Oncyber session can be verified by several services. Only a
// successful browser login on the selected host can supply this second,
// HttpOnly binding. Never issue it from a bearer or a page load alone.
function binding(account: string, token: string) {
    const key = gameLoginKey();
    if (!key || !token) return;
    const origin = tempoOrigin(process.env);
    const name = proofName(account);
    const tag = createHmac("sha256", key)
        .update(JSON.stringify(["session", origin, account, token]))
        .digest("hex");
    return { name, tag, origin };
}

export function gameLoginCookie(
    headers: IncomingHttpHeaders,
    account: string,
    token: string,
    verified: { type: string; owner: string }
) {
    // An Oncyber login may resolve a linked address to another account.
    // Only a verified primary identity can authorize its game wallet.
    const primary = /^0x[\da-f]{40}$/i.test(account)
        ? verified.type === "ethereum" &&
          verified.owner.toLowerCase() === account.toLowerCase()
        : verified.type === "web2" && verified.owner === account;
    if (!primary) return;
    const proof = binding(account, token);
    if (
        !proof ||
        headers.origin !== proof.origin ||
        headers.host !== new URL(proof.origin).host ||
        headers["sec-fetch-site"] !== "same-origin"
    )
        return;
    return serialize(proof.name, proof.tag, cookieSettings);
}

type Cookies = Record<string, string | undefined>;
export function clearGameLogin(cookies: Cookies, account: string) {
    if (!account) return;
    const name = proofName(account);
    if (cookies?.[name])
        return serialize(name, "", { ...cookieSettings, maxAge: 0 });
}

export function hasGameLogin(cookies: Cookies, account: string) {
    const name = account.toLowerCase();
    if (cookies?._CCA !== name || !cookies[name]) return false;
    const proof = binding(account, cookies[name]);
    if (!proof) return false;
    const encoder = new TextEncoder();
    const given = encoder.encode(cookies[proof.name] ?? "");
    const expected = encoder.encode(proof.tag);
    return given.length === expected.length && timingSafeEqual(given, expected);
}

// A planned Oncyber key rotation may re-sign the account cookie. Preserve
// already verified logins without elevating any previously unbound token.
export function rotateGameLogin(
    cookies: Cookies,
    account: string,
    token: string,
    maxAge: number
) {
    if (!hasGameLogin(cookies, account)) return;
    const next = binding(account, token);
    if (next)
        return serialize(next.name, next.tag, { ...cookieSettings, maxAge });
}
