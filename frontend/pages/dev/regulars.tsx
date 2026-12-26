import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/router";
import styled from "styled-components";
import { brandFoundation, compactActionSizing } from "@styles/brand";
import { LOBBY_GUEST_PORTRAIT } from "@features/lobby/lobbyIdentity";
import {
    benchmarkMotionPose,
    benchmarkMovementPose,
} from "@features/lobby/crowdBenchmark";
import type {
    LobbyParticipant,
    LobbyRenderStats,
} from "@features/lobby/sceneTypes";
import { REGULAR_FILES } from "@features/regulars/recipes";
import { regularsDraw, regularsFromKit } from "@features/regulars/switch";

const LobbyScene = dynamic(() => import("@features/lobby/LobbyRenderer"), {
    ssr: false,
});
const noop = () => {};

const FILES = Object.keys(REGULAR_FILES);
const address = (file: string) => `/models/regulars/${file}.vrm`;
/** "luna-entrance" reads as "Luna Entrance". */
const title = (file: string) =>
    file
        .split("-")
        .map((word) => word[0].toUpperCase() + word.slice(1))
        .join(" ");

/**
 * Everyone plays the one emote that ends (a fall) and stays on its last
 * frame. Nothing moves after that, so two pictures of the page, drawn in
 * two ways, can be compared pixel for pixel.
 */
const HOLD = -5;
const FALL = 8;

function visitor(
    index: number,
    name: string,
    vrmUrl: string,
    x: number,
    z: number,
    animation: number
): LobbyParticipant {
    return {
        id: `regular-${index}`,
        name,
        x,
        y: 0,
        z,
        rotation: Math.PI,
        vrmUrl,
        avatar: LOBBY_GUEST_PORTRAIT,
        scale: 1,
        animation:
            animation === HOLD
                ? FALL
                : animation < 0
                ? -1
                : index % 2 === 0
                ? animation
                : -1,
        floor: true,
    };
}

/**
 * Every Regular twice, side by side: on the left from its own avatar file
 * (the query makes the address an ordinary file's), on the right the same
 * address as everyone uses it, which the kit draws.
 */
function pairs(files: readonly string[], animation: number, fromKit: boolean) {
    const result: LobbyParticipant[] = [];
    // Four pairs a row, two on each side of the visitor's own avatar, which
    // stands in the middle with the camera behind it.
    const columns = [-4.1, -2, 1.1, 3.2];
    files.forEach((file, index) => {
        const row = Math.floor(index / columns.length);
        const last = files.length - row * columns.length;
        const column =
            last >= columns.length
                ? index % columns.length
                : (index % columns.length) +
                  Math.floor((columns.length - last) / 2);
        const x = columns[column];
        const z = -2 - row * 1.3;
        result.push(
            visitor(
                index * 2,
                `${title(file)} file`,
                `${address(file)}?file`,
                x,
                z,
                animation
            ),
            visitor(
                index * 2 + 1,
                `${title(file)} ${fromKit ? "kit" : "file"}`,
                address(file),
                x + 0.9,
                z,
                animation
            )
        );
    });
    return result;
}

/** A crowd that cycles through every Regular. */
function crowd(count: number, files: readonly string[], animation: number) {
    const result: LobbyParticipant[] = [];
    let row = 0;
    while (result.length < count) {
        const width = Math.min(10 + Math.floor(row * 1.2), count);
        const remaining = Math.min(width, count - result.length);
        for (let column = 0; column < remaining; column++) {
            const index = result.length;
            const file = files[index % files.length];
            result.push(
                visitor(
                    index,
                    title(file),
                    address(file),
                    (column - (remaining - 1) / 2) * 0.7,
                    -1.6 - row * 0.7,
                    animation
                )
            );
        }
        row++;
    }
    return result;
}

/** How the Regulars are drawn, and what the page says of each way. */
const WAYS = [
    [
        "looks",
        "One draw per look",
        "Each batch contains only the parts that look wears.",
    ],
    [
        "one",
        "One draw for all",
        "All visitors share one batch. Each submits the whole kit and hides unused parts.",
    ],
    ["files", "From files", "Each Regular loads from its own file."],
] as const;

const MOTIONS = [
    [-1, "Idle", "idle"],
    [0, "Wave", "wave"],
    [-2, "Walk and run", "walk"],
    [-4, "Move around", "move"],
    [HOLD, "Fall and hold", "hold"],
] as const;

/**
 * The Regulars drawn from their shared kit beside their avatar files, and
 * as a crowd. A synthetic scene: it joins no room and uses no microphone.
 */
export default function RegularsTogether() {
    const router = useRouter();
    const query = router.query;
    const show = query.show === "crowd" ? "crowd" : "pairs";
    const count = Math.max(
        1,
        Math.min(1000, Math.floor(Number(query.count)) || 100)
    );
    const only = String(query.only || "")
        .split(",")
        .filter((file) => FILES.includes(file));
    const files = only.length ? only : FILES;
    const renderer = ["webgpu", "webgl2", "webgl2-modern"].includes(
        String(query.renderer)
    )
        ? (String(query.renderer) as "webgpu" | "webgl2" | "webgl2-modern")
        : "auto";
    const asked =
        typeof query.regulars === "string" ? `?regulars=${query.regulars}` : "";
    const way = regularsFromKit(asked) ? regularsDraw(asked) : "files";
    const [stats, setStats] = useState<LobbyRenderStats>(null);
    const [error, setError] = useState("");
    // `?motion=hold` and the like open the page on that animation.
    const [motion, setMotion] = useState<number>(
        () => MOTIONS.find(([, , name]) => name === query.motion)?.[0] ?? -1
    );
    // The panel folds to its title, so nothing stands behind it on a
    // phone or a small window.
    const [open, setOpen] = useState(true);
    useEffect(() => {
        if (window.innerWidth < 720) setOpen(false);
    }, []);
    const participants = useMemo(
        () =>
            show === "crowd"
                ? crowd(count, files, motion)
                : pairs(files, motion, way !== "files"),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [show, count, files.join(), motion, way]
    );
    const sampleParticipants = useMemo(() => {
        if (motion !== -2 && motion !== -4) return undefined;
        const samples = participants.map((person) => ({ ...person }));
        let started: number;
        return (now = performance.now()) => {
            started ??= now;
            const elapsed = (now - started) / 1000;
            samples.forEach((person, index) => {
                if (motion === -4) {
                    const pose = benchmarkMovementPose(elapsed);
                    person.x = participants[index].x + pose.x;
                    person.z = participants[index].z + pose.z;
                    person.rotation = pose.rotation;
                    person.speed = pose.speed;
                    return;
                }
                // A pair moves in step, so the two can be compared mid-stride.
                const pose = benchmarkMotionPose(
                    elapsed + (show === "pairs" ? 0 : (index % 4) * 0.2)
                );
                person.speed = pose.speed;
                person.y = pose.y;
                person.floor = pose.floor;
            });
            return samples;
        };
    }, [participants, motion, show]);
    const renderBudget = useMemo(
        () => ({
            maxAvatars: participants.length,
            maxModels: 32,
            maxLabels: show === "pairs" ? 64 : 0,
            loadConcurrency: 3,
        }),
        [participants.length, show]
    );
    const href = (change: Record<string, string>) => {
        const next: Record<string, string> = {
            show,
            ...(show === "crowd" ? { count: String(count) } : {}),
            ...(only.length ? { only: only.join(",") } : {}),
            ...(renderer !== "auto" ? { renderer } : {}),
            ...(motion !== -1
                ? { motion: MOTIONS.find(([value]) => value === motion)[2] }
                : {}),
            regulars: way,
            ...change,
        };
        return `?${new URLSearchParams(next).toString()}`;
    };
    return (
        <Page>
            <LobbyScene
                key={`${show}-${count}-${files.join()}-${renderer}-${way}-${motion}`}
                renderer={renderer}
                active
                initialPosition={{ x: 0, z: 0 }}
                avatarUrl={address("summer")}
                profilePhoto={LOBBY_GUEST_PORTRAIT}
                participants={participants}
                sampleParticipants={sampleParticipants}
                renderBudget={renderBudget}
                onStats={setStats}
                onMove={noop}
                onReady={noop}
                onError={setError}
            />
            <aside>
                <header>
                    <strong>The Regulars, drawn together</strong>
                    <button
                        aria-expanded={open}
                        aria-controls="regulars-details"
                        onClick={() => setOpen(!open)}
                    >
                        {open ? "Hide" : "Show"}
                    </button>
                </header>
                {!open && (
                    <small>
                        {stats
                            ? `${stats.batches} avatar batches, ${
                                  stats.regulars ?? 0
                              } visitors from the kit`
                            : "Starting"}
                    </small>
                )}
                <div id="regulars-details" hidden={!open}>
                    <p>
                        {show === "pairs"
                            ? way === "files"
                                ? "Both sides use the individual avatar files."
                                : "Compare the avatar file on the left with the shared kit on the right."
                            : `${count.toLocaleString()} visitors, cycling through every Regular.`}{" "}
                        {WAYS.find(([value]) => value === way)[2]}
                    </p>
                    <dl>
                        <dt>Avatar batches</dt>
                        <dd data-testid="regulars-batches">
                            {stats?.batches ?? "—"}
                        </dd>
                        <dt>Scene draws</dt>
                        <dd>{stats?.draws ?? "—"}</dd>
                        <dt>From the kit</dt>
                        <dd>
                            {stats ? `${stats.regulars ?? 0} visitors` : "—"}
                            {stats?.looks ? `, ${stats.looks} looks` : ""}
                        </dd>
                        <dt>Models loaded</dt>
                        <dd>{stats?.models ?? "—"}</dd>
                        <dt>Triangles</dt>
                        <dd>{stats?.triangles?.toLocaleString() ?? "—"}</dd>
                        <dt>Renderer</dt>
                        <dd>{stats?.backend || "starting"}</dd>
                    </dl>
                    <nav aria-label="What to show">
                        <a
                            href={href({ show: "pairs" })}
                            aria-current={show === "pairs" ? "page" : undefined}
                        >
                            Pairs
                        </a>
                        {[100, 500, 1000].map((value) => (
                            <a
                                key={value}
                                href={href({
                                    show: "crowd",
                                    count: String(value),
                                })}
                                aria-current={
                                    show === "crowd" && count === value
                                        ? "page"
                                        : undefined
                                }
                            >
                                Crowd of {value.toLocaleString()}
                            </a>
                        ))}
                    </nav>
                    <nav aria-label="How to draw them">
                        {WAYS.map(([value, label]) => (
                            <a
                                key={value}
                                href={href({ regulars: value })}
                                aria-current={
                                    way === value ? "page" : undefined
                                }
                            >
                                {label}
                            </a>
                        ))}
                    </nav>
                    <div role="group" aria-label="Animation">
                        {MOTIONS.map(([value, label]) => (
                            <button
                                key={value}
                                aria-pressed={motion === value}
                                onClick={() => {
                                    setMotion(value);
                                    setStats(null);
                                }}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </div>
                <output data-testid="crowd-stats" hidden>
                    {JSON.stringify(stats)}
                </output>
                {error && <p role="alert">{error}</p>}
            </aside>
        </Page>
    );
}

const Page = styled.main`
    ${brandFoundation}
    position: fixed;
    inset: 0;
    background: var(--oc-canvas);
    color: var(--oc-ink);
    aside {
        /* Under the avatars' feet, clear of their name tags. */
        position: absolute;
        bottom: 12px;
        left: 12px;
        z-index: 10;
        max-width: 340px;
        padding: 12px;
        border: 1px solid var(--oc-line);
        border-radius: var(--oc-radius-control);
        background: var(--oc-panel);
        font-size: 12px;
        line-height: 1.45;
    }
    header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
    }
    small {
        display: block;
        margin-top: 4px;
        color: var(--oc-secondary);
        font-size: inherit;
    }
    p {
        margin: 6px 0 8px;
        color: var(--oc-secondary);
    }
    dl {
        display: grid;
        grid-template-columns: auto 1fr;
        gap: 2px 12px;
        margin: 0 0 10px;
        font-family: var(--oc-mono);
    }
    dt {
        color: var(--oc-muted);
    }
    dd {
        margin: 0;
    }
    nav,
    div[role="group"] {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-top: 6px;
    }
    a,
    button {
        ${compactActionSizing}
        border: 1px solid var(--oc-line-strong);
        border-radius: var(--oc-radius-control);
        color: var(--oc-ink);
        background: var(--oc-surface);
        text-decoration: none;
        cursor: pointer;
    }
    a:hover,
    button:hover {
        background: var(--oc-hover);
    }
    a[aria-current="page"],
    button[aria-pressed="true"] {
        border-color: var(--oc-ink);
    }
    a:focus-visible,
    button:focus-visible {
        outline: 2px solid var(--oc-accent);
        outline-offset: 3px;
    }
`;

export function getServerSideProps() {
    return process.env.NODE_ENV === "development"
        ? { props: {} }
        : { notFound: true };
}
