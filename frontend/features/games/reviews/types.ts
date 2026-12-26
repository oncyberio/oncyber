export type RatingSummary = {
    average: number;
    count: number;
    /** Review counts ordered from one to five stars. */
    distribution: number[];
};
export type ReviewAuthor = { name: string; avatar?: string };
export type ReviewComment = {
    id: string;
    author: ReviewAuthor;
    createdAt: number;
    body: string;
    mine: boolean;
};
export type GameReview = ReviewComment & {
    stars: number;
    helpful: number;
    voted: boolean;
    comments: ReviewComment[];
    updatedAt: number;
};
export type ReviewOrder = "recent" | "helpful";
export type ReviewsPage = {
    summary: RatingSummary;
    reviews: GameReview[];
    own: GameReview | null;
    canWrite: boolean;
    next?: string;
};
export type ReviewAction =
    | { action: "save"; stars: number; body: string }
    | { action: "delete" }
    | { action: "helpful"; reviewId: string; value: boolean }
    | { action: "comment"; reviewId: string; body: string }
    | { action: "removeComment"; reviewId: string; commentId: string };

export const REVIEW_MAX = 1200;
export const COMMENT_MAX = 500;
export const COMMENT_LIMIT = 50;
