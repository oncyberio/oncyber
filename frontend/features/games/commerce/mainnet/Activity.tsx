import { useEffect, useState, type ReactNode } from "react";
import styled from "styled-components";
import Icon from "@features/landing-carousel/components/Icon";
import { baseTokens as base } from "@styles/tokens";
import { activityChanged, readActivity, type ActivityEntry } from "./history";
import { amount, hash } from "./terms";

const labels = {
    lemonade: "Cold lemonade",
    photo: "Photo",
    cashout: "Cash out",
    sweep: "Auto cash-out",
};

const Feed = styled.details`
    a.line {
        font-size: ${base.font.size.body}px;
        border-top: 1px solid var(--oc-line);
    }
    a.line:hover {
        background: var(--oc-surface);
    }
    a.line > span:first-child {
        flex-direction: column;
        align-items: flex-start;
        gap: 2px;
    }
    a.line > span:last-child {
        margin-inline-start: auto;
        max-width: 100%;
    }
    time {
        color: var(--oc-secondary);
        font-size: ${base.font.size.sm}px;
    }
`;

type Props = {
    account?: string;
    owner: string;
    lastTransfer?: ReactNode;
    receipt?: string;
};

export function Activity(props: Props) {
    const { account, owner, lastTransfer } = props;
    if (!account || !owner) return <>{lastTransfer}</>;
    // Never render the previous account's rows while loading a new scope.
    return <Receipts key={JSON.stringify([account, owner])} {...props} />;
}

function Receipts({ account, owner, lastTransfer, receipt }: Props) {
    const [rows, setRows] = useState<ActivityEntry[]>();
    useEffect(() => {
        let revision = 0;
        const refresh = () => {
            const request = ++revision;
            void readActivity(account, owner).then((next) => {
                if (request === revision) setRows(next);
            });
        };
        const changed = (event: StorageEvent) => {
            if (!event.key || event.key.startsWith(activityChanged)) refresh();
        };
        window.addEventListener(activityChanged, refresh);
        window.addEventListener("storage", changed);
        refresh();
        return () => {
            revision++;
            window.removeEventListener(activityChanged, refresh);
            window.removeEventListener("storage", changed);
        };
    }, [account, owner]);
    if (!rows) return null;
    if (!rows.length)
        return (
            <>
                {lastTransfer}
                {hash(receipt) && (
                    <a
                        className="line"
                        href={"https://explore.tempo.xyz/tx/" + receipt}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        View transaction
                        <Icon name="arrow" size={16} />
                    </a>
                )}
            </>
        );
    const today = new Date();
    return (
        <Feed>
            <summary className="line">
                Activity
                <span className="suffix">
                    On this device <Icon name="chevron" size={16} />
                </span>
            </summary>
            {rows.map(({ at, category, units, transaction }) => {
                const date = new Date(at);
                const sameDay = today.toDateString() === date.toDateString();
                const time = date.toLocaleString(undefined, {
                    hour: "numeric",
                    minute: "2-digit",
                    ...(sameDay ? {} : { month: "short", day: "numeric" }),
                    ...(date.getFullYear() !== today.getFullYear()
                        ? { year: "numeric" }
                        : {}),
                });
                return (
                    <a
                        key={transaction}
                        className="line"
                        href={"https://explore.tempo.xyz/tx/" + transaction}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="View transaction on Tempo Explorer"
                    >
                        <span>
                            {labels[category]}
                            <time dateTime={date.toISOString()}>{time}</time>
                        </span>
                        <span>
                            <bdi>{amount(BigInt(units))}</bdi>
                            <Icon name="arrow" size={15} />
                        </span>
                    </a>
                );
            })}
        </Feed>
    );
}
