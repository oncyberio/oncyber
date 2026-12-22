import { z } from "zod";
import { api, proc } from "@utils/rpc/server";
import {
    createOrder,
    confirmOrder,
    abandonOrder,
} from "@utils/worldBuilder/checkout";
import { checkBuilderAccess } from "@utils/worldBuilder/budget";
import {
    cancel,
    enqueue,
    getProject,
    listProjects,
    removeProject,
    saveProject,
} from "@utils/worldBuilder/project";
import { runJob } from "@utils/worldBuilder/worker";

const project = z.object({ id: z.string().regex(/^[a-zA-Z0-9_-]{3,80}$/) });
const revision = project.extend({ base: z.number().int().positive().safe() });
const ticket = project.extend({ jobId: z.string().uuid() });
const text = z.string().trim().min(1).max(1200);

// Anonymous Studio drafts are browser-local. Never key a shared cloud
// workspace to the guest sentinel, even if a session reports that name.
function account(userId: string) {
    if (!userId || typeof userId !== "string" || userId === "anon")
        throw new Error("Sign in to use cloud projects.");
    return userId;
}

// A sign-in change in another tab can replace the session cookie. Fail
// closed before quoting a purchase or reserving the newly signed-in balance.
const expectedAccount = z.string().min(1).max(256);
function creditAccount(userId: string, expected: string) {
    const owner = account(userId);
    if (owner !== expected)
        throw new Error("Your account changed. Reload the builder.");
    return owner;
}

export default api({
    auth: true,
    cors: false,
    access: proc({
        schema: z.object({ expectedAccount }),
        async handler({ expectedAccount }) {
            return checkBuilderAccess(
                creditAccount(this.userId, expectedAccount)
            );
        },
    }),
    order: proc({
        schema: z
            .object({
                expectedAccount,
                payer: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
                cents: z.number().int().positive().safe(),
            })
            .strict(),
        async handler({ payer, cents, expectedAccount }) {
            const userId = creditAccount(this.userId, expectedAccount);
            const origin = this.req.headers.origin;
            if (!origin || new URL(origin).host !== this.req.headers.host)
                throw new Error("Open checkout on the configured site.");
            return createOrder(userId, payer, cents, origin);
        },
    }),
    confirm: proc({
        schema: z
            .object({
                id: z.string().uuid(),
                hash: z
                    .string()
                    .regex(/^0x[0-9a-fA-F]{64}$/)
                    .optional(),
            })
            .strict(),
        async handler({ id, hash }) {
            return confirmOrder(account(this.userId), id, hash);
        },
    }),
    abandon: proc({
        schema: z.object({ id: z.string().uuid() }).strict(),
        async handler({ id }) {
            await abandonOrder(account(this.userId), id);
        },
    }),
    list: proc({
        schema: z.object({}),
        async handler() {
            return listProjects(account(this.userId));
        },
    }),
    get: proc({
        schema: project,
        async handler({ id }) {
            return getProject(account(this.userId), id);
        },
    }),
    save: proc({
        schema: revision.extend({
            base: z.number().int().nonnegative().safe(),
            plan: z.unknown(),
            note: text,
        }),
        async handler(input) {
            return saveProject(account(this.userId), input);
        },
    }),
    remove: proc({
        schema: revision,
        async handler({ id, base }) {
            return removeProject(account(this.userId), id, base);
        },
    }),
    enqueue: proc({
        schema: revision.extend({ request: text, expectedAccount }),
        async handler({ id, base, request, expectedAccount }) {
            const owner = creditAccount(this.userId, expectedAccount);
            const access = await checkBuilderAccess(owner);
            if (!access.allowed) throw new Error(access.reason);
            return enqueue(owner, id, base, request);
        },
    }),
    cancel: proc({
        schema: ticket,
        async handler({ id, jobId }) {
            return cancel(account(this.userId), id, jobId);
        },
    }),
    // Immediate dispatch. The durable job is already visible to the worker
    // if the creator disconnects before this request reaches the server.
    run: proc({
        schema: ticket,
        async handler(input) {
            return runJob({ ...input, owner: account(this.userId) });
        },
    }),
});

export const config = {
    maxDuration: 60,
    api: { bodyParser: { sizeLimit: "64kb" } },
};
