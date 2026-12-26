import { createHash, randomBytes } from "crypto";
import { ApiHttpError } from "@utils/apiAccount";
import { db, fire } from "@utils/firebaseAdmin";
import {
    COMMENT_LIMIT,
    type GameReview,
    type RatingSummary,
    type ReviewAction,
    type ReviewAuthor,
    type ReviewComment,
    type ReviewOrder,
    type ReviewsPage,
} from "./types";

/**
 * Server-only Firestore data. A game's document holds five rating counts.
 * Its authors/<account> points to a single entries/<id> thread, including
 * its bounded replies. Deleting and posting again creates a new thread,
 * so a stale reply or vote can never attach to the replacement.
 */
type Writer = { key: string; author: ReviewAuthor };
type Comment = Omit<ReviewComment, "mine"> & { owner: string };
type Entry = Comment &
    Pick<GameReview, "stars" | "helpful" | "updatedAt"> & {
        comments: Comment[];
    };

const gameDoc = (game: string) => db.collection("gameReviews").doc(game);
const pageSize = 8;
const randomId = () => randomBytes(10).toString("hex");

export function reviewer(account: FirebaseFirestore.DocumentSnapshot): Writer {
    const { username, avatar } = account.data();
    const label =
        typeof username === "string" ? username.trim().replace(/^@+/, "") : "";
    const author: ReviewAuthor = {
        name:
            /^[\p{L}\p{N}_ .-]{1,48}$/u.test(label) &&
            !/^0x[a-f0-9]{40}$/i.test(label)
                ? label
                : "Player",
    };
    if (typeof avatar === "string" && avatar.length <= 1024) {
        try {
            const url = new URL(avatar);
            if (
                url.protocol === "https:" &&
                !url.username &&
                !url.password &&
                url.href.length <= 1024
            )
                author.avatar = url.href;
        } catch {
            // The portrait is optional.
        }
    }
    // Linked logins resolve to the same account document. Never serialize
    // its id or use an address as a display name.
    const key = createHash("sha256")
        .update(account.id)
        .digest("hex")
        .slice(0, 32);
    return { key, author };
}

function summary(snap: FirebaseFirestore.DocumentSnapshot): RatingSummary {
    const distribution: number[] = snap.data()?.distribution ?? [0, 0, 0, 0, 0];
    const count = distribution.reduce((n, value) => n + value, 0);
    const total = distribution.reduce((n, value, i) => n + value * (i + 1), 0);
    return { distribution, count, average: count ? total / count : 0 };
}

export async function readRatings(games: readonly string[]) {
    const snaps = await db.getAll(...games.map(gameDoc));
    return Object.fromEntries(snaps.map((snap) => [snap.id, summary(snap)]));
}

// Only the viewer's bucket is needed for "voted". The first byte gives
// at most 256 buckets, so even a popular thread can be removed in one
// transaction. No voter list is copied into a public review.
const bucket = (entry: FirebaseFirestore.DocumentReference, key: string) =>
    entry.collection("votes").doc(key.slice(0, 2));
const voters = (snap: FirebaseFirestore.DocumentSnapshot): string[] =>
    snap.data()?.voters ?? [];

function present(
    entry: Entry,
    key: string | undefined,
    voted: boolean
): GameReview {
    const show = ({ id, author, createdAt, body, owner }: Comment) => ({
        id,
        author,
        createdAt,
        body,
        mine: !!key && owner === key,
    });
    return {
        ...show(entry),
        stars: entry.stars,
        updatedAt: entry.updatedAt,
        helpful: entry.helpful,
        voted,
        comments: entry.comments.map(show),
    };
}

export async function readReviews(
    game: string,
    key: string | undefined,
    sort: ReviewOrder,
    cursor?: string
): Promise<ReviewsPage> {
    const root = gameDoc(game);
    const entries = root.collection("entries");
    // Firestore rejects a descending scan of document ids alone. Both
    // single-field indexes include the id as a same-direction tiebreaker.
    // The id includes createdAt, so the cursor survives deletion of the row.
    const helpful = sort === "helpful";
    let query = entries
        .orderBy(helpful ? "helpful" : "createdAt", "desc")
        .orderBy(fire.FieldPath.documentId(), "desc")
        .limit(pageSize + 1);
    if (cursor) {
        const [value, id] = helpful
            ? cursor.split(":")
            : [cursor.split("-")[0], cursor];
        query = query.startAfter(Number(value), id);
    }

    return db.runTransaction(
        async (tx) => {
            const [stats, page, pointer] = await Promise.all([
                tx.get(root),
                tx.get(query),
                key ? tx.get(root.collection("authors").doc(key)) : null,
            ]);
            const rows = page.docs
                .slice(0, pageSize)
                .map((doc) => doc.data() as Entry);
            const ownId = pointer?.data()?.id;
            const own =
                ownId &&
                (rows.find((row) => row.id === ownId) ??
                    ((await tx.get(entries.doc(ownId))).data() as Entry));
            const others = rows.filter(
                (row) => row.helpful > 0 && row.owner !== key
            );
            const voted = new Set<string>();
            if (key && others.length) {
                const ballots = await tx.getAll(
                    ...others.map((row) => bucket(entries.doc(row.id), key))
                );
                ballots.forEach((ballot, i) => {
                    if (voters(ballot).includes(key)) voted.add(others[i].id);
                });
            }
            const result: ReviewsPage = {
                summary: summary(stats),
                reviews: rows.map((row) =>
                    present(row, key, voted.has(row.id))
                ),
                own: own ? present(own, key, false) : null,
                canWrite: !!key,
            };
            if (page.docs.length > pageSize) {
                const last = rows[pageSize - 1];
                result.next = helpful ? last.helpful + ":" + last.id : last.id;
            }
            return result;
        },
        { readOnly: true }
    );
}

function quota(
    snap: FirebaseFirestore.DocumentSnapshot,
    now: number,
    reply: boolean
) {
    const prior = snap.data();
    const recent = (times: number[] = []) =>
        times.filter((t) => now - t < 60_000);
    const writes = recent(prior?.writes);
    const replies = recent(prior?.replies);
    if (writes.length >= 30 || (reply && replies.length >= 6))
        throw new ApiHttpError(429, {
            error: "Please wait a minute and try again.",
        });
    writes.push(now);
    if (reply) replies.push(now);
    return { writes, replies };
}

export async function writeReview(
    game: string,
    writer: Writer,
    action: ReviewAction
) {
    const { key, author } = writer;
    const root = gameDoc(game);
    const entries = root.collection("entries");
    const limit = db.collection("gameReviewLimits").doc(key);
    return db.runTransaction(async (tx) => {
        const history = await tx.get(limit);
        const now = Date.now();
        const budget = quota(history, now, action.action === "comment");
        if (action.action === "save" || action.action === "delete") {
            // Only the authenticated author's pointer can select this target.
            const pointer = root.collection("authors").doc(key);
            const [mine, stats] = await Promise.all([
                tx.get(pointer),
                tx.get(root),
            ]);
            const id =
                mine.data()?.id ??
                String(now).padStart(13, "0") + "-" + randomId();
            const ref = entries.doc(id);
            const old = mine.exists
                ? ((await tx.get(ref)).data() as Entry)
                : null;
            if (mine.exists && old?.owner !== key)
                throw new ApiHttpError(409, {
                    error: "Please reload your review.",
                });

            const distribution = [...summary(stats).distribution];
            if (old) distribution[old.stars - 1]--;
            if (action.action === "delete") {
                if (!old) return { ok: true };
                if (old.helpful) {
                    const votes = await tx.get(
                        ref.collection("votes").select().limit(256)
                    );
                    votes.docs.forEach((doc) => tx.delete(doc.ref));
                }
                tx.delete(ref);
                tx.delete(pointer);
            } else {
                distribution[action.stars - 1]++;
                const review: Entry = {
                    id,
                    owner: key,
                    author,
                    body: action.body,
                    stars: action.stars,
                    createdAt: old?.createdAt ?? now,
                    updatedAt: now,
                    helpful: old?.helpful ?? 0,
                    comments: old?.comments ?? [],
                };
                tx.set(ref, review);
                if (!old) tx.set(pointer, { id });
            }
            tx.set(root, { distribution });
            tx.set(limit, budget);
            return { ok: true };
        }

        const ref = entries.doc(action.reviewId);
        const votes = bucket(ref, key);
        const [stored, ballot] = await tx.getAll(ref, votes);
        if (!stored.exists)
            throw new ApiHttpError(404, {
                error: "This review has been removed.",
            });
        const entry = stored.data() as Entry;
        const list = voters(ballot);
        let voted = list.includes(key);
        if (action.action === "helpful") {
            if (entry.owner === key)
                throw new ApiHttpError(403, {
                    error: "You can only vote on another player’s review.",
                });
            if (voted === action.value)
                return { ok: true, review: present(entry, key, voted) };
            voted = action.value;
            const next = voted ? [...list, key] : list.filter((v) => v !== key);
            if (next.length) tx.set(votes, { voters: next });
            else tx.delete(votes);
            entry.helpful += voted ? 1 : -1;
        } else if (action.action === "comment") {
            if (entry.comments.length >= COMMENT_LIMIT)
                throw new ApiHttpError(409, {
                    error: "This review has reached its reply limit.",
                });
            if (
                entry.comments.some(
                    (c) => c.owner === key && c.body === action.body
                )
            )
                throw new ApiHttpError(409, {
                    error: "You already posted this reply.",
                });
            entry.comments = [
                ...entry.comments,
                {
                    owner: key,
                    author,
                    id: randomId(),
                    createdAt: now,
                    body: action.body,
                },
            ];
        } else {
            const target = entry.comments.find(
                (c) => c.id === action.commentId
            );
            if (!target)
                throw new ApiHttpError(404, {
                    error: "This reply has been removed.",
                });
            if (target.owner !== key)
                throw new ApiHttpError(403, {
                    error: "You can only remove your own replies.",
                });
            entry.comments = entry.comments.filter((c) => c !== target);
        }
        tx.set(ref, entry);
        tx.set(limit, budget);
        return { ok: true, review: present(entry, key, voted) };
    });
}
