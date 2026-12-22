import { useState, useRef, useEffect, type ReactNode } from "react";
import Icon from "@features/landing-carousel/components/Icon";
import { ActionButton } from "@styles/brand";
import type { Capture } from "./Viewport";
import { Glyph } from "./Glyph";
import { budget, cost } from "./plan";
import { errorMessage, type useBuilder } from "./useBuilder";
export type Modal =
    | "projects"
    | "publish"
    | "delete"
    | "export"
    | "rename"
    | "checks";
function Dialog({
    title,
    close,
    children,
}: {
    title: string;
    close: () => void;
    children: ReactNode;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const node = ref.current;
        node.showModal();
        return () => node.close();
    }, []);
    return (
        <dialog
            ref={ref}
            aria-label={title}
            onCancel={(event) => {
                event.preventDefault();
                close();
            }}
            onClick={(e) => {
                if (e.target === ref.current) close();
            }}
        >
            <section>
                <div className="row">
                    <h2>{title}</h2>
                    <button className="tool" aria-label="Close" onClick={close}>
                        <Icon name="close" />
                    </button>
                </div>
                {children}
            </section>
        </dialog>
    );
}

export default function ProjectDialogs({
    capture,
    builder: b,
    modal,
    show,
    close,
    account,
    token,
    newWorlds,
    switchWorld,
    problem,
    signInButton,
}: {
    capture: { current: Capture | null };
    builder: ReturnType<typeof useBuilder>;
    modal: Modal | null;
    show: (modal: Modal | null) => void;
    close: () => void;
    account: string;
    token: string;
    newWorlds: ReactNode;
    switchWorld: () => void;
    problem: ReactNode;
    signInButton: ReactNode;
}) {
    const { project, plan, busy, active } = b;
    const disabled = busy || !!active;
    const [link, setLink] = useState("");
    const id = project.id
        ? "world-" + project.id.replace(/-/g, "").toLowerCase().slice(0, 23)
        : "my-world";
    useEffect(() => {
        setLink("");
    }, [project.id, project.revision]);
    async function loadFile(file: File) {
        try {
            if (file.size > 48000)
                throw new Error("Choose a plan.json under 48 KB.");
            if (await b.importPlan(JSON.parse(await file.text())))
                switchWorld();
        } catch (e) {
            b.report(errorMessage(e));
        }
    }
    return (
        <>
            {modal === "projects" && (
                <Dialog title="My worlds" close={close}>
                    <p>
                        {account
                            ? "Choose a saved draft or start a new one."
                            : "Guest edits stay in this browser. Sign in to keep multiple private projects."}
                    </p>
                    {newWorlds}
                    {b.library.map((p) => (
                        <button
                            className="tool list"
                            key={p.id}
                            disabled={busy}
                            onClick={() =>
                                void b.open(p.id).then((ok) => {
                                    if (ok) switchWorld();
                                })
                            }
                        >
                            {p.title}
                            {p.id === project.id ? (
                                <Icon name="check" />
                            ) : (
                                <Icon name="arrow" />
                            )}
                        </button>
                    ))}
                    <div className="row">
                        <button
                            className="tool"
                            onClick={() => show("rename")}
                            disabled={disabled}
                        >
                            Rename
                        </button>
                        {project.id && (
                            <button
                                className="tool"
                                onClick={() => show("delete")}
                                disabled={disabled}
                            >
                                Delete draft
                            </button>
                        )}
                        {!account && signInButton}
                    </div>
                    {problem}
                </Dialog>
            )}
            {modal === "rename" && (
                <Dialog title="Rename world" close={close}>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            const title = String(
                                new FormData(e.currentTarget).get("title")
                            ).trim();
                            if (title === plan.title) close();
                            else
                                void b
                                    .edit(
                                        [{ op: "set", title }],
                                        "Renamed to " + title
                                    )
                                    .then((ok) => {
                                        if (ok) show(null);
                                    });
                        }}
                    >
                        <input
                            name="title"
                            aria-label="World name"
                            defaultValue={plan.title}
                            maxLength={48}
                            autoFocus
                            required
                        />
                        {problem}
                        <ActionButton
                            type="submit"
                            disabled={disabled}
                            $variant="white"
                        >
                            Save name
                        </ActionButton>
                    </form>
                </Dialog>
            )}
            {modal === "delete" && (
                <Dialog title="Delete this draft?" close={close}>
                    <p>
                        Delete “{plan.title}” and its private history
                        permanently. Published versions stay online.
                    </p>
                    <ActionButton
                        disabled={disabled}
                        onClick={() =>
                            void b.remove().then((ok) => {
                                if (ok) switchWorld();
                            })
                        }
                    >
                        Delete draft
                    </ActionButton>
                    {problem}
                </Dialog>
            )}
            {modal === "publish" && (
                <Dialog
                    title={link ? "World published" : "Publish world"}
                    close={close}
                >
                    {link ? (
                        <a className="tool" href={link}>
                            Open {plan.title}
                            <Icon name="arrow" />
                        </a>
                    ) : (
                        <>
                            <p>
                                Anyone with the link can visit “{plan.title}”.
                                Future publications from this draft will replace
                                the world at the same address.
                            </p>
                            <p>
                                We’ll test arrival in the multiplayer build
                                before uploading it.
                            </p>
                            <ActionButton
                                $variant="blue"
                                disabled={disabled}
                                onClick={() =>
                                    void b.run(async () => {
                                        const { publishWorld } = await import(
                                            "./publish"
                                        );
                                        const photo = await capture
                                            .current?.(plan)
                                            .catch(() => null);
                                        setLink(
                                            await publishWorld(
                                                plan,
                                                id,
                                                token,
                                                photo
                                            )
                                        );
                                    })
                                }
                            >
                                {busy
                                    ? "Checking and publishing…"
                                    : "Confirm publish"}
                            </ActionButton>
                        </>
                    )}
                    {problem}
                </Dialog>
            )}
            {modal === "export" && (
                <Dialog title="Project files" close={close}>
                    <p>
                        Continue with your own agent. The project includes the
                        SDK, scene source and editable plan. Only the plan can
                        be imported here.
                    </p>
                    <ActionButton
                        $variant="white"
                        disabled={disabled}
                        onClick={() =>
                            void b.run(async () => {
                                const { downloadProject } = await import(
                                    "./download"
                                );
                                await downloadProject(
                                    plan,
                                    project.id ? id : undefined
                                );
                            })
                        }
                    >
                        <Glyph name="save" />
                        Download SDK project
                    </ActionButton>
                    <input
                        hidden
                        type="file"
                        id="load-plan"
                        accept=".json"
                        onChange={(event) => {
                            const file = event.target.files[0];
                            event.target.value = "";
                            if (file) void loadFile(file);
                        }}
                    />
                    <button
                        className="tool list"
                        disabled={disabled}
                        onClick={() =>
                            document.getElementById("load-plan").click()
                        }
                    >
                        Import plan.json <Icon name="up" />
                    </button>
                    <a
                        className="tool list"
                        href="/docs/build-a-game"
                        target="_blank"
                        rel="noreferrer"
                    >
                        SDK guide <Icon name="arrow" />
                    </a>
                    {problem}
                </Dialog>
            )}
            {modal === "checks" && (
                <Dialog title="Scene checks" close={close}>
                    <p>
                        Each edit must leave the entrance clear, objects
                        separated and a walking route to each attraction. Failed
                        edits keep your last working layout.
                    </p>
                    <p>
                        {plan.items.length} of 80 objects · {cost(plan)} of{" "}
                        {budget} budget points
                    </p>
                    <p>
                        More detailed objects cost more points. This estimate
                        limits scene complexity. Actual frame rate depends on
                        the device.
                    </p>
                </Dialog>
            )}
        </>
    );
}
