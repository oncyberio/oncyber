import { AutoPaySwitch } from "./AutoPay";
import { budgetText, drinks, remainingText } from "./display";
import { CAP, type Grant } from "./terms";
import { UNTIL_REMOVED } from "./visitFunds";

export function ActiveLimit({
    grant,
    paused,
    locked,
    onPause,
    onRemove,
    park,
}: {
    grant: Pick<Grant, "cap" | "remaining" | "expires" | "remembered">;
    paused: boolean;
    locked: boolean;
    park?: boolean;
    onPause: (paused: boolean) => void;
    onRemove: () => void;
}) {
    const cap = grant.cap ?? CAP;
    const count = !park && cap < 1_000_000n && drinks(grant.remaining);
    const end =
        grant.expires === UNTIL_REMOVED ? null : new Date(grant.expires * 1000);
    const until = end?.toLocaleString(undefined, {
        ...(grant.remembered
            ? ({ month: "short", day: "numeric" } as const)
            : {}),
        hour: "numeric",
        minute: "2-digit",
    });
    return (
        <div className="limit">
            <AutoPaySwitch
                managing
                checked={!paused}
                disabled={locked}
                onChange={(enabled) => onPause(!enabled)}
            />
            <div className="meter" aria-hidden="true">
                <span
                    style={{
                        width:
                            (Number(grant.remaining) / Number(cap)) * 100 + "%",
                    }}
                />
            </div>
            <p id="budget-left">
                {paused && "Paused · "}
                {remainingText(grant.remaining)} of {budgetText(cap)} left
                {count && " · " + count + " with fees"}
                <br />
                {end ? (
                    <>
                        {grant.remembered
                            ? "On this browser until "
                            : "Until you leave or "}
                        <time dateTime={end.toISOString()}>{until}</time>.
                    </>
                ) : (
                    "Valid until spent or removed."
                )}
            </p>
            <button className="link" disabled={locked} onClick={onRemove}>
                Remove allowance
            </button>
        </div>
    );
}
