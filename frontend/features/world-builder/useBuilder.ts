import { useEffect, useRef, useState, type MutableRefObject } from "react";
import api from "@api/worldBuilder/_api";
import type { Project } from "@utils/worldBuilder/project";
import { applyEdits, starter, validatePlan, type Plan } from "./plan";
import { quickEdits } from "./commands";

const localKey = "oncyber.worldBuilder.guest.1";
const uuid = () => crypto.randomUUID();
type Library = { id: string; title: string; updatedAt: number }[];
function empty(plan = starter()): Project {
    const now = Date.now();
    return {
        id: "",
        updatedAt: now,
        job: null,
        revision: 1,
        history: [
            {
                revision: 1,
                plan,
                note: "Started with " + plan.title,
                createdAt: now,
            },
        ],
    };
}
function readGuest() {
    const raw = localStorage.getItem(localKey);
    if (!raw) return null;
    const data = JSON.parse(raw) as Project;
    const history = data.history.slice(0, 12).map((row) => ({
        note: String(row.note).slice(0, 1200),
        plan: validatePlan(row.plan),
        revision: Number(row.revision),
        createdAt: Number(row.createdAt),
    }));
    if (!history.length) return null;
    return {
        ...empty(history[0].plan),
        revision: history[0].revision,
        history,
    };
}
export const errorMessage = (e: unknown) =>
    e instanceof Error
        ? e.message.split("\n\n").pop().slice(0, 320)
        : "Please try again.";
export function useBuilder(
    account: string,
    guest: MutableRefObject<Plan | null>
) {
    const [project, setProject] = useState<Project>(() => empty());
    const [library, setLibrary] = useState<Library>([]);
    const [access, setAccess] = useState<
        Awaited<ReturnType<typeof api.access>>
    >({
        allowed: false,
        earlyAccess: false,
    });
    const [accessRevision, refresh] = useState(0);
    const [error, report] = useState("");
    const [busy, setBusy] = useState(true);
    const [memoryOnly, setMemoryOnly] = useState(false);
    const [hasGuest, setHasGuest] = useState(false);
    const job = project.job;
    const active = !!job && job.status !== "failed";
    const lock = useRef(false);
    const plan = project.history[0].plan;
    const selectedKey = "oncyber.worldBuilder.last." + account;
    function accept(next: Project) {
        setProject(next);
        if (!next.id) return;
        setLibrary((prev) => [
            {
                id: next.id,
                title: next.history[0].plan.title,
                updatedAt: next.updatedAt,
            },
            ...prev.filter((p) => p.id !== next.id),
        ]);
        try {
            localStorage.setItem(selectedKey, next.id);
        } catch {
            /* Only a preferred ID. */
        }
    }
    useEffect(() => {
        let disposed = false;
        async function load() {
            let last = "";
            try {
                if (!account) {
                    const draft = readGuest();
                    if (draft) setProject(draft);
                    return;
                }
                last = localStorage.getItem(selectedKey);
                setHasGuest(
                    !!guest.current || !!localStorage.getItem(localKey)
                );
            } catch {
                setMemoryOnly(true);
                setHasGuest(!!guest.current);
            }
            if (!account) return;
            const list = await api.list({});
            if (disposed) return;
            setLibrary(list);
            const id = list.find((item) => item.id === last)?.id || list[0]?.id;
            if (id) {
                const current = await api.get({ id });
                if (!disposed) accept(current);
            }
        }
        void load()
            .catch((e) => {
                if (!disposed) report(errorMessage(e));
            })
            .finally(() => {
                if (!disposed) setBusy(false);
            });
        return () => {
            disposed = true;
        };
    }, [account]);
    // Every completed job settles its credit hold. Read the server's
    // accounting once per result or checkout, never per poll.
    useEffect(() => {
        if (!account || active) return;
        let disposed = false;
        let timer: ReturnType<typeof setTimeout>;
        async function refresh() {
            try {
                const next = await api.access({ expectedAccount: account });
                if (disposed) return;
                setAccess(next);
                if (next.budget) {
                    const tomorrow = new Date();
                    tomorrow.setUTCHours(24, 0, 1, 0);
                    timer = setTimeout(
                        refresh,
                        tomorrow.getTime() - Date.now()
                    );
                }
            } catch {
                if (!disposed)
                    setAccess({
                        allowed: false,
                        earlyAccess: false,
                        reason: "Could not check model access.",
                    });
            }
        }
        void refresh();
        return () => {
            disposed = true;
            clearTimeout(timer);
        };
    }, [account, active, accessRevision]);
    useEffect(() => {
        if (!active) return;
        const { id } = project;
        let disposed = false,
            timer: ReturnType<typeof setTimeout>,
            attempt = 0;
        const poll = async () => {
            try {
                const fresh = await api.get({ id });
                if (disposed) return;
                report("");
                if (
                    !fresh.job ||
                    fresh.job.status === "failed" ||
                    fresh.job.id !== job.id
                ) {
                    accept(fresh);
                    return;
                }
                setProject((prev) =>
                    prev.job?.id === job.id ? { ...prev, job: fresh.job } : prev
                );
                // Reconnect when a request was interrupted before dispatch.
                if (++attempt % 25 === 0)
                    void api.run({ id, jobId: job.id }).catch(() => {});
            } catch {
                if (!disposed)
                    report("Connection lost. Checking for your build again…");
            }
            if (!disposed) timer = setTimeout(poll, 1600);
        };
        void api.run({ id, jobId: job.id }).catch(() => {});
        timer = setTimeout(poll, 1100);
        return () => {
            disposed = true;
            clearTimeout(timer);
        };
    }, [project.id, job?.id, active]);
    async function run(action: () => Promise<void>) {
        if (lock.current || busy) return false;
        lock.current = true;
        setBusy(true);
        report("");
        try {
            await action();
            return true;
        } catch (e) {
            report(errorMessage(e));
            return false;
        } finally {
            lock.current = false;
            setBusy(false);
        }
    }
    async function save(next: Plan, note: string, fresh = false) {
        if (account) {
            let current = fresh ? null : project;
            // Save the initial layout as an undo point on the first edit.
            if (!fresh && !project.id && next !== plan) {
                current = await api.save({
                    id: uuid(),
                    base: 0,
                    plan,
                    note: project.history[0].note,
                });
                accept(current);
            }
            const data = await api.save({
                id: current?.id || uuid(),
                base: current?.id ? current.revision : 0,
                plan: next,
                note,
            });
            accept(data);
            return data;
        }
        const revision = project.revision + 1,
            updatedAt = Date.now();
        const data = {
            ...project,
            revision,
            updatedAt,
            history: [
                { revision, createdAt: updatedAt, plan: next, note },
                ...project.history.slice(0, 11),
            ],
        };
        guest.current = next;
        try {
            localStorage.setItem(localKey, JSON.stringify(data));
            setMemoryOnly(false);
        } catch {
            setMemoryOnly(true);
        }
        accept(data);
        return data;
    }
    async function submit(request: string, selection?: string) {
        return run(async () => {
            const edits = quickEdits(plan, request, selection);
            if (edits) {
                await save(applyEdits(plan, edits), request);
                return;
            }
            if (!account)
                throw new Error(
                    "Sign in for AI access, or try a quick edit like “Add two trees on the left”."
                );
            if (!access.allowed)
                throw new Error(
                    access.reason ||
                        "AI is in early access. You can still use quick edits and objects."
                );
            const current = project.id
                ? project
                : await save(plan, "Started with " + plan.title);
            const context = selection
                ? "Selected object " + selection + ". "
                : "";
            if (context.length + request.length > 1200)
                throw new Error(
                    "Shorten your request to include the selected object."
                );
            accept(
                await api.enqueue({
                    expectedAccount: account,
                    id: current.id,
                    base: current.revision,
                    request: context + request,
                })
            );
        });
    }
    return {
        project,
        library,
        plan,
        error,
        report,
        busy,
        active,
        access,
        refreshAccess: () => {
            report("");
            refresh((n) => n + 1);
        },
        run,
        submit,
        hasGuest,
        memoryOnly,
        edit: (edits: unknown[], note: string) =>
            run(() => save(applyEdits(plan, edits), note).then(() => {})),
        restore: (row: Project["history"][number]) =>
            run(async () => {
                await save(row.plan, "Restored version " + row.revision);
            }),
        start: (theme: Plan["theme"]) =>
            run(async () => {
                const draft = starter(theme);
                await save(draft, "Started with " + draft.title, true);
            }),
        importPlan: (input: unknown) =>
            run(async () => {
                await save(validatePlan(input), "Imported plan", true);
            }),
        saveGuest: () =>
            run(async () => {
                const draft = guest.current || readGuest()?.history[0]?.plan;
                if (!draft) throw new Error("No draft found in this browser.");
                await save(draft, "Copied from this browser", true);
                guest.current = null;
                setHasGuest(false);
                try {
                    localStorage.removeItem(localKey);
                } catch {
                    /* Browser storage may be disabled. */
                }
            }),
        saveStarter: () =>
            run(async () => {
                await save(plan, project.history[0].note, true);
            }),
        cancel: () =>
            run(async () =>
                accept(await api.cancel({ id: project.id, jobId: job.id }))
            ),
        open: (id: string) => run(async () => accept(await api.get({ id }))),
        remove: () =>
            run(async () => {
                await api.remove({ id: project.id, base: project.revision });
                const entries = library.filter((p) => p.id !== project.id);
                setLibrary(entries);
                setProject(empty());
                if (entries.length)
                    accept(await api.get({ id: entries[0].id }));
            }),
    };
}
