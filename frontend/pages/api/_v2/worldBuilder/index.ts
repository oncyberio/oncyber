import { z } from "zod";
import { api, proc } from "@utils/rpc/server";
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

export default api({
    auth: true,
    cors: false,
    access: proc({
        schema: z.object({}),
        async handler() {
            return checkBuilderAccess(account(this.userId));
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
        schema: revision.extend({ request: text }),
        async handler({ id, base, request }) {
            const owner = account(this.userId);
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
