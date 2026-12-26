import {
    createCipheriv,
    createDecipheriv,
    createHash,
    randomBytes,
} from "crypto";
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { ApiHttpError, requireAccount } from "@utils/apiAccount";
import { db } from "@utils/firebaseAdmin";
import { attemptClientKey } from "@utils/worldPassword/attempts";

export const config = { api: { bodyParser: { sizeLimit: "1kb" } } };

const lifetime = 5 * 60_000;
const key = z.string().regex(/^[a-f0-9]{64}$/);
const body = z.union([
    z.strictObject({
        action: z.literal("create"),
        player: z.number().int().min(2).max(4),
    }),
    z.strictObject({
        action: z.enum(["poll", "cancel"]),
        id: key,
        hostKey: key,
    }),
    z.strictObject({
        action: z.enum(["inspect", "decline"]),
        id: key,
        phoneKey: key,
    }),
    z.strictObject({
        action: z.literal("approve"),
        id: key,
        phoneKey: key,
        name: z.string().min(1).max(64),
    }),
]);

const secret = () => randomBytes(32).toString("hex");
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const expired = { state: "expired" };

// Only the two devices have the random id. Keep even an abandoned approval
// opaque at rest. No account ID, session, or wallet is part of the result.
// Use byte views at the crypto boundary: the workspace's Node Buffer
// declarations and the compiler's typed-array declarations differ.
const byteView = (value: Buffer) =>
    new Uint8Array(value.buffer, value.byteOffset, value.byteLength);

function seal(id: string, name: string) {
    const nonce = byteView(randomBytes(12));
    const cipher = createCipheriv(
        "aes-256-gcm",
        byteView(Buffer.from(id, "hex")),
        nonce
    );
    const text = Buffer.concat([
        byteView(cipher.update(name, "utf8")),
        byteView(cipher.final()),
    ]);
    return Buffer.concat([
        nonce,
        byteView(cipher.getAuthTag()),
        byteView(text),
    ]).toString("base64");
}
function unseal(id: string, data: string) {
    const bytes = byteView(Buffer.from(data, "base64"));
    const decipher = createDecipheriv(
        "aes-256-gcm",
        byteView(Buffer.from(id, "hex")),
        bytes.subarray(0, 12)
    );
    decipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([
        byteView(decipher.update(bytes.subarray(28))),
        byteView(decipher.final()),
    ]).toString("utf8");
}

// The caches/ namespace is Admin-only (utils/firestore/userProfiles.ts).
const records = () =>
    db.collection("caches").doc("local-players").collection("tickets");
async function issue(req: NextApiRequest, player: number) {
    const id = secret(),
        hostKey = secret(),
        phoneKey = secret();
    const counter = records().doc("limit_" + hash(attemptClientKey(req)));
    return db.runTransaction(async (tx) => {
        const previous = (await tx.get(counter)).data();
        const now = Date.now();
        const active = previous?.until > now;
        if (active && previous.count >= 12) throw new ApiHttpError(429, {});
        // Pending challenges can be abandoned by closing a tab. Reap a
        // bounded batch on issue even on installs without a TTL policy.
        const old = await tx.get(
            records().where("expiresAt", "<=", new Date(now)).limit(8)
        );
        for (const doc of old.docs)
            if (doc.id !== counter.id) tx.delete(doc.ref);
        const expiresAt = now + lifetime;
        const until = active ? previous.until : expiresAt;
        tx.set(counter, {
            until,
            count: active ? previous.count + 1 : 1,
            expiresAt: new Date(until),
        });
        tx.create(records().doc(hash(id)), {
            origin: req.headers.origin,
            player,
            until: expiresAt,
            expiresAt: new Date(expiresAt),
            host: hash(hostKey),
            phone: hash(phoneKey),
            state: "waiting",
        });
        return { id, hostKey, phoneKey, expiresAt };
    });
}

async function nameForReview(req: NextApiRequest, player: number) {
    try {
        const { account } = await requireAccount(req);
        const name = account.data()?.username;
        // Usernames are public. Never fall back to the account's address or email.
        if (
            typeof name === "string" &&
            /^[\p{L}\p{N}_ .-]{1,48}$/u.test(name.trim()) &&
            !/^0x[a-f0-9]{40}$/i.test(name.trim())
        )
            return name.trim();
        return "Player " + player;
    } catch (error) {
        if (error instanceof ApiHttpError && [401, 403].includes(error.status))
            return null;
        throw error;
    }
}
async function handle(req: NextApiRequest, input: z.infer<typeof body>) {
    if (input.action === "create") return issue(req, input.player);
    const ref = records().doc(hash(input.id));
    return db.runTransaction(async (tx) => {
        const entry = (await tx.get(ref)).data();
        if (!entry || entry.origin !== req.headers.origin) return expired;
        const host = "hostKey" in input;
        if (
            host
                ? entry.host !== hash(input.hostKey)
                : entry.phone !== hash(input.phoneKey)
        )
            return expired;
        if (entry.until <= Date.now() || input.action === "cancel") {
            tx.delete(ref);
            return expired;
        }
        if (input.action === "poll") {
            if (entry.state === "waiting") return { state: "waiting" };
            tx.delete(ref);
            if (entry.state === "approved")
                return {
                    state: "approved",
                    name: unseal(input.id, entry.label),
                };
            return { state: "declined" };
        }
        if (entry.state !== "waiting") return expired;
        if (input.action === "decline") {
            tx.update(ref, { state: "declined" });
            return { state: "declined" };
        }
        const { player, until } = entry;
        const name = await nameForReview(req, player);
        if (until <= Date.now()) return expired;
        if (input.action === "approve" && name && name === input.name) {
            tx.update(ref, { state: "approved", label: seal(input.id, name) });
            return { state: "joined", player };
        }
        // A changed or expired session must be reviewed again.
        return {
            state: name ? "review" : "signed-out",
            player,
            name,
            expiresAt: until,
        };
    });
}

export default async function pair(req: NextApiRequest, res: NextApiResponse) {
    res.setHeader("Cache-Control", "private, no-store");
    const { headers: h } = req;
    const local = /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(h.host ?? "");
    if (
        req.method !== "POST" ||
        !h.host ||
        (h.origin !== "https://" + h.host &&
            !(local && h.origin === "http://" + h.host)) ||
        h["sec-fetch-site"] !== "same-origin" ||
        h["content-type"] !== "application/json" ||
        h.authorization ||
        Object.keys(req.query).length
    )
        return res.status(403).end();
    const parsed = body.safeParse(req.body);
    if (!parsed.success) return res.status(400).end();
    try {
        return res.status(200).json(await handle(req, parsed.data));
    } catch (error) {
        return res
            .status(error instanceof ApiHttpError ? error.status : 503)
            .end();
    }
}
