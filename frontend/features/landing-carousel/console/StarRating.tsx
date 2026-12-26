import { useCyberTranslation } from "@components/context/I18nContext";
import { baseTokens } from "@styles/tokens";

const star =
    "M12 2l3.1 6.4 7.1 1-5.1 5 1.2 7L12 18l-6.3 3.4 1.2-7-5.1-5 7.1-1Z";

/** A decorative star. Only a fractional star needs a second, clipped path. */
export function StarIcon({
    size = baseTokens.font.size.body,
    fill = 1,
}: {
    size?: number;
    fill?: number;
}) {
    return (
        <svg
            aria-hidden="true"
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
        >
            <path d={star} opacity={fill >= 1 ? 1 : 0.28} />
            {fill > 0 && fill < 1 && (
                <path d={star} clipPath={`inset(0 ${(1 - fill) * 100}% 0 0)`} />
            )}
        </svg>
    );
}

/** A read-only score. Announce the whole row as one image. */
export function StarRating({
    value,
    size,
    label,
}: {
    value: number;
    size?: number;
    label?: string;
}) {
    const { t, i18n } = useCyberTranslation();
    const score = Math.max(0, Math.min(5, value || 0));
    return (
        <span
            role="img"
            aria-label={
                label ??
                t("{value} out of 5 stars", {
                    value: score.toLocaleString(i18n, {
                        maximumFractionDigits: 1,
                    }),
                })
            }
            style={{ display: "inline-flex" }}
        >
            {[0, 1, 2, 3, 4].map((index) => (
                <StarIcon key={index} size={size} fill={score - index} />
            ))}
        </span>
    );
}
