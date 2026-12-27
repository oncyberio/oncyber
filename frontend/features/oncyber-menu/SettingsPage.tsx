import React, { useSyncExternalStore } from "react";
import { useCyberTranslation } from "@components/context/I18nContext";
import { soundStore } from "@features/games/contract/gameAudio";
import GameSettingsList from "@features/games/interface/GameSettingsList";
import { toggleSound } from "@features/sound/soundKey";
import type { MenuPlace } from "./menuPlace";
import { MenuAction, MenuSection } from "./MenuParts";

const muted = () => soundStore().get().muted;

/**
 * What can be set from here: the sound, where the site's switch is this
 * place's, and whatever the place lets a visitor change. Every control is
 * the one the place's own panels use. Keys and buttons are under Controls.
 * Pinned over the world it leaves out what only opens something else.
 */
export default function SettingsPage({
    place,
    pinned,
    onLeave,
}: {
    place: MenuPlace | null;
    pinned?: boolean;
    /** The menu gives way to a panel this row opens. */
    onLeave(open: () => void): void;
}) {
    const { t } = useCyberTranslation();
    const silent = useSyncExternalStore(
        (listener) => soundStore().subscribe(listener),
        muted,
        () => false
    );
    const { sound, settings, settingsRows = [], tools = [] } = place ?? {};
    // A place with a settings panel of its own opens it from a row.
    const own = tools.find(
        ({ id, concealed }) => id === "settings" && !concealed
    );
    return (
        <>
            {sound && (
                <MenuAction
                    label={t("Sound")}
                    role="switch"
                    aria-checked={!silent}
                    keys={{ keyboard: "M" }}
                    onClick={() => toggleSound()}
                />
            )}
            {!pinned && own && (
                <MenuAction
                    label={own.label}
                    leads
                    aria-disabled={own.disabled || undefined}
                    onClick={() => !own.disabled && onLeave(own.onClick)}
                />
            )}
            {!pinned &&
                settingsRows.map(({ id, label, run }) => (
                    <MenuAction
                        key={id}
                        label={label}
                        leads
                        onClick={() => onLeave(run)}
                    />
                ))}
            {!!settings?.items.length && (
                <MenuSection
                    title={pinned ? "" : place.title || t("This game")}
                >
                    <div className="game-settings">
                        <GameSettingsList
                            settings={settings.items}
                            onChange={settings.change}
                        />
                    </div>
                </MenuSection>
            )}
        </>
    );
}
