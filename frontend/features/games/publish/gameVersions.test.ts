/** @jest-environment node */
import {
    bookOf,
    changeGame,
    checkBranch,
    snapshot,
    stageSchema,
    stagedGame,
    versionList,
    type Stage,
} from "./gameVersions";
import {
    registeredGameFrame,
    type PublishedGame,
    type PublishedRelease,
} from "./publishedGames";
import { parseNpcs, type NpcDefinition } from "../townsfolk/npcCast";
const now = new Date("2026-01-01");
const asset = (n: number): PublishedRelease => ({
    backend: "local",
    release: n.toString(16).padStart(16, "0"),
    bytes: 123,
    files: 3,
    publishedAt: now.toISOString(),
    check: "self-reported",
});
const initial: PublishedGame = {
    id: "my-game",
    owner: "owner",
    current: asset(1).release,
    releases: [asset(1)],
    entry: { title: "First" } as any,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    status: "listed",
    together: true,
};
function push(
    game: PublishedGame,
    n: number,
    branch = "main",
    npcs?: NpcDefinition[]
) {
    const base = bookOf(game);
    const input: Stage = {
        parent: base.heads[branch] ?? 1,
        expected: base.heads[branch] ?? null,
        branch,
        baseRelease: asset(base.heads[branch] ?? 1).release,
        parts: ["1".repeat(64)],
        message: "Another update",
    };
    return stagedGame(
        game,
        {
            ...game,
            current: asset(n).release,
            releases: [...game.releases, asset(n)].slice(-20),
        },
        input,
        now,
        [],
        npcs
    ).record;
}
test("NPCs follow the promoted revision even when two casts share a build", () => {
    const guide = {
        id: "fern",
        name: "Fern",
        personality: "A patient guide who enjoys finding rare flowers.",
        knowledge: "The garden closes at sunset. Roses grow near the pond.",
    };
    const second = { revision: 2, npcs: parseNpcs([guide])! };
    const third = {
        revision: 3,
        npcs: parseNpcs([{ ...guide, name: "Hazel" }])!,
    };
    let game = push(initial, 2, "main", second.npcs);
    const cast = () => registeredGameFrame(game).npcCast;
    const change = (revision: number, action: "promote" | "rollback") => {
        const generation = bookOf(game).generation;
        game = changeGame(
            game,
            { id: game.id, revision, action, generation },
            snapshot(game),
            now
        );
    };
    expect(cast()).toBeUndefined();
    change(2, "promote");
    expect(cast()).toEqual(second);
    game = push(game, 2, "main", third.npcs);
    expect(cast()).toEqual(second);
    change(3, "promote");
    expect(cast()).toEqual(third);
    change(2, "rollback");
    expect(cast()).toEqual(second);

    // Fail closed on stale metadata and invalid stored declarations.
    expect(
        registeredGameFrame({ ...game, current: initial.current }).npcCast
    ).toBeUndefined();
    game.versions!.rows[1].npcs = [{ ...second.npcs[0], id: "" }];
    expect(cast()).toBeUndefined();
    change(1, "rollback");
    expect(cast()).toBeUndefined();
});
test("history rotates without evicting live, pinned or branch builds", () => {
    let game = push(initial, 2, "demo");
    game = push(game, 3);
    game = changeGame(
        game,
        { id: game.id, revision: 3, action: "pin", generation: 2 },
        snapshot(game),
        now
    );
    for (let n = 4; n <= 40; n++) game = push(game, n);
    const book = versionList(game);
    expect(book.rows.length).toBe(20);
    expect(book.heads).toEqual({ main: 40, demo: 2 });
    expect(book.rows.map((r) => r.number)).toEqual(
        expect.arrayContaining([1, 2, 3, 40])
    );
    expect(book.rows.some((r) => r.number === 4)).toBe(false);
    expect(game.current).toEqual(asset(1).release);
    expect(game.releases).toHaveLength(20);
    for (const row of book.rows)
        expect(game.releases.map((r) => r.release)).toContain(row.release);
    game = changeGame(
        game,
        {
            id: game.id,
            revision: 2,
            action: "drop",
            branch: "demo",
            generation: book.generation,
        },
        snapshot(game),
        now
    );
    expect(bookOf(game).heads).toEqual({ main: 40 });
});
test("the server rejects forged parents, oversized manifests and unsafe names", () => {
    const input = {
        branch: "main",
        message: "ice",
        parent: 1,
        baseRelease: asset(1).release,
        expected: 1,
        parts: ["b".repeat(64)],
    };
    const validated = stageSchema.parse(input);
    checkBranch(initial, validated);
    expect(() =>
        checkBranch(initial, { ...validated, baseRelease: asset(9).release })
    ).toThrow(/changed/);
    for (const branch of [
        "live",
        "../file",
        "__proto__",
        "constructor",
        "main/name",
    ])
        expect(stageSchema.safeParse({ ...input, branch }).success).toBe(false);
    expect(
        stageSchema.safeParse({
            ...input,
            parts: Array(193).fill(input.parts[0]),
        }).success
    ).toBe(false);
});
test("a reviewed sibling cannot displace newer live work until merged, even with a fresh history token", () => {
    let game = push(initial, 2);
    const fork = (n: number, branch: string, parent: number, merge?: number) =>
        stagedGame(
            game,
            {
                ...game,
                current: asset(n).release,
                releases: [...game.releases, asset(n)],
            },
            {
                branch,
                parent,
                merge,
                expected: bookOf(game).heads[branch] ?? null,
                baseRelease: asset(parent).release,
                parts: ["b".repeat(64)],
                message: branch,
            },
            now
        ).record;
    const change = (
        revision: number,
        action: "promote" | "rollback" = "promote"
    ) =>
        changeGame(
            game,
            {
                id: game.id,
                revision,
                action,
                generation: bookOf(game).generation,
            },
            snapshot(game),
            now
        );
    game = fork(3, "music", 2);
    game = fork(4, "flowers", 2);
    game = change(3);
    expect(() => change(4)).toThrow(/merge live/);
    expect(() => change(4, "rollback")).toThrow(/previous live/);
    expect(bookOf(game).live).toBe(3);
    game = fork(5, "flowers", 4, 3);
    game = change(5);
    expect(bookOf(game).live).toBe(5);
    game = change(3, "rollback");
    expect(bookOf(game).heads).toEqual({ main: 2, music: 3, flowers: 5 });
    expect(bookOf(game).live).toBe(3);
});
test("retained ancestors still protect promotions after intermediate builds rotate out", () => {
    let game = push(initial, 2);
    game = changeGame(
        game,
        { id: game.id, revision: 2, generation: 1, action: "promote" },
        snapshot(game),
        now
    );
    for (let n = 3; n <= 40; n++) game = push(game, n);
    expect(bookOf(game).rows[0].ancestors).toContain(2);
    expect(bookOf(game).rows[0].ancestors.length).toBeLessThanOrEqual(20);
    game = changeGame(
        game,
        {
            id: game.id,
            revision: 40,
            generation: bookOf(game).generation,
            action: "promote",
        },
        snapshot(game),
        now
    );
    expect(bookOf(game).live).toBe(40);
});
test("an unrelated change cannot quietly drop the promoted commerce contract", () => {
    const second = push(initial, 2);
    second.versions!.rows[0].hostFeatures = ["commerce", "moments"];
    const live = changeGame(
        second,
        { action: "promote", id: initial.id, revision: 2, generation: 1 },
        snapshot(second),
        now
    );
    const third = push(live, 3);
    const promote = () =>
        changeGame(
            third,
            { action: "promote", id: initial.id, revision: 3, generation: 3 },
            snapshot(third),
            now
        );
    expect(versionList(third).rows[0].missingFeatures).toEqual([
        "commerce",
        "moments",
    ]);
    expect(promote).toThrow(/commerce, moments/);
    third.versions!.rows[0].hostFeatures = ["moments"];
    expect(promote).toThrow(/commerce/);
    third.versions!.rows[0].hostFeatures = ["commerce", "moments"];
    expect(promote().current).toBe(asset(3).release);
});
