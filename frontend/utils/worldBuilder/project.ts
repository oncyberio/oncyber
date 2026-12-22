import { createHash, randomUUID } from "crypto";
import {
    acquire,
    complete,
    idle,
    queued,
    stopped,
    type JobState,
    type Job,
    type Outcome,
} from "./job";
import { db } from "@utils/firebaseAdmin";
import {
    holdCredits,
    closeHold,
    type Funding,
    type Invoice,
} from "./creditLedger";
import { type Plan, validatePlan } from "@features/world-builder/plan";

/** The only project fields that leave the server. Latest revision first. */
export type Project = {
    id: string;
    revision: number;
    updatedAt: number;
    history: Array<{
        revision: number;
        plan: Plan;
        note: string;
        createdAt: number;
    }>;
    job: Job | null;
};

type Summary = { id: string; title: string; updatedAt: number };
type Stored = Project & JobState & { owner: string; funding?: Funding };
type Mutation = (previous: Stored | null) => Stored | null | undefined;

const projects = () => db.collection("worldBuilderProjects");
// Account and draft IDs are data, never path segments. An ID chosen by two
// accounts refers to two unrelated projects.
const key = (...parts: string[]) =>
    createHash("sha256").update(JSON.stringify(parts)).digest("hex");
const ref = (owner: string, id: string) => projects().doc(key(owner, id));
const library = (owner: string) =>
    db.collection("worldBuilderOwners").doc(key(owner));

function owned(record: Stored, owner: string, id: string) {
    if (!record || record.owner !== owner || record.id !== id)
        throw new Error("This project is unavailable.");
    return record;
}

function forCreator(record: Stored): Project {
    const { id, revision, updatedAt, history, job } = record;
    return { id, revision, updatedAt, history, job };
}

export async function getProject(owner: string, id: string) {
    const record = (await ref(owner, id).get()).data() as Stored;
    return forCreator(owned(record, owner, id));
}

export async function listProjects(owner: string): Promise<Summary[]> {
    return (await library(owner).get()).data()?.entries || [];
}

/**
 * Project history and the owner's lightweight library move together.
 * Returning undefined skips a stale worker write. Only remove returns null.
 * Never contact the provider in this callback, which Firestore can repeat.
 */
async function change(
    owner: string,
    id: string,
    mutate: Mutation,
    invoice?: Invoice
) {
    return db.runTransaction(async (tx) => {
        const target = ref(owner, id);
        const previous = (await tx.get(target)).data() as Stored;
        const next = mutate(previous ? owned(previous, owner, id) : null);
        if (next === undefined) return null;
        // Read the library before writing a credit hold. Firestore requires
        // every transaction read to precede its first write.
        let records: Summary[] | undefined;
        const index = library(owner);
        if (!next || next.revision !== previous?.revision) {
            const entries: Summary[] =
                (await tx.get(index)).data()?.entries || [];
            const others = entries.filter((entry) => entry.id !== id);
            if (next) {
                if (others.length >= 20)
                    throw new Error("You can keep up to 20 private projects.");
                others.unshift({
                    id,
                    title: next.history[0].plan.title,
                    updatedAt: next.updatedAt,
                });
            }
            records = others;
        }
        const hold = previous?.funding;
        const active = next?.job && next.job.status !== "failed";
        if (active) {
            if (hold) {
                if (hold.jobId !== next.job.id)
                    throw new Error("Mismatched job reservation.");
                next.funding = hold;
            } else if (previous?.job?.id === next.job.id) {
                // A queued job from a deployment predating prepaid credits.
                return null;
            } else {
                next.funding = await holdCredits(tx, owner, next.job.id);
            }
        } else if (hold) {
            await closeHold(tx, owner, id, hold, invoice);
        }
        if (records) tx.set(index, { entries: records });
        if (next) tx.set(target, next);
        else tx.delete(target);
        return next;
    });
}

function editable(project: Stored | null, base: number) {
    if ((project?.revision ?? 0) !== base)
        throw new Error("This world changed elsewhere. Reload before editing.");
    if (project?.job && project.job.status !== "failed")
        throw new Error("Wait for this build to finish or stop it first.");
}

function append(
    owner: string,
    id: string,
    previous: Stored | null,
    plan: Plan,
    note: string
): Stored {
    const revision = (previous?.revision ?? 0) + 1;
    const updatedAt = Date.now();
    const snapshot = { revision, plan, note, createdAt: updatedAt };
    // Bound the aggregate well below Firestore's single document limit.
    if (Buffer.byteLength(JSON.stringify(snapshot)) > 48 * 1024)
        throw new Error("This revision is too large.");
    return {
        owner,
        id,
        revision,
        updatedAt,
        ...idle,
        history: [snapshot, ...(previous?.history || []).slice(0, 11)],
    };
}

export async function saveProject(
    owner: string,
    {
        id,
        base,
        plan,
        note,
    }: { id: string; base: number; plan: unknown; note: string }
) {
    const checked = validatePlan(plan);
    return forCreator(
        await change(owner, id, (previous) => {
            editable(previous, base);
            return append(owner, id, previous, checked, note);
        })
    );
}

export async function removeProject(owner: string, id: string, base: number) {
    await change(owner, id, (previous) => {
        editable(previous, base);
        return null;
    });
}

export async function enqueue(
    owner: string,
    id: string,
    base: number,
    request: string
) {
    return forCreator(
        await change(owner, id, (previous) => {
            editable(previous, base);
            return {
                ...forCreator(previous),
                owner,
                ...queued(randomUUID(), request, Date.now()),
            };
        })
    );
}

export async function cancel(owner: string, id: string, jobId: string) {
    return forCreator(
        await change(owner, id, (previous) => {
            const next = stopped(previous, jobId);
            return { ...forCreator(previous), owner, ...next };
        })
    );
}

export type Ticket = { owner: string; id: string; jobId: string };
export async function dueJobs(): Promise<Ticket[]> {
    const queued = await projects()
        .where("dueAt", "<=", Date.now())
        .limit(4)
        .get();
    return queued.docs.map((doc) => {
        const { owner, id, job } = doc.data() as Stored;
        return { owner, id, jobId: job.id };
    });
}

export function claim({ owner, id, jobId }: Ticket) {
    return change(owner, id, (record) => {
        const next = acquire(record, jobId, Date.now());
        if (!next) return undefined;
        if (!record.funding || record.funding.jobId !== jobId)
            return {
                ...forCreator(record),
                owner,
                attempt: record.attempt,
                job: {
                    ...record.job,
                    status: "failed",
                    reason: "This job has no credit reservation. Start a new request.",
                },
            };
        return { ...forCreator(record), owner, ...next };
    });
}

export async function finish(claimed: Stored, result: Outcome) {
    const { owner, id, revision, job } = claimed;
    const saved = await change(
        owner,
        id,
        (record) => {
            if (record?.revision !== revision) return undefined;
            const next = complete(record, claimed, result, Date.now());
            if (!next) return undefined;
            if ("plan" in next)
                return append(owner, id, record, next.plan, job.request);
            return { ...forCreator(record), owner, ...next };
        },
        "plan" in result ? result.invoice : undefined
    );
    return saved?.job?.status === "queued";
}
