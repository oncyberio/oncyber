import React from "react";
import styled, { css } from "styled-components";
import Icon from "@features/landing-carousel/components/Icon";
import Shortcut from "@features/controller/Shortcut";
import { baseTokens as base, landingTokens as landing } from "@styles/tokens";
import { startScreen as start } from "@styles/tokens/startScreen";
import type { MenuKeys } from "./startActions";

/**
 * The rows of a panel on the Start screen (Party, Friends, Controls,
 * Settings): plain words on the darkened world, hairlines between them, and
 * the one in focus filled white.
 */

const { console: home } = landing;

type Shared = {
    label: string;
    /** A few quiet words at the end of the row. */
    note?: React.ReactNode;
    keys?: MenuKeys;
    /** Goes on to another page of the menu. */
    leads?: boolean;
    /** "quiet" for what is beside the point. */
    tone?: "quiet";
    /** Finds the row again when its page is left. */
    name?: string;
};
type RowProps = Shared &
    Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "name">;

const shared = ({ keys, tone, name }: Shared) => ({
    "aria-keyshortcuts": keys?.keyboard,
    "data-menu-pad": keys?.pad,
    "data-menu-row": name,
    "data-tone": tone,
});

function Inside({
    label,
    note,
    keys,
    leads,
    turns,
}: Shared & { turns: boolean }) {
    return (
        <>
            <span className="label">{label}</span>
            {note != null && note !== "" && (
                <span className="note">{note}</span>
            )}
            {keys && <Shortcut className="own" {...keys} />}
            {turns && <span className="switch" aria-hidden="true" />}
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
            <Row
                ref={ref}
                type="button"
                data-fills=""
                {...shared(said)}
                {...button}
            >
                <Inside {...said} turns={button.role === "switch"} />
            </Row>
        );
    }
);

/** Some rows or people under one small heading. */
export function MenuSection({
    title,
    children,
}: {
    /** Left out where something above has said it already. */
    title?: string;
    children: React.ReactNode;
}) {
    const id = React.useId();
    return (
        <Section aria-labelledby={title ? id : undefined}>
            {title && <h3 id={id}>{title}</h3>}
            {children}
        </Section>
    );
}

/** What fills white in a panel, for ./glide. */
export const FILLS = "[data-fills], ul button";
/* What is chosen fills white and reaches out past its words. */
const white = css`
    background: ${base.color.white};
    /* The panel's own white is on its way there. */
    [data-glides] & {
        background: none;
    }
    color: ${base.color.frame};
    border-color: transparent;
    & :is(small, .note, .own, .leads) {
        color: ${start.onWhite.quiet};
        opacity: 1;
    }
`;

const Row = styled.button`
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: var(--row, ${start.panel.row});
    margin: 0;
    padding: 8px ${start.panel.reach}px;
    border: 0;
    border-radius: ${base.radius.card}px;
    background: none;
    color: inherit;
    font: inherit;
    letter-spacing: inherit;
    text-align: left;
    text-decoration: none;
    cursor: pointer;
    outline: none;
    /* A hairline between two of them, never beside the white one. */
    position: relative;
    & + &::before {
        content: "";
        position: absolute;
        left: ${start.panel.reach}px;
        right: ${start.panel.reach}px;
        top: 0;
        height: 1px;
        background: ${base.color.line.subtle};
    }
    &:focus::before,
    &:focus + &::before {
        opacity: 0;
    }
    transition: color ${base.motion.fast}ms ease;
    &:is(:focus:where(:not([data-touch] *)), [data-chosen]) {
        ${white}
    }
    &[aria-disabled="true"] {
        opacity: 0.55;
        cursor: default;
    }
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
        color: ${home.secondary};
        font-size: 0.92em;
        text-align: right;
    }
    .leads {
        flex: none;
        transform: rotate(-90deg);
        opacity: 0.64;
    }
    .own {
        color: ${home.secondary};
    }
    .own ~ .leads {
        display: none;
    }
    /* On a controller, A presses the row in focus: that, not its own button. */
    html[data-input="gamepad"] &:focus .own[data-shortcut="pad"] {
        display: none;
    }
    &[data-tone="quiet"]:not(:focus) {
        color: ${home.secondary};
    }
    /* A switch says which way it is, in the shape every switch has. */
    .switch {
        position: relative;
        flex: none;
        width: 38px;
        height: 22px;
        border-radius: 99px;
        background: ${base.color.line.hover};
        transition: background-color ${base.motion.standard}ms ease;
        &::after {
            content: "";
            position: absolute;
            left: 3px;
            top: 3px;
            width: 16px;
            height: 16px;
            border-radius: 50%;
            background: ${base.color.white};
            transition: transform ${base.motion.standard}ms ${base.motion.ease};
        }
    }
    &[aria-checked="true"] .switch {
        background: ${base.color.white};
        &::after {
            background: ${base.color.frame};
            transform: translateX(16px);
        }
    }
    &:focus:where(:not([data-touch] *)) .switch {
        background: ${start.onWhite.edge};
    }
    &[aria-checked="true"]:focus:where(:not([data-touch] *)) .switch {
        background: ${base.color.frame};
        &::after {
            background: ${base.color.white};
        }
    }
`;

const Section = styled.section`
    margin-top: 18px;
    &:first-child {
        margin-top: 0;
    }
    > h3 {
        margin: 0;
        padding: 2px ${start.panel.reach}px 6px;
        color: ${home.secondary};
        font: inherit;
        font-size: 0.92em;
    }
`;

/** People, one to a line: their picture, their name, how they are. */
export const People = styled.ul`
    margin: 0;
    padding: 0;
    list-style: none;
    li {
        display: flex;
        align-items: center;
        gap: 12px;
        min-height: var(--row, ${start.panel.row});
        padding: 0 ${start.panel.reach}px;
    }
    li[data-away] > :not(button) {
        opacity: 0.55;
    }
    .mic {
        display: inline-flex;
        color: ${home.secondary};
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
    }
    small {
        color: ${home.secondary};
        font-size: 0.92em;
    }
    button {
        flex: none;
        min-height: 36px;
        margin: 0;
        padding: 0 14px;
        border: 1px solid ${base.color.line.hover};
        border-radius: 99px;
        background: none;
        color: ${home.detail};
        font: inherit;
        font-size: 0.92em;
        letter-spacing: inherit;
        cursor: pointer;
        outline: none;
        &[aria-disabled="true"] {
            opacity: 0.55;
            cursor: default;
        }
        transition: color ${base.motion.fast}ms ease;
        &:is(:focus:where(:not([data-touch] *)), [data-chosen]) {
            ${white}
        }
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
    padding: 6px ${start.panel.reach}px 12px;
    color: ${home.secondary};
    line-height: 1.4;
`;
