import {
    useContext,
    useEffect,
    useRef,
    useState,
    type MutableRefObject,
} from "react";
import dynamic from "next/dynamic";
import { UserContext } from "@components/context/UserContext";
import Icon from "@features/landing-carousel/components/Icon";
import { ActionButton } from "@styles/brand";
import { names } from "./commands";
import { budget, cost, kinds, themes, times, type Plan } from "./plan";
import { useBuilder } from "./useBuilder";
import Viewport, { type Capture, type View } from "./Viewport";
import { Editor } from "./styles";
import { Glyph } from "./Glyph";
import Inspector from "./ObjectInspector";
import CreditsDialog, { creditAmount } from "./CreditsDialog";
import ProjectDialogs, { type Modal } from "./ProjectDialogs";

const Connect = dynamic(() => import("@ui/components/ConnectWallet"), {
    ssr: false,
});
const tabs = ["Build", "Objects", "History"] as const;
type Panel = (typeof tabs)[number];
const nice = (text: string) => text[0].toUpperCase() + text.slice(1);
const usd = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 6,
});
const presets: Record<Plan["theme"], string[]> = {
    carnival: ["Paint the booths blue and gold", "Line the path with lamps"],
    garden: ["Add a carousel", "Plant 6 trees on the right"],
    village: ["Add a pond", "Place a Ferris wheel at the back"],
};

export default function WorldBuilder() {
    const { isSignedIn, user, token } = useContext(UserContext);
    const account = isSignedIn ? user.id : "";
    const guest = useRef<Plan | null>(null);
    return (
        <Workspace
            key={account}
            account={account}
            token={token}
            guest={guest}
        />
    );
}
function Workspace({
    account,
    token,
    guest,
}: {
    account: string;
    token: string;
    guest: MutableRefObject<Plan | null>;
}) {
    const b = useBuilder(account, guest);
    const { project, plan, active, busy } = b;
    const allowance = b.access.budget;
    const credits = b.access.credits;
    // Keep the reviewed balance and terms stable while the checkout is open.
    const [checkout, setCheckout] = useState<typeof credits>(undefined);
    const [tab, setTab] = useState<Panel>("Build");
    const [selected, select] = useState("");
    const [view, setView] = useState<View>("orbit");
    const [reset, setReset] = useState(0);
    const [zoom, setZoom] = useState(0);
    const [focus, setFocus] = useState(0);
    const [draft, setDraft] = useState("");
    const [signIn, connect] = useState(false);
    const [modal, show] = useState<Modal | null>(null);
    const [mobileHidden, hide] = useState(false);
    const capture = useRef<Capture | null>(null);
    const input = useRef<HTMLTextAreaElement>(null);
    const scroll = useRef<HTMLDivElement>(null);
    const item = plan.items.find((i) => i.id === selected);
    const orbit = view === "orbit";
    const disabled = busy || !!active;
    const prev = project.history[1];
    const edits = project.history.slice(0, -1).reverse();
    const close = () => {
        if (!busy) {
            show(null);
            b.report("");
        }
    };
    function leave() {
        setView("orbit");
        select("");
        hide(false);
    }
    function focusObject(id: string) {
        select(id);
        if (id) {
            hide(true);
            setFocus((n) => n + 1);
        }
    }
    function openTab(tab: Panel) {
        setTab(tab);
        hide(false);
    }
    function switchWorld() {
        show(null);
        leave();
        openTab("Build");
        setReset((r) => r + 1);
    }
    useEffect(() => {
        if (
            typeof view === "object" &&
            !plan.items.some((i) => i.id === view.ride)
        )
            leave();
    }, [plan, view]);
    useEffect(() => {
        if (tab === "Build" && scroll.current)
            scroll.current.scrollTop =
                project.history.length > 1 || project.job
                    ? scroll.current.scrollHeight
                    : 0;
    }, [project.revision, active, tab]);
    async function send(request: string) {
        const prompt = request.trim();
        if (!prompt || disabled) return;
        if (await b.submit(prompt, item?.id)) {
            setDraft((value) => (value.trim() === prompt ? "" : value));
            select("");
            openTab("Build");
        } else setDraft((value) => value || prompt);
    }
    const promptList = [
        plan.time === "night" ? "Make it sunset" : "Make it night",
        ...presets[plan.theme],
    ];
    const newWorlds = (
        <div className="themes">
            {themes.map((theme) => (
                <button
                    key={theme}
                    className="tool"
                    disabled={disabled}
                    onClick={() =>
                        void b.start(theme).then((ok) => {
                            if (ok) switchWorld();
                        })
                    }
                    aria-label={"Start " + theme}
                >
                    <img src={"/builder-scenes/" + theme + ".jpg"} alt="" />
                    {nice(theme)}
                </button>
            ))}
        </div>
    );
    const problem = b.error && (
        <div className="notice row" role="alert">
            <span>{b.error}</span>
            <button
                className="tool"
                onClick={() => b.report("")}
                aria-label="Dismiss"
            >
                <Icon name="close" size={14} />
            </button>
        </div>
    );
    const signInButton = (
        <ActionButton
            $variant="blue"
            onClick={() => {
                show(null);
                connect(true);
            }}
        >
            Sign in
        </ActionButton>
    );
    const tips = orbit
        ? "Drag to orbit · Scroll to zoom · Click to edit"
        : view === "walk"
        ? "WASD to walk · Drag to look · Esc to exit"
        : "Drag to look · Esc to exit";
    return (
        <Editor>
            <header>
                <div className="cluster">
                    <a href="/" aria-label="Oncyber home">
                        <img
                            src="/brand/oncyber-original.svg"
                            width="35"
                            height="20"
                            alt="Oncyber"
                        />
                    </a>
                    <span className="divider" />
                    <button
                        className="tool project"
                        aria-label="My worlds"
                        onClick={() => show("projects")}
                    >
                        <Icon name="folder" />
                        <strong>{plan.title}</strong>
                        <Icon name="chevron" size={12} />
                    </button>
                    <button
                        className="tool desktop"
                        disabled={disabled}
                        title="Rename world"
                        aria-label="Rename world"
                        onClick={() => show("rename")}
                    >
                        <Glyph name="edit" />
                    </button>
                    <span className="muted saveStatus">
                        {busy
                            ? "Working…"
                            : active
                            ? "Building…"
                            : project.id
                            ? "Saved privately"
                            : b.memoryOnly
                            ? "In memory"
                            : project.revision > 1
                            ? "Saved on device"
                            : "Starter"}
                    </span>
                </div>
                <div className="cluster actions">
                    <button
                        className="tool"
                        disabled={!prev || disabled}
                        aria-label="Undo last change"
                        title="Undo last change"
                        onClick={() => void b.restore(prev)}
                    >
                        <Glyph name="undo" />
                    </button>
                    <button
                        className="tool"
                        aria-label="Export project"
                        onClick={() => show("export")}
                    >
                        <Glyph name="save" />
                        <span className="desktop">Export</span>
                    </button>
                    {account ? (
                        <ActionButton
                            $variant="blue"
                            disabled={disabled}
                            onClick={() => {
                                if (project.id) show("publish");
                                else
                                    void b.saveStarter().then((ok) => {
                                        if (ok) show("publish");
                                    });
                            }}
                        >
                            Publish
                        </ActionButton>
                    ) : (
                        signInButton
                    )}
                </div>
            </header>
            <main className={mobileHidden ? "expanded" : ""}>
                <aside
                    className={credits && tab === "Build" ? "hasCredits" : ""}
                >
                    <nav aria-label="Editor">
                        {tabs.map((t) => (
                            <button
                                key={t}
                                className="tool"
                                aria-pressed={tab === t}
                                onClick={() => openTab(t)}
                            >
                                {t}
                            </button>
                        ))}
                        <button
                            className="tool mobile"
                            onClick={() => hide(true)}
                            aria-label="Hide editor"
                        >
                            <Icon name="down" />
                        </button>
                    </nav>
                    {b.hasGuest && (
                        <button
                            className="tool notice"
                            disabled={disabled}
                            onClick={() =>
                                void b.saveGuest().then((ok) => {
                                    if (ok) switchWorld();
                                })
                            }
                        >
                            Save this browser’s draft to my account{" "}
                            <Icon name="up" />
                        </button>
                    )}
                    <div className="scroll" key={tab} ref={scroll}>
                        {tab === "Build" && (
                            <>
                                <div className="starters">
                                    <div className="row">
                                        <h2>Start a world</h2>
                                        <button
                                            className="tool small"
                                            onClick={() => show("projects")}
                                        >
                                            Open{" "}
                                            <Icon name="folder" size={15} />
                                        </button>
                                    </div>
                                    {newWorlds}
                                </div>
                                <div
                                    className="thread"
                                    data-machine="world-builder"
                                    data-state={project.job?.status || "idle"}
                                    aria-live="polite"
                                >
                                    <div className="cluster">
                                        <Glyph name="spark" />
                                        <strong>World builder</strong>
                                    </div>
                                    <p>
                                        {b.access.allowed
                                            ? "Describe a change to your world. I’ll check the layout and walking routes before saving."
                                            : credits?.checkout
                                            ? "Add AI credits to describe a change. Quick edits and manual tools are free."
                                            : "Try a quick edit, or select an object in the scene to move, rotate or recolor it."}
                                    </p>
                                    {!edits.length && !active && (
                                        <div className="suggestions">
                                            {promptList.map((s) => (
                                                <button
                                                    className="tool"
                                                    disabled={disabled}
                                                    key={s}
                                                    onClick={() => void send(s)}
                                                >
                                                    {s}
                                                    <Icon
                                                        name="arrow"
                                                        size={14}
                                                    />
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                    {edits.map((row) => (
                                        <div
                                            className="exchange"
                                            key={row.revision}
                                        >
                                            <div>{row.note}</div>
                                            <small>
                                                <Icon name="check" size={14} />{" "}
                                                Layout checked · Version{" "}
                                                {row.revision}
                                            </small>
                                        </div>
                                    ))}
                                    {project.job && (
                                        <div className="exchange">
                                            <div>{project.job.request}</div>
                                            <p>
                                                {active
                                                    ? project.job.status ===
                                                      "queued"
                                                        ? "Queued…"
                                                        : "Building and checking your world…"
                                                    : project.job.reason}
                                            </p>
                                            {active ? (
                                                <button
                                                    className="tool"
                                                    disabled={busy}
                                                    onClick={() =>
                                                        void b.cancel()
                                                    }
                                                >
                                                    Stop build
                                                </button>
                                            ) : (
                                                <button
                                                    className="tool"
                                                    onClick={() => {
                                                        setDraft(
                                                            project.job.request
                                                        );
                                                        input.current?.focus();
                                                    }}
                                                >
                                                    Edit request
                                                </button>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </>
                        )}
                        {tab === "Objects" && (
                            <>
                                <h2>Add to scene</h2>
                                <div className="addGrid">
                                    {kinds.map((kind) => (
                                        <button
                                            className="tool"
                                            key={kind}
                                            disabled={disabled}
                                            onClick={() =>
                                                void b.edit(
                                                    [{ op: "add", kind }],
                                                    "Added " +
                                                        names[
                                                            kind
                                                        ].toLowerCase()
                                                )
                                            }
                                        >
                                            <Icon name="plus" size={14} />
                                            {names[kind]}
                                        </button>
                                    ))}
                                </div>
                                <h2>Scene · {plan.items.length}</h2>
                                {plan.items.map((i) => (
                                    <button
                                        key={i.id}
                                        className="tool list"
                                        aria-pressed={i.id === selected}
                                        onClick={() => {
                                            setView("orbit");
                                            focusObject(i.id);
                                        }}
                                    >
                                        {names[i.kind]} {i.id.split("-").pop()}
                                        <small>
                                            {i.x}, {i.z}
                                        </small>
                                    </button>
                                ))}
                            </>
                        )}
                        {tab === "History" && (
                            <>
                                <h2>Versions</h2>
                                <p>
                                    Restore any of the last 12 versions as a new
                                    edit.
                                </p>
                                {project.history.map((row, index) => (
                                    <div
                                        className="revision"
                                        key={row.revision}
                                    >
                                        <div className="row">
                                            <small>
                                                Version {row.revision}
                                            </small>
                                            {index === 0 ? (
                                                <small>Current</small>
                                            ) : (
                                                <button
                                                    className="tool"
                                                    disabled={disabled}
                                                    onClick={() =>
                                                        void b.restore(row)
                                                    }
                                                >
                                                    Restore
                                                </button>
                                            )}
                                        </div>
                                        <strong>{row.note}</strong>
                                        <p>
                                            {row.plan.title} ·{" "}
                                            {row.plan.items.length} objects ·{" "}
                                            {nice(row.plan.time)}
                                        </p>
                                    </div>
                                ))}
                            </>
                        )}
                    </div>
                    {tab === "Build" && (
                        <form
                            className="composer"
                            onSubmit={(e) => {
                                e.preventDefault();
                                void send(draft);
                            }}
                        >
                            {item && (
                                <button
                                    className="tool small"
                                    type="button"
                                    onClick={() => select("")}
                                >
                                    Selected · {item.id}
                                    <Icon name="close" size={13} />
                                </button>
                            )}
                            <textarea
                                ref={input}
                                value={draft}
                                maxLength={1200}
                                rows={3}
                                aria-label="World request"
                                placeholder={
                                    item
                                        ? "Try “Paint it blue”"
                                        : b.access.allowed
                                        ? "Describe your next change…"
                                        : "Try “Add three lamps on the right”"
                                }
                                onChange={(e) => setDraft(e.target.value)}
                                onKeyDown={(e) => {
                                    if (
                                        e.key === "Enter" &&
                                        !e.shiftKey &&
                                        !e.nativeEvent.isComposing
                                    ) {
                                        e.preventDefault();
                                        void send(draft);
                                    }
                                }}
                            />
                            <div className="row">
                                <small>
                                    {b.access.allowed
                                        ? "Cloud AI + quick edits"
                                        : "Quick edits"}
                                    {!account && " · Guest"}
                                </small>
                                <ActionButton
                                    $variant="white"
                                    type="submit"
                                    aria-label="Send request"
                                    disabled={disabled || !draft.trim()}
                                >
                                    <Icon name="up" />
                                </ActionButton>
                            </div>
                        </form>
                    )}
                    {tab === "Build" && credits && (
                        <button
                            className="tool creditBar"
                            disabled={disabled}
                            onClick={() => setCheckout(credits)}
                            aria-label={
                                credits.pending
                                    ? "Check AI payment"
                                    : "Manage AI credits"
                            }
                        >
                            <span className="cluster">
                                <Icon name="wallet" size={15} />
                                AI credits
                                <strong>
                                    {active
                                        ? "Updating…"
                                        : creditAmount(credits.balanceMicros)}
                                </strong>
                            </span>
                            <span className="cluster">
                                {credits.pending
                                    ? "Check payment"
                                    : credits.checkout
                                    ? "Add credits"
                                    : "Details"}
                                <Icon
                                    name={
                                        credits.pending || !credits.checkout
                                            ? "arrow"
                                            : "plus"
                                    }
                                    size={14}
                                />
                            </span>
                        </button>
                    )}
                    {tab === "Build" && allowance && (
                        <small
                            className="row aiBudget"
                            role="status"
                            title="Quick edits are free. Your AI budget resets at midnight UTC."
                        >
                            AI budget left today
                            <span>
                                {active
                                    ? "Updating…"
                                    : usd.format(allowance.remainingUsd) +
                                      " of " +
                                      usd.format(allowance.limitUsd)}
                            </span>
                        </small>
                    )}
                    <button
                        className="tool cost"
                        onClick={() => show("checks")}
                    >
                        <Icon name="check" size={16} />
                        Scene checks{" "}
                        <span>
                            {cost(plan)} / {budget}
                        </span>
                    </button>
                </aside>
                <div className="preview">
                    <Viewport
                        capture={capture}
                        plan={plan}
                        view={view}
                        selected={selected}
                        select={focusObject}
                        reset={reset}
                        zoom={zoom}
                        focus={focus}
                        leave={leave}
                    />
                    <div className="top">
                        <div className="surface cluster">
                            {typeof view === "object" ? (
                                <button className="tool" onClick={leave}>
                                    Exit ride
                                </button>
                            ) : (
                                <>
                                    <button
                                        className="tool"
                                        aria-pressed={orbit}
                                        onClick={leave}
                                    >
                                        <Glyph name="orbit" />
                                        Orbit
                                    </button>
                                    <button
                                        className="tool"
                                        aria-pressed={!orbit}
                                        onClick={() => {
                                            select("");
                                            hide(true);
                                            setView("walk");
                                        }}
                                    >
                                        <Icon name="play" size={15} />
                                        Walk
                                    </button>
                                </>
                            )}
                        </div>
                        <div className="surface cluster">
                            {times.map((time) => (
                                <button
                                    key={time}
                                    className="tool"
                                    aria-label={nice(time)}
                                    title={nice(time)}
                                    aria-pressed={time === plan.time}
                                    disabled={disabled}
                                    onClick={() => {
                                        if (time !== plan.time)
                                            void b.edit(
                                                [{ op: "set", time }],
                                                "Switched to " + time
                                            );
                                    }}
                                >
                                    <Glyph name={time} />
                                </button>
                            ))}
                        </div>
                    </div>
                    {orbit && item && (
                        <Inspector
                            item={item}
                            disabled={disabled}
                            edit={b.edit}
                            close={() => select("")}
                            ride={() => {
                                setView({ ride: item.id });
                                hide(true);
                            }}
                        />
                    )}
                    <div className="bottom">
                        <div className="surface cluster help">
                            <span className="desktop">{tips}</span>
                            <span className="mobile">
                                {orbit
                                    ? "Drag to orbit"
                                    : view === "walk"
                                    ? "Left to walk · Right to look"
                                    : "Drag to look"}
                            </span>
                        </div>
                        <div className="cluster">
                            {mobileHidden && (
                                <button
                                    className="tool surface mobile"
                                    onClick={leave}
                                >
                                    Edit
                                </button>
                            )}
                            {orbit && (
                                <div className="surface cluster zoom">
                                    <button
                                        className="tool"
                                        aria-label="Zoom out"
                                        onClick={() => setZoom((n) => n - 1)}
                                    >
                                        −
                                    </button>
                                    <button
                                        className="tool"
                                        aria-label="Zoom in"
                                        onClick={() => setZoom((n) => n + 1)}
                                    >
                                        +
                                    </button>
                                </div>
                            )}
                            <button
                                className="tool surface"
                                aria-label="Reset camera"
                                title="Reset camera"
                                onClick={() => setReset((r) => r + 1)}
                            >
                                <Icon name="scan" />
                            </button>
                        </div>
                    </div>
                    {!modal && problem}
                </div>
            </main>
            <ProjectDialogs
                capture={capture}
                builder={b}
                modal={modal}
                show={show}
                close={close}
                account={account}
                token={token}
                newWorlds={newWorlds}
                switchWorld={switchWorld}
                problem={problem}
                signInButton={signInButton}
            />
            {checkout && (
                <CreditsDialog
                    account={account}
                    credits={checkout}
                    refresh={b.refreshAccess}
                    close={() => setCheckout(undefined)}
                />
            )}
            {signIn && (
                <Connect
                    open
                    toggle={() => connect(false)}
                    noShowClose={false}
                    fullScreenMobile={false}
                    skipRedirectToAccount
                />
            )}
        </Editor>
    );
}
