import React, { useSyncExternalStore } from "react";
import styled from "styled-components";
import { useCyberTranslation } from "@components/context/I18nContext";
import {
    controllerGameButtons,
    controllerGameControls,
    controllerWorldButtons,
    setControllerPanelOpen,
    setControllerRemapOpen,
    subscribeControllerSettings,
    type GameButtons,
} from "@features/controller/controllerStore";
import { PadGlyph } from "@features/controller/PadGlyph";
import { useShortcutDevice } from "@features/controller/Shortcut";
import { usePadConnected } from "@features/controller/usePadConnected";
import { landingTokens as landing } from "@styles/tokens";
import { startScreen as start } from "@styles/tokens/startScreen";
import type { ControlRow } from "../../../games/runtime/src/controls";
import { choiceOf, padChoices } from "../../../games/runtime/src/padLayout";
import { capsOf, controlsHere, noteText } from "./controlsHere";
import type { MenuPlace } from "./menuPlace";
import { MenuAction, MenuSection, Words } from "./MenuParts";

const none = () => null;

/** What the visitor's buttons are called now: "Classic". */
function layoutName({ map, layout }: GameButtons) {
    const choices = padChoices(map);
    const at = choiceOf(map, choices, layout);
    return at < 0 ? "Custom" : choices.length > 1 ? choices[at].label : "";
}

/**
 * What every key and button does here, for what the visitor has in their
 * hands: the game's own list as it says it, or how the lobby and spaces are
 * walked, then what works everywhere. With a controller, the way to change
 * its buttons.
 */
export default function ControlsPage({
    place,
    onLeave,
}: {
    place: MenuPlace | null;
    /** The menu gives way to a screen this opens. */
    onLeave(open: () => void): void;
}) {
    const { t } = useCyberTranslation();
    const device = useShortcutDevice();
    const connected = usePadConnected();
    const game = useSyncExternalStore(
        subscribeControllerSettings,
        controllerGameControls,
        none
    );
    const buttons = useSyncExternalStore(
        subscribeControllerSettings,
        controllerGameButtons,
        none
    );
    const world = useSyncExternalStore(
        subscribeControllerSettings,
        controllerWorldButtons,
        controllerWorldButtons
    );
    const groups = controlsHere(place, { game, buttons, world });
    const all = groups.flatMap(({ rows }) => rows);
    /** What does it, on this device; nothing where it can't be done. */
    const how = ({ keys, buttons: pad, touch, hold }: ControlRow) =>
        !device
            ? touch && [
                  <kbd key={touch}>
                      {t(touch === "stick" ? "Left thumb" : "Drag")}
                  </kbd>,
              ]
            : device === "keyboard"
            ? capsOf(keys).map((cap) => <kbd key={cap}>{t(cap)}</kbd>)
            : [
                  ...(hold && pad.length
                      ? [<small key="hold">{t("Hold")}</small>]
                      : []),
                  ...pad.map((name) => (
                      <PadGlyph key={name} name={name} family={device} exact />
                  )),
              ];
    const lists = groups
        .map((group) => ({
            ...group,
            rows: group.rows
                .map((one) => ({ ...one, how: how(one) || [] }))
                .filter((one) => one.how.length),
        }))
        .filter(({ rows }) => rows.length);
    const silent = place?.game && !lists.some(({ id }) => id !== "everywhere");
    const changes = buttons ? "game" : place && !place.home && !place.game;
    return (
        <>
            {connected && changes && (
                <MenuAction
                    label={t("Change buttons")}
                    note={t(layoutName(buttons ?? world))}
                    leads
                    // Over the menu, which is here again when it is done.
                    onClick={() =>
                        setControllerRemapOpen(
                            true,
                            changes === "game" ? "game" : "world"
                        )
                    }
                />
            )}
            <MenuAction
                label={t("Controller")}
                note={t(connected ? "Connected" : "Set one up")}
                leads
                onClick={() =>
                    onLeave(() => setControllerPanelOpen(true, "menu"))
                }
            />
            {silent && (
                <Words>
                    {t("This game shows its own controls on its screen.")}
                </Words>
            )}
            {lists.map(({ id, label, rows }) => {
                const list = (
                    <List>
                        {rows.map((one) => (
                            <div key={one.label}>
                                <dt>
                                    {t(one.label)}
                                    {one.note && (
                                        <small>
                                            {noteText(one.note, all, device)}
                                        </small>
                                    )}
                                </dt>
                                <dd>{one.how}</dd>
                            </div>
                        ))}
                    </List>
                );
                const title = label || place?.title;
                return (
                    <MenuSection key={id} title={title && t(title)}>
                        {list}
                    </MenuSection>
                );
            })}
        </>
    );
}

const List = styled.dl`
    margin: 0;
    > div {
        display: flex;
        align-items: center;
        gap: 14px;
        min-height: 38px;
        padding: 4px ${start.panel.reach}px;
    }
    dt {
        flex: 1;
        min-width: 0;
    }
    dt small {
        display: block;
        margin-top: 3px;
        color: ${landing.console.secondary};
        font-size: 0.86em;
        line-height: 1.35;
    }
    dd {
        display: flex;
        flex: none;
        align-items: center;
        gap: 6px;
        margin: 0;
        color: ${landing.console.detail};
    }
    dd small {
        color: ${landing.console.secondary};
        font-size: 0.86em;
    }
    kbd {
        display: grid;
        place-items: center;
        min-width: 26px;
        height: 26px;
        padding: 0 8px;
        border: 1px solid color-mix(in srgb, currentColor 36%, transparent);
        border-radius: 7px;
        font: inherit;
        font-size: 0.86em;
        line-height: 1;
        white-space: nowrap;
    }
    .pad-glyph {
        display: inline-flex;
        font-size: 24px;
    }
`;
