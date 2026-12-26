import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { auth } from "@utils/middlewares/authMiddleware";
import { hash } from "../mainnet/terms";
import type { Sending } from "./photo";
import { photoSettings, type PhotoSettings } from "./settings";
import { photoService, Refusal, type PhotoService } from "./service";

const digest = z
    .string()
    .refine((value) => hash(value))
    .transform((value) => value.toLowerCase());
const request = z.discriminatedUnion("action", [
    z.strictObject({
        action: z.literal("create"),
        png: z.string().min(64).max(4_000_000),
        score: z.number().int().min(0).max(999_999),
        cans: z.number().int().min(0).max(9_999),
    }),
    z.strictObject({
        action: z.literal("follow"),
        order: digest,
        sending: z
            .strictObject({
                transaction: digest,
                expires: z
                    .number()
                    .int()
                    .refine((s) => Math.abs(s - Date.now() / 1000) < 300),
            })
            .optional(),
    }),
    z.strictObject({ action: z.literal("tend") }),
]);

const status = { closed: 409, limit: 429, print: 422, order: 404 } as const;

// Kept for as long as this server instance lives, for what it has learned:
// that the addresses serve the right chains, and where the collection is.
let kept: { key: string; service: Promise<PhotoService> } | undefined;
function serviceFor(settings: PhotoSettings) {
    const key = JSON.stringify(settings);
    if (kept?.key === key) return kept.service;
    const service = open(settings);
    kept = { key, service };
    service.catch(() => {
        if (kept?.service === service) kept = undefined;
    });
    return service;
}

async function open(settings: PhotoSettings) {
    const [{ db }, chain, { ethereum, minterWallet }, tempo, desk, store] =
        await Promise.all([
            import("@utils/firebaseAdmin"),
            import("./rpc"),
            import("./ethereum"),
            import("./payment"),
            import("./desk"),
            import("./store"),
        ]);
    const { orders, desk: notes } = store.photoStore(db);
    const wallet = minterWallet(settings.secret);
    const mainnet = ethereum(chain.rpc(settings.ethereum, 1));
    // The picture tools are only loaded for a visitor who wants a photo.
    const prints = async () => {
        const { pinata, ...rest } = await import("./print");
        return { pin: pinata(settings.pin), ...rest };
    };
    return photoService({
        collection: settings.collection,
        mayCreate: settings.mayCreate,
        secret: settings.secret,
        ethereum: mainnet,
        payments: tempo.payments(chain.rpc(settings.tempo, 4217)),
        desk: desk.mintingDesk(mainnet, wallet, notes(wallet.address)),
        orders,
        async keep(png, round, at) {
            const { pin, keepPrint } = await prints();
            return keepPrint(pin, png, round, at);
        },
        async about() {
            const { pin, keepCollection } = await prints();
            return keepCollection(pin);
        },
    });
}

/** Their own Ethereum wallet, if the account is one or has one linked. */
async function ownWallet(account: string) {
    const { identify } = await import("../moments/sepolia/person");
    return (await identify(account)).person.parent;
}

function trusted(req: NextApiRequest, origin: string) {
    const h = req.headers;
    return (
        h.host === new URL(origin).host &&
        h["sec-fetch-site"] === "same-origin" &&
        h.authorization === undefined &&
        !Object.keys(req.query).length &&
        (req.method === "GET" ||
            (req.method === "POST" &&
                h.origin === origin &&
                h["content-type"] === "application/json" &&
                h["x-oc-photo"] === "1"))
    );
}

export default async function photos(
    req: NextApiRequest,
    res: NextApiResponse
) {
    res.setHeader("Cache-Control", "private, no-store");
    const settings = photoSettings(process.env);
    if (!settings || !trusted(req, settings.origin))
        return res.status(404).end();
    const parsed =
        req.method === "GET" ? undefined : request.safeParse(req.body);
    if (parsed && !parsed.success) return res.status(400).end();
    try {
        const service = await serviceFor(settings);
        if (!parsed) return res.json(await service.stand());
        const { data } = parsed;
        if (data.action === "tend") {
            await service.tend();
            return res.status(204).end();
        }
        const account = await auth({
            headers: req.headers,
            query: {},
            cookies: req.cookies,
            method: "POST",
        }).catch(() => undefined);
        if (
            typeof account !== "string" ||
            !account ||
            account.includes("/") ||
            account.length > 128
        )
            return res.status(403).end();
        if (data.action === "follow")
            return res.json(
                await service.follow(
                    account,
                    data.order,
                    data.sending as Sending
                )
            );
        const { png, score, cans } = data;
        return res.json(
            await service.create(
                account,
                png,
                { score, cans },
                ownWallet(account)
            )
        );
    } catch (error) {
        // No third-party text, wallet details or addresses in an answer.
        if (error instanceof Refusal)
            return res
                .status(status[error.reason])
                .json({ reason: error.reason });
        return res.status(503).end();
    }
}
