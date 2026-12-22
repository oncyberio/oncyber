import type { Invoice } from "./creditLedger";
import type { Plan } from "@features/world-builder/plan";

export type Job = {
    id: string;
    status: "queued" | "running" | "failed";
    request: string;
    reason?: string;
};

export type JobState = {
    job: Job | null;
    attempt: number;
    // One index finds new work and expired leases. Omitted when idle.
    dueAt?: number;
    feedback?: { rejected: string; reason: string };
};

export type Outcome =
    | { plan: Plan; invoice?: Invoice }
    | { reason: string; rejected?: string };
export const idle: JobState = { job: null, attempt: 0 };

export function queued(id: string, request: string, now: number): JobState {
    return { job: { id, request, status: "queued" }, dueAt: now, attempt: 0 };
}

export function stopped(state: JobState | null, jobId: string) {
    if (state?.job?.id !== jobId)
        throw new Error("This build is no longer current.");
    return idle;
}

const failed = ({ job, attempt }: JobState, reason: string): JobState => ({
    attempt,
    job: { ...job, status: "failed", reason },
});

// Each lease allows one paid call. A crash and a model correction share
// the same two-attempt budget, including disconnected or repeated clients.
export function acquire(
    state: JobState | null,
    jobId: string,
    now: number
): JobState | undefined {
    if (state?.job?.id !== jobId || state.dueAt == null || state.dueAt > now)
        return undefined;
    if (state.attempt >= 2)
        return failed(state, "The build timed out. Try your request again.");
    return {
        ...(state.feedback ? { feedback: state.feedback } : {}),
        attempt: state.attempt + 1,
        dueAt: now + 70_000,
        job: { ...state.job, status: "running" },
    };
}

/** A cancelled or superseded lease has no effect, even after a paid call. */
export function complete(
    state: JobState,
    lease: JobState,
    result: Outcome,
    now: number
): JobState | { plan: Plan } | undefined {
    if (
        state.job?.id !== lease.job.id ||
        state.job.status !== "running" ||
        state.attempt !== lease.attempt
    )
        return undefined;
    if ("plan" in result) return result;
    if (result.rejected !== undefined && state.attempt < 2)
        return {
            attempt: state.attempt,
            job: { ...state.job, status: "queued" },
            dueAt: now,
            feedback: {
                reason: result.reason,
                rejected: result.rejected.slice(0, 3000),
            },
        };
    return failed(state, result.reason);
}
