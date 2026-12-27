import React, { useLayoutEffect, useRef, useState } from "react";
import { useCyberTranslation } from "@components/context/I18nContext";
import { bendGlass } from "@features/content-host/clearGlass";
import ExperienceIcon from "@features/content-host/ExperienceIcon";
import { PadGlyph, usePadInHand } from "@features/controller/PadGlyph";
import Icon, { isIcon } from "@features/landing-carousel/components/Icon";
import SummerIcon from "@features/landing-carousel/components/SummerIcon";
import { startScreen } from "@styles/tokens/startScreen";
import { glide } from "./glide";
import type { StartPage, StartTool } from "./startActions";
import { Tools } from "./startStyles";

/** What the row keeps from the chat at its left. */
const ROOM = 16;

/**
 * The bottom row, in the middle, on the line of the chat: the people here
 * and everything else the place can do. What is pinned has a ring.
 */
export default function StartTools({
    tools,
    open,
}: {
    tools: readonly StartTool[];
    /** The page on the right, whose tool stays highlighted. */
    open: StartPage | null;
}) {
    const { t } = useCyberTranslation();
    const family = usePadInHand();
    const row = useRef<HTMLElement>(null);
    const [tight, setTight] = useState(false);
    useLayoutEffect(() => {
        const box = row.current.querySelector<HTMLElement>(".row");
        const stop = glide(box, ".tool");
        bendGlass(box.querySelector(".glide"));
        return stop;
    }, []);
    const says = tools.map(({ label }) => t(label)).join();
    // With every name written out: does it fit beside the chat?
    useLayoutEffect(() => {
        const footer = row.current;
        const strip = footer.firstElementChild as HTMLElement;
        const fit = () => {
            footer.removeAttribute("data-tight");
            const all = strip.getBoundingClientRect();
            const chat = footer.parentElement
                ?.querySelector("[data-chat-piece]")
                ?.getBoundingClientRect();
            // On a phone the row stands above the chat, not beside it.
            const beside = chat?.width && chat.top < all.bottom;
            const from = beside ? chat.right + ROOM : 0;
            const next = all.left < from || all.right > window.innerWidth;
            footer.toggleAttribute("data-tight", next);
            setTight(next);
            // Short lists fit on a single line. A translated label or an
            // extra game action may wrap and needs room above the chat.
            footer.parentElement?.style.setProperty(
                "--tools-height",
                `${strip.offsetHeight}px`
            );
        };
        fit();
        if (typeof ResizeObserver !== "function") return;
        const watch = new ResizeObserver(fit);
        watch.observe(footer);
        watch.observe(strip);
        return () => watch.disconnect();
    }, [says, !!family]);
    return (
        <Tools ref={row} data-zone="tools" data-tight={tight || undefined}>
            <div className="row">
                {tools.map((tool) => {
                    const { id, label, icon, keys, count, on, page } = tool;
                    return (
                        <button
                            key={id}
                            type="button"
                            className="tool"
                            data-tool={id}
                            data-pinned={tool.pinned || undefined}
                            data-open={(page && open === page) || undefined}
                            data-menu-pad={keys?.pad}
                            aria-keyshortcuts={keys?.keyboard}
                            role={on == null ? undefined : "switch"}
                            aria-checked={on}
                            aria-expanded={page ? open === page : undefined}
                            disabled={tool.disabled}
                            onClick={tool.run}
                        >
                            <span className="icon" aria-hidden="true">
                                {/* In hand, a controller's button for it. */}
                                {family && keys?.pad ? (
                                    <PadGlyph name={keys.pad} family={family} />
                                ) : icon === "summer" ? (
                                    <SummerIcon size={startScreen.tool.icon} />
                                ) : isIcon(icon) ? (
                                    <Icon
                                        name={icon}
                                        size={startScreen.tool.icon}
                                    />
                                ) : (
                                    <ExperienceIcon
                                        name={icon}
                                        size={startScreen.tool.icon - 2}
                                    />
                                )}
                            </span>
                            <span className="name">{t(label)}</span>
                            {count != null && <small>{count}</small>}
                        </button>
                    );
                })}
            </div>
        </Tools>
    );
}
