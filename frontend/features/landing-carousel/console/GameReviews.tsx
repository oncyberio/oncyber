import { useId, useRef, useState } from "react";
import { useCyberTranslation } from "@components/context/I18nContext";
import { useIsoLayoutEffect } from "@components/hooks/useIsoLayoutEffect";
import {
    COMMENT_LIMIT,
    COMMENT_MAX,
    REVIEW_MAX,
    type GameReview,
    type RatingSummary,
    type ReviewComment,
} from "@features/games/reviews/types";
import { useGameReviews } from "@features/games/reviews/useGameReviews";
import { ActionButton } from "@styles/brand";
import Icon from "../components/Icon";
import { StarIcon, StarRating } from "./StarRating";
import { Reviews } from "./GameReviewStyles";

type Props = {
    game: string;
    onSummary: (summary: RatingSummary) => void;
    signIn: () => void;
};
type Actions = Pick<ReturnType<typeof useGameReviews>, "submit" | "saving">;

function Breakdown({ summary }: { summary: RatingSummary }) {
    const { t, i18n } = useCyberTranslation();
    const { average, count, distribution } = summary;
    return (
        <div className="review-breakdown">
            <div className="review-average">
                <strong aria-hidden="true">
                    {average.toLocaleString(i18n, {
                        minimumFractionDigits: 1,
                        maximumFractionDigits: 1,
                    })}
                </strong>
                <StarRating value={average} size={18} />
                {t(count === 1 ? "1 review" : "{count} reviews", {
                    count: count.toLocaleString(i18n),
                })}
            </div>
            <div className="review-histogram">
                {[5, 4, 3, 2, 1].map((stars) => {
                    const total = distribution[stars - 1];
                    return (
                        <div
                            key={stars}
                            role="group"
                            aria-label={t("{value} out of 5 stars", {
                                value: stars,
                            })}
                        >
                            <span aria-hidden="true">{stars}</span>
                            <StarIcon size={11} />
                            <span className="review-track">
                                <span
                                    style={{
                                        width: `${(total / count) * 100}%`,
                                    }}
                                />
                            </span>
                            <span>{total.toLocaleString(i18n)}</span>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

function Picker({
    value,
    change,
    disabled,
}: {
    value: number;
    change: (value: number) => void;
    disabled: boolean;
}) {
    const { t } = useCyberTranslation();
    const [preview, setPreview] = useState<number>();
    return (
        <div className="review-picker">
            {t("Your rating")}
            <div
                role="radiogroup"
                aria-label={t("Your rating")}
                onPointerLeave={() => setPreview(undefined)}
            >
                {[1, 2, 3, 4, 5].map((stars) => (
                    <button
                        type="button"
                        className="plain"
                        key={stars}
                        role="radio"
                        aria-checked={value === stars}
                        aria-label={t("{value} out of 5 stars", {
                            value: stars,
                        })}
                        tabIndex={value === stars ? 0 : -1}
                        autoFocus={value === stars}
                        disabled={disabled}
                        onPointerEnter={(e) => {
                            if (e.pointerType === "mouse") setPreview(stars);
                        }}
                        onClick={() => {
                            setPreview(undefined);
                            change(stars);
                        }}
                        onKeyDown={(e) => {
                            const next = {
                                ArrowRight: stars === 5 ? 1 : stars + 1,
                                ArrowUp: stars === 5 ? 1 : stars + 1,
                                ArrowLeft: stars === 1 ? 5 : stars - 1,
                                ArrowDown: stars === 1 ? 5 : stars - 1,
                                Home: 1,
                                End: 5,
                            }[e.key];
                            if (!next) return;
                            e.preventDefault();
                            setPreview(undefined);
                            change(next);
                            e.currentTarget.parentElement
                                .querySelectorAll("button")
                                [next - 1].focus();
                        }}
                    >
                        <StarIcon
                            size={26}
                            fill={stars <= (preview ?? value) ? 1 : 0}
                        />
                    </button>
                ))}
            </div>
        </div>
    );
}

function Composer({
    actions,
    own,
    replyTo,
    close,
}: {
    actions: Actions;
    own?: GameReview;
    replyTo?: string;
    close: (posted: boolean) => void;
}) {
    const { t } = useCyberTranslation();
    // This initial choice belongs to a draft, never to the public score.
    const [stars, setStars] = useState(own?.stars ?? 5);
    const [body, setBody] = useState(own?.body ?? "");
    const limit = replyTo ? COMMENT_MAX : REVIEW_MAX;
    const label = replyTo
        ? "Write a reply"
        : "Share your experience (optional)";
    const text = body.trim();
    const { saving, submit } = actions;
    const unchanged = own && own.stars === stars && own.body === text;
    return (
        <form
            className="review-composer"
            onKeyDown={(e) => {
                if (e.key !== "Escape") return;
                e.stopPropagation();
                if (e.nativeEvent.isComposing) return;
                e.preventDefault();
                if (!saving) close(false);
            }}
            onSubmit={async (e) => {
                e.preventDefault();
                if (saving || unchanged || (replyTo && !text)) return;
                const posted = await submit(
                    replyTo
                        ? { action: "comment", reviewId: replyTo, body: text }
                        : { action: "save", stars, body: text }
                );
                if (posted) close(true);
            }}
        >
            {!replyTo && (
                <Picker value={stars} change={setStars} disabled={saving} />
            )}
            <textarea
                autoFocus={!!replyTo}
                rows={replyTo ? 2 : 3}
                aria-label={t(label)}
                placeholder={t(label)}
                dir="auto"
                readOnly={saving}
                maxLength={limit}
                value={body}
                onChange={(e) => setBody(e.target.value)}
            />
            <div className="review-actions">
                <span>
                    {body.length} / {limit}
                </span>
                <button
                    type="button"
                    className="plain"
                    disabled={saving}
                    onClick={() => close(false)}
                >
                    {t("Cancel")}
                </button>
                <ActionButton
                    type="submit"
                    $shape="pill"
                    $variant="white"
                    disabled={saving || unchanged || (!!replyTo && !text)}
                >
                    {t(
                        replyTo
                            ? "Post reply"
                            : own
                            ? "Save changes"
                            : "Post review"
                    )}
                </ActionButton>
            </div>
        </form>
    );
}

function Post({ entry }: { entry: GameReview | ReviewComment }) {
    const { t, i18n } = useCyberTranslation();
    const { author, createdAt, mine, body } = entry;
    const edited = "updatedAt" in entry && entry.updatedAt > createdAt;
    const date = new Date(edited ? entry.updatedAt : createdAt);
    const when = date.toLocaleDateString(i18n, { dateStyle: "medium" });
    return (
        <>
            <div className="review-byline">
                <span className="review-portrait" aria-hidden="true">
                    <Icon name="user" size={16} />
                    {author.avatar && (
                        <img
                            key={author.avatar}
                            src={author.avatar}
                            alt=""
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                                e.currentTarget.hidden = true;
                            }}
                        />
                    )}
                </span>
                <div>
                    <div className="review-name">
                        <bdi>{author.name}</bdi>
                        {mine && <span>{t("You")}</span>}
                    </div>
                    <time dateTime={date.toISOString()}>
                        {edited ? t("Edited {date}", { date: when }) : when}
                    </time>
                </div>
                {"stars" in entry && (
                    <StarRating value={entry.stars} size={16} />
                )}
            </div>
            {body && (
                <div className="review-text" dir="auto">
                    {body}
                </div>
            )}
        </>
    );
}

function Remove({
    reply,
    saving,
    remove,
}: {
    reply?: boolean;
    saving: boolean;
    remove: () => void;
}) {
    const { t } = useCyberTranslation();
    const [confirm, setConfirm] = useState(false);
    const trigger = useRef<HTMLButtonElement>(null);
    return (
        <div
            className="review-remove"
            onKeyDown={(e) => {
                if (!confirm || e.key !== "Escape") return;
                e.preventDefault();
                e.stopPropagation();
                setConfirm(false);
                trigger.current?.focus();
            }}
        >
            {confirm && (
                <span>
                    {t(
                        reply
                            ? "Delete this reply?"
                            : "Delete this review and its replies?"
                    )}
                </span>
            )}
            <button
                type="button"
                className="plain"
                ref={trigger}
                disabled={saving}
                aria-label={
                    confirm
                        ? undefined
                        : t(reply ? "Delete reply" : "Delete review")
                }
                onClick={() => setConfirm(!confirm)}
            >
                {t(confirm ? "Cancel" : "Delete")}
            </button>
            {confirm && (
                <button
                    type="button"
                    className="plain confirm-remove"
                    disabled={saving}
                    onClick={remove}
                >
                    {t("Delete")}
                </button>
            )}
        </div>
    );
}

function Review({
    review,
    actions,
    canWrite,
    signIn,
    afterDelete,
}: {
    review: GameReview;
    actions: Actions;
    canWrite: boolean;
    signIn: () => void;
    afterDelete?: () => void;
}) {
    const { t, i18n } = useCyberTranslation();
    const [expanded, setExpanded] = useState(false);
    const [replying, setReplying] = useState(false);
    const thread = useRef<HTMLButtonElement>(null);
    const reply = useRef<HTMLButtonElement>(null);
    const { comments, helpful, voted, mine, id } = review;
    const { saving, submit } = actions;
    const count = comments.length;
    async function removeReply(commentId: string) {
        if (
            await submit({ action: "removeComment", reviewId: id, commentId })
        ) {
            (count === 1 ? reply : thread).current?.focus();
        }
    }
    const votes = (
        <>
            <Icon name={voted ? "check" : "up"} size={15} />
            {t("Helpful")} {helpful > 0 && helpful.toLocaleString(i18n)}
        </>
    );
    return (
        <article className="player-review">
            <Post entry={review} />
            <div className="review-actions">
                {mine ? (
                    helpful > 0 && <span>{votes}</span>
                ) : (
                    <button
                        className="plain"
                        type="button"
                        aria-pressed={voted}
                        aria-disabled={saving}
                        title={
                            canWrite
                                ? undefined
                                : t("Sign in to mark as helpful")
                        }
                        onClick={() =>
                            !saving &&
                            (canWrite
                                ? submit({
                                      action: "helpful",
                                      reviewId: id,
                                      value: !voted,
                                  })
                                : signIn())
                        }
                    >
                        {votes}
                    </button>
                )}
                {count > 0 && (
                    <button
                        className="plain thread-toggle"
                        type="button"
                        aria-expanded={expanded}
                        ref={thread}
                        onClick={() => setExpanded(!expanded)}
                    >
                        {t(count === 1 ? "1 reply" : "{count} replies", {
                            count,
                        })}
                        <Icon name="chevron" size={14} />
                    </button>
                )}
                {count < COMMENT_LIMIT && (
                    <button
                        className="plain"
                        type="button"
                        ref={reply}
                        aria-expanded={canWrite ? replying : undefined}
                        title={canWrite ? undefined : t("Sign in to reply")}
                        onClick={() =>
                            canWrite ? setReplying(!replying) : signIn()
                        }
                    >
                        <Icon name="chat" size={16} />
                        {t("Reply")}
                    </button>
                )}
                {mine && (
                    <Remove
                        saving={saving}
                        remove={async () => {
                            if (await submit({ action: "delete" }))
                                afterDelete?.();
                        }}
                    />
                )}
            </div>
            {replying && (
                <Composer
                    actions={actions}
                    replyTo={id}
                    close={(posted) => {
                        setReplying(false);
                        if (posted) setExpanded(true);
                        const full = posted && count === COMMENT_LIMIT - 1;
                        (full ? thread : reply).current?.focus();
                    }}
                />
            )}
            {expanded && count > 0 && (
                <div className="review-thread">
                    {comments.map((entry) => (
                        <div key={entry.id}>
                            <Post entry={entry} />
                            {entry.mine && (
                                <Remove
                                    reply
                                    saving={saving}
                                    remove={() => removeReply(entry.id)}
                                />
                            )}
                        </div>
                    ))}
                    {count >= COMMENT_LIMIT && (
                        <span>{t("Reply limit reached.")}</span>
                    )}
                </div>
            )}
        </article>
    );
}

const errors = {
    load: "Couldn’t load reviews.",
    save: "Couldn’t save your changes. Try again.",
    auth: "Sign in to continue",
    limit: "Please wait before trying again.",
    conflict: "This review has changed. Reload reviews.",
    more: "Couldn’t load more reviews.",
    refresh: "Couldn’t refresh reviews.",
};

export function GameReviews({ game, onSummary, signIn }: Props) {
    const { t } = useCyberTranslation();
    const { page, loading, error, retry, sort, setSort, more, saving, submit } =
        useGameReviews(game, onSummary);
    const [editing, setEditing] = useState(false);
    const title = useId();
    const opener = useRef<HTMLButtonElement>(null);
    const restoreFocus = useRef(false);
    const actions = { saving: saving || loading, submit };
    const { own, summary, canWrite, next } = page ?? {};
    const composing = editing && canWrite;
    useIsoLayoutEffect(() => {
        if (!editing && restoreFocus.current) {
            opener.current?.focus();
            restoreFocus.current = false;
        }
    }, [editing]);
    return (
        <Reviews aria-labelledby={title} data-game-reviews="">
            <div className="review-heading">
                <h3 id={title}>{t("Player reviews")}</h3>
                {page && !composing && (
                    <ActionButton
                        ref={opener}
                        $shape="pill"
                        onClick={() => (canWrite ? setEditing(true) : signIn())}
                    >
                        <Icon name={canWrite ? "edit" : "signin"} size={16} />
                        {t(
                            !canWrite
                                ? "Sign in to review"
                                : own
                                ? "Edit review"
                                : "Write a review"
                        )}
                    </ActionButton>
                )}
            </div>
            {page && (
                <>
                    {summary.count > 0 ? (
                        <Breakdown summary={summary} />
                    ) : (
                        !composing && (
                            <div role="status">
                                <StarRating
                                    value={5}
                                    size={18}
                                    label={t("Starts at 5 out of 5 stars")}
                                />
                                {t("No reviews yet.")}
                            </div>
                        )
                    )}
                    {composing ? (
                        <Composer
                            key={game}
                            own={own}
                            actions={actions}
                            close={() => {
                                restoreFocus.current = true;
                                setEditing(false);
                            }}
                        />
                    ) : (
                        own && (
                            <Review
                                review={own}
                                actions={actions}
                                canWrite={canWrite}
                                signIn={signIn}
                                afterDelete={() => opener.current?.focus()}
                            />
                        )
                    )}
                    {summary.count - Number(!!own) > 1 && (
                        <div
                            className="review-sort"
                            role="group"
                            aria-label={t("Sort reviews")}
                        >
                            {(["helpful", "recent"] as const).map((order) => (
                                <button
                                    type="button"
                                    className="plain"
                                    key={order}
                                    aria-pressed={order === sort}
                                    onClick={() =>
                                        !actions.saving && setSort(order)
                                    }
                                    aria-disabled={actions.saving}
                                >
                                    {t(
                                        order === "helpful"
                                            ? "Most helpful"
                                            : "Newest"
                                    )}
                                </button>
                            ))}
                        </div>
                    )}
                    {page.reviews
                        .filter((review) => review.id !== own?.id)
                        .map((review) => (
                            <Review
                                key={review.id}
                                review={review}
                                actions={actions}
                                canWrite={canWrite}
                                signIn={signIn}
                            />
                        ))}
                    {next && error !== "more" && (
                        <ActionButton
                            $shape="pill"
                            disabled={loading || saving}
                            onClick={more}
                        >
                            {t(loading ? "Loading…" : "Load more")}
                        </ActionButton>
                    )}
                </>
            )}
            {!page && loading && <div role="status">{t("Loading…")}</div>}
            {error && (
                <div role="alert">
                    {t(errors[error])}
                    {error === "auth" ? (
                        <button
                            type="button"
                            className="plain"
                            onClick={signIn}
                        >
                            {t("Sign in")}
                        </button>
                    ) : (
                        (error === "load" ||
                            error === "more" ||
                            error === "refresh" ||
                            error === "conflict") && (
                            <button
                                type="button"
                                className="plain"
                                onClick={retry}
                            >
                                {t("Try again")}
                            </button>
                        )
                    )}
                </div>
            )}
        </Reviews>
    );
}
