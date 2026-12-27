import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { auth } from "@utils/middlewares/authMiddleware";
import { hasGameLogin } from "@utils/auth/gameLogin";
import { balances, readBalance } from "@utils/worldBuilder/creditLedger";
import {
    createOrder,
    confirmOrder,
    abandonOrder,
} from "@utils/worldBuilder/checkout";
import { checkoutTerms } from "@utils/worldBuilder/checkoutConfig";
import { verifyVisit } from "@utils/worldBuilder/visit";

const session = z.object({
    expectedAccount: z.string().min(1).max(128),
    visit: z.string().uuid(),
});
const order = session.extend({ id: z.string().uuid() });
const body = z.discriminatedUnion("action", [
    session.extend({ action: z.literal("access") }).strict(),
    session
        .extend({
            action: z.literal("order"),
            payer: z.string().regex(/^0x[0-9a-f]{40}$/i),
            cents: z.number().int().positive().safe(),
        })
        .strict(),
    order
        .extend({
            action: z.literal("confirm"),
            hash: z
                .string()
                .regex(/^0x[0-9a-f]{64}$/i)
                .optional(),
        })
        .strict(),
    order.extend({ action: z.literal("abandon") }).strict(),
]);

// An invitation selects no account or payment terms. As with game purchases,
// the proof must belong to a login performed here, even across account changes.
export default async function creditCheckout(
    req: NextApiRequest,
    res: NextApiResponse
) {
    res.setHeader("Cache-Control", "private, no-store");
    const terms = checkoutTerms();
    if (
        !terms ||
        req.method !== "POST" ||
        req.headers.host !== new URL(terms.origin).host ||
        req.headers.origin !== terms.origin ||
        req.headers["sec-fetch-site"] !== "same-origin" ||
        req.headers.authorization ||
        req.headers["content-type"] !== "application/json" ||
        req.headers["x-oc-credits"] !== "1" ||
        Object.keys(req.query).length
    )
        return res.status(404).end();
    const result = body.safeParse(req.body);
    if (!result.success) return res.status(400).end();
    const input = result.data;
    const owner = await auth({
        headers: req.headers,
        cookies: req.cookies,
        query: {},
        method: "POST",
    }).catch(() => null);
    if (
        !owner ||
        owner !== input.expectedAccount ||
        owner.includes("/") ||
        !hasGameLogin(req.cookies, owner)
    )
        return res.status(401).end();
    try {
        if (input.action === "access") {
            await verifyVisit(owner, input.visit);
            const { balanceMicros, heldMicros, pending, recoverable } =
                readBalance((await balances(owner).get()).data());
            return res.json({
                allowed: true,
                earlyAccess: true,
                credits: {
                    balanceMicros,
                    heldMicros,
                    pending,
                    recoverable,
                    checkout: terms,
                },
            });
        }
        if (input.action === "order")
            return res.json(
                await createOrder(
                    owner,
                    input.payer,
                    input.cents,
                    terms.origin,
                    input.visit
                )
            );
        // Existing orders stay recoverable if the visit expires while a wallet
        // prompt is open. Neither recovery action can create a new payment.
        if (input.action === "confirm")
            return res.json(await confirmOrder(owner, input.id, input.hash));
        await abandonOrder(owner, input.id);
        return res.json({ ok: true });
    } catch {
        return res.status(409).end();
    }
}
export const config = { api: { bodyParser: { sizeLimit: "4kb" } } };
