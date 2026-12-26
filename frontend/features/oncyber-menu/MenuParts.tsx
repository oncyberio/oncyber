import React from "react";
import styled from "styled-components";
import Icon from "@features/landing-carousel/components/Icon";
import Shortcut from "@features/controller/Shortcut";
import { dockRow } from "@features/content-host/dockPanelStyles";
import { baseTokens as base, landingTokens as landing } from "@styles/tokens";

/**
 * The key and the button that press a row while it is on screen. The row
 * says them, draws them and answers them from this one place, so a label
 * can't name a shortcut that does nothing.
 */
export interface MenuKeys {
    keyboard?: string;
    pad?: string;
}

type Shared = {
    label: string;
    /** A few quiet words at the end of the row. */
    note?: React.ReactNode;
    keys?: MenuKeys;
    /** Goes on to another page of the menu. */
    leads?: boolean;
    /** "quiet" for what is beside the point, "notice" for news. */
    tone?: "quiet" | "notice";
    /** Finds the row again when its page is left. */
    name?: string;
};
type RowProps = Shared &
    Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "name">;
type LinkProps = Shared &
    Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "name">;

const shared = ({ keys, tone, name }: Shared) => ({
    "aria-keyshortcuts": keys?.keyboard,
    "data-menu-pad": keys?.pad,
    "data-menu-row": name,
    "data-tone": tone,
});

function Inside({ label, note, keys, leads }: Shared) {
    return (
        <>
            <span className="label">{label}</span>
            {note != null && note !== "" && (
                <span className="note">{note}</span>
            )}
            {keys && <Shortcut className="own" {...keys} />}
            {/* On a controller the row in focus shows what presses it. */}
            <Shortcut className="press" pad="menu-select" focused />
            {leads && (
                <Icon className="leads" name="chevron" size={16} aria-hidden />
            )}
        </>
    );
}

export const MenuAction = React.forwardRef<HTMLButtonElement, RowProps>(
    function MenuAction(
        { label, note, keys, leads, tone, name, ...button },
        ref
    ) {
        const said = { label, note, keys, leads, tone, name };
        return (
            <Row ref={ref} type="button" {...shared(said)} {...button}>
                <Inside {...said} />
            </Row>
        );
    }
);

/** The same row, for somewhere with an address of its own. */
export function MenuLink({
    label,
    note,
    keys,
    leads,
    tone,
    name,
    ...link
}: LinkProps) {
    const said = { label, note, keys, leads, tone, name };
    return (
        <Row as="a" {...shared(said)} {...(link as object)}>
            <Inside {...said} />
        </Row>
    );
}

/** Some rows or people under one small heading. */
export function MenuSection({
    title,
    children,
}: {
    title: string;
    children: React.ReactNode;
}) {
    const id = React.useId();
    return (
        <Section aria-labelledby={id}>
            <h3 id={id}>{title}</h3>
            {children}
        </Section>
    );
}

const Row = styled.button`
    ${dockRow}
    min-height: 48px;
    padding: 8px 12px;
    color: inherit;
    font: inherit;
    font-weight: ${base.font.weight.medium};
    text-decoration: none;
    cursor: pointer;
    .label {
        flex: 1;
        min-width: 0;
        overflow-wrap: anywhere;
    }
    .note {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        color: ${base.color.secondary};
        font-size: ${base.font.size.sm}px;
        font-weight: ${base.font.weight.regular};
        text-align: right;
    }
    /* A chevron for a finger or a mouse; the shortcut stands in its place. */
    .leads {
        flex: none;
        transform: rotate(-90deg);
        opacity: 0.64;
    }
    .own ~ .leads {
        display: none;
    }
    .own {
        color: ${base.color.secondary};
    }
    &:focus-visible :is(.note, .own),
    html[data-input="gamepad"] &:focus :is(.note, .own) {
        color: inherit;
    }
    /* On a controller, A presses the row in focus: that, not its own button. */
    html[data-input="gamepad"] &:focus .own[data-shortcut="pad"] {
        display: none;
    }
    &[data-tone="quiet"] {
        min-height: 40px;
        color: ${base.color.secondary};
        font-size: ${base.font.size.md}px;
        font-weight: ${base.font.weight.regular};
    }
    &[data-tone="notice"] {
        margin-bottom: 4px;
        border: 1px solid ${landing.color.lineStrong};
        border-radius: ${base.radius.card}px;
    }
    @media (max-width: 680px), (pointer: coarse) {
        &[data-tone="quiet"] {
            min-height: 44px;
        }
    }
`;

const Section = styled.section`
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px solid ${base.color.line.subtle};
    &:first-child {
        margin-top: 0;
        padding-top: 0;
        border-top: 0;
    }
    > h3 {
        margin: 0;
        padding: 2px 12px 4px;
        color: ${base.color.muted};
        font: ${base.font.weight.regular} ${base.font.size.micro}px / 1.5
            ${base.font.mono};
        letter-spacing: 0.02em;
    }
`;

/** People, one to a line: their picture, their name, how they are. */
export const People = styled.ul`
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
    li {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 44px;
        padding: 0 12px;
    }
    li[data-away] > :not(button) {
        opacity: 0.55;
    }
    .who {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .who small {
        display: block;
        overflow: hidden;
        text-overflow: ellipsis;
        line-height: 16px;
    }
    small {
        color: ${base.color.secondary};
        font-size: ${base.font.size.sm}px;
    }
    button {
        ${dockRow}
        width: auto;
        flex: none;
        min-height: 36px;
        padding: 0 10px;
        font: inherit;
        font-size: ${base.font.size.sm}px;
        cursor: pointer;
    }
    button:not(:focus-visible) {
        color: ${base.color.secondary};
    }
    @media (max-width: 680px), (pointer: coarse) {
        button {
            min-height: 44px;
        }
    }
`;

/** A sentence between rows. */
export const Words = styled.p`
    margin: 0;
    padding: 2px 12px 8px;
    color: ${base.color.secondary};
    font-size: ${base.font.size.md}px;
    line-height: 20px;
`;
