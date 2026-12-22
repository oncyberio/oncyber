/** @jest-environment node */
import api from "@api/worldBuilder/index";
import cron from "@api/worldBuilder/worker";
import { memoryDocs } from "@features/games/publish/memoryFirestore.jest";
import { starter } from "@features/world-builder/plan";
import {
    askForJson,
    checkAiAccess,
    recordAiUsage,
    reserveAiRequest,
} from "@utils/worldScripts/server";
import {
    cancel,
    claim,
    enqueue,
    finish,
    getProject,
    listProjects,
    removeProject,
    saveProject,
} from "./project";
import { balances } from "./creditLedger";
import { runJob } from "./worker";

jest.mock("@utils/firebaseAdmin", () =>
    require("@features/games/publish/memoryFirestore.jest").memoryFirebaseAdmin()
);
jest.mock("@utils/worldScripts/server", () => ({
    aiModel: () => "test",
    checkAiAccess: jest.fn(),
    reserveAiRequest: jest.fn(),
    askForJson: jest.fn(),
    recordAiUsage: jest.fn(),
}));

const owner = "owner";
const id = "private";
const plan = starter();
const save = (base: number, who = owner) =>
    saveProject(who, { id, base, plan, note: "Saved" });
const read = () => getProject(owner, id);
const answer = (content: string) => ({
    content,
    usage: {
        model: "test",
        costUsd: 0,
        promptTokens: 123,
        completionTokens: 12,
    },
});
async function queue() {
    await save(0);
    const { job } = await enqueue(owner, id, 1, "Change the lighting.");
    return { owner, id, jobId: job.id };
}

beforeEach(() => {
    jest.resetAllMocks();
    memoryDocs.clear();
    memoryDocs.set(balances(owner).path, {
        balanceMicros: 1000000,
        heldMicros: 0,
    });
    jest.mocked(checkAiAccess).mockResolvedValue({
        allowed: true,
        earlyAccess: true,
    });
    jest.mocked(reserveAiRequest).mockResolvedValue({ allowed: true });
});
afterEach(() => {
    jest.restoreAllMocks();
});

test("requires an account and never exposes a different creator's revisions", async () => {
    expect(api.auth).toBe(true);
    await expect(api.list.call({ userId: "anon" }, {})).rejects.toThrow(
        /Sign in/
    );
    await save(0);
    expect(await listProjects("someone")).toEqual([]);
    await expect(getProject("someone", id)).rejects.toThrow(/unavailable/);
    await expect(save(1, "someone")).rejects.toThrow(/changed/);
    await save(0, "someone");
    await removeProject("someone", id, 1);
    expect((await read()).revision).toBe(1);
    await expect(save(0)).rejects.toThrow(/changed/);
    await expect(
        saveProject(owner, {
            id,
            base: 1,
            plan: { ...plan, script: "bad" },
            note: "Edited",
        })
    ).rejects.toThrow();
    for (let i = 1; i <= 12; i++) await save(i);
    expect((await read()).history.map((entry) => entry.revision)).toEqual([
        13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2,
    ]);
    expect(await listProjects(owner)).toEqual([
        expect.objectContaining({ id, title: plan.title }),
    ]);
});

test("a lease excludes a second worker and a cancelled job can never commit its result", async () => {
    const ticket = await queue();
    const leased = await claim(ticket);
    expect(await claim(ticket)).toBeNull();
    await expect(save(1)).rejects.toThrow(/stop/);
    await expect(removeProject(owner, id, 1)).rejects.toThrow(/stop/);
    await expect(cancel("someone", id, ticket.jobId)).rejects.toThrow();
    await cancel(owner, id, ticket.jobId);
    const fresh = await enqueue(owner, id, 1, "Another request");
    await finish(leased, { plan: starter("garden") });
    expect(await read()).toEqual(fresh);
});

test("recovers abandoned work with a bounded lease and rejects late results", async () => {
    const now = jest.spyOn(Date, "now").mockReturnValue(100);
    const ticket = await queue();
    const original = await claim(ticket);
    now.mockReturnValue(80000);
    const replacement = await claim(ticket);
    await finish(original, { plan: starter("garden") });
    expect((await read()).revision).toBe(1);
    now.mockReturnValue(160000);
    await runJob(ticket);
    expect((await read()).job.status).toBe("failed");
    expect(askForJson).not.toHaveBeenCalled();
    await finish(replacement, { plan: starter("garden") });
    expect((await read()).revision).toBe(1);
    expect((await save(1)).job).toBeNull();
});

test("feeds a rejected edit back once with the SDK guides and saves a checked correction", async () => {
    const ticket = await queue();
    jest.mocked(askForJson)
        .mockResolvedValueOnce(answer('[{"op":"run"}]'))
        .mockResolvedValueOnce(
            answer('{"edits":[{"op":"set","time":"night"}]}')
        );
    await runJob(ticket);
    const next = await read();
    expect(next.job).toBeNull();
    expect(next.history.map((row) => row.plan.time)).toEqual([
        "night",
        "sunset",
    ]);
    expect(next).not.toHaveProperty("feedback");
    expect(reserveAiRequest).toHaveBeenCalledTimes(2);
    expect(recordAiUsage).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ userId: owner, ok: false }),
        "world-builder"
    );
    expect(recordAiUsage).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ userId: owner, ok: true }),
        "world-builder"
    );
    const [second] = jest.mocked(askForJson).mock.calls[1];
    expect(second.brief).toContain("What Oncyber does");
    expect(second.brief).toContain("Start with a walk.");
    expect(JSON.parse(second.context).feedback.reason).toMatch(/Unknown edit/);
});

test("refuses an unlisted account and rechecks permission and quota at execution", async () => {
    jest.mocked(checkAiAccess).mockResolvedValue({
        allowed: false,
        earlyAccess: false,
        reason: "Closed",
    });
    await expect(
        api.enqueue.call(
            { userId: owner },
            { expectedAccount: owner, id, base: 1, request: "New" }
        )
    ).rejects.toThrow(/Closed/);
    const ticket = await queue();
    await runJob(ticket);
    expect((await read()).job.reason).toBe("Closed");
    jest.mocked(checkAiAccess).mockResolvedValue({
        allowed: true,
        earlyAccess: true,
    });
    jest.mocked(reserveAiRequest).mockResolvedValue({
        allowed: false,
        reason: "Limit",
    });
    const fresh = await enqueue(owner, id, 1, "Again");
    await runJob({ ...ticket, jobId: fresh.job.id });
    expect((await read()).job.reason).toBe("Limit");
    expect(askForJson).not.toHaveBeenCalled();
});

test("never leaks provider errors or commits a broken result", async () => {
    jest.mocked(askForJson).mockRejectedValue(
        new Error("private provider error")
    );
    await runJob(await queue());
    expect((await read()).job.reason).not.toContain("private");
    expect(recordAiUsage).toHaveBeenCalledTimes(1);
    const next = await enqueue(owner, id, 1, "Again");
    jest.mocked(askForJson).mockResolvedValue(answer("invalid"));
    await runJob({ owner, id, jobId: next.job.id });
    expect(askForJson).toHaveBeenCalledTimes(3);
    expect(await read()).toMatchObject({
        revision: 1,
        job: { status: "failed" },
    });
});

test("the scheduler fails closed when no secret is configured or supplied", async () => {
    const old = process.env.CRON_SECRET;
    const res = {
        status: jest.fn().mockReturnThis(),
        end: jest.fn(),
        setHeader: jest.fn(),
    };
    const call = () => cron({ method: "GET", headers: {} } as any, res as any);
    try {
        delete process.env.CRON_SECRET;
        await call();
        expect(res.status).toHaveBeenCalledWith(503);
        process.env.CRON_SECRET = "demo";
        await call();
        expect(res.status).toHaveBeenCalledWith(401);
    } finally {
        if (old === undefined) delete process.env.CRON_SECRET;
        else process.env.CRON_SECRET = old;
    }
});

const credit = () => memoryDocs.get(balances(owner).path);
const fund = (n: number) =>
    memoryDocs.set(balances(owner).path, { balanceMicros: n, heldMicros: 0 });

test("even a privileged account needs funding to queue an AI build, with free manual revisions", async () => {
    memoryDocs.delete(balances(owner).path);
    await save(0);
    const status = await api.access.call(
        { userId: owner },
        { expectedAccount: owner }
    );
    expect(status.allowed).toBe(false);
    expect(status.credits.balanceMicros).toBe(0);
    await expect(
        api.enqueue.call(
            { userId: owner },
            { expectedAccount: owner, id, base: 1, request: "Make a park" }
        )
    ).rejects.toThrow(/credits/);
    fund(19999);
    await expect(enqueue(owner, id, 1, "Change it")).rejects.toThrow(/credits/);
    expect((await save(1)).revision).toBe(2);
    expect(credit().balanceMicros).toBe(19999);
    expect(askForJson).not.toHaveBeenCalled();
});

test("only a delivered edit spends reserved credit, even after repair or duplicate dispatch", async () => {
    fund(20000);
    const ticket = await queue();
    expect(credit()).toEqual({ balanceMicros: 0, heldMicros: 20000 });
    await saveProject(owner, { id: "another", base: 0, plan, note: "manual" });
    await expect(enqueue(owner, "another", 1, "Also build")).rejects.toThrow(
        /credits/
    );
    const repair = answer('{"edits":[{"op":"run"}]}');
    const success = answer('{"edits":[{"op":"set","time":"night"}]}');
    repair.usage.costUsd = 0.012;
    success.usage.costUsd = 0.0025;
    jest.mocked(askForJson)
        .mockResolvedValueOnce(repair)
        .mockResolvedValueOnce(success);
    await runJob(ticket);
    await runJob(ticket);
    expect(askForJson).toHaveBeenCalledTimes(2);
    expect((await read()).revision).toBe(2);
    expect(credit()).toEqual({ balanceMicros: 17500, heldMicros: 0 });
    expect(
        memoryDocs.get("worldBuilderCreditUsage/" + ticket.jobId)
    ).toMatchObject({
        owner,
        charged: 2500,
        reserved: 20000,
        invoice: { basis: "reported" },
    });
});

test("a late success cannot charge after cancellation and a failed request releases the reservation", async () => {
    fund(20000);
    const ticket = await queue();
    const lease = await claim(ticket);
    await cancel(owner, id, ticket.jobId);
    await finish(lease, {
        plan: starter("garden"),
        invoice: {
            basis: "reported",
            model: "test",
            provider: "openrouter",
            chargeMicros: 20000,
        },
    });
    expect(credit()).toEqual({ balanceMicros: 20000, heldMicros: 0 });
    const next = await enqueue(owner, id, 1, "try again");
    jest.mocked(askForJson).mockRejectedValue(new Error("failure"));
    await runJob({ ...ticket, jobId: next.job.id });
    expect(credit()).toEqual({ balanceMicros: 20000, heldMicros: 0 });
    expect((await read()).revision).toBe(1);
});

test("a high provider charge cannot overdraw the quoted edit price", async () => {
    fund(50000);
    const ticket = await queue();
    const lease = await claim(ticket);
    await finish(lease, {
        plan: starter("village"),
        invoice: {
            basis: "reported",
            model: "test",
            provider: "openrouter",
            chargeMicros: 120000,
        },
    });
    expect(credit()).toEqual({ balanceMicros: 30000, heldMicros: 0 });
});
