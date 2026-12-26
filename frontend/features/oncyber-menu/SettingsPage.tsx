import React, { useSyncExternalStore } from "react";
import { setControllerPanelOpen } from "@features/controller/controllerStore";
import { usePadConnected } from "@features/controller/usePadConnected";
import { soundStore } from "@features/games/contract/gameAudio";
import GameSettingsList from "@features/games/interface/GameSettingsList";
import { toggleSound } from "@features/sound/soundKey";
import type { MenuPlace } from "./menuPlace";
import { MenuAction, MenuSection } from "./MenuParts";

const muted = () => soundStore().get().muted;

/**
 * What can be set from here: the sound, where the site's switch is this
 * place's, the controller, and whatever the place lets a visitor change.
 * Every control is the one the place's own panels use.
 */
export default function SettingsPage({
    place,
    onLeave,
}: {
    place: MenuPlace | null;
    /** The menu gives way to a panel this row opens. */
    onLeave(open: () => void): void;
}) {
    const silent = useSyncExternalStore(
        (listener) => soundStore().subscribe(listener),
        muted,
        () => false
    );
    const connected = usePadConnected();
    const { sound, settings, settingsRows = [] } = place ?? {};
    return (
        <>
            {sound && (
                <MenuAction
                    label="Sound"
                    role="switch"
                    aria-checked={!silent}
                    keys={{ keyboard: "M" }}
                    onClick={() => toggleSound()}
                />
            )}
            <MenuAction
                label="Controller"
                note={connected ? "Connected" : "Set one up"}
                leads
                onClick={() =>
                    onLeave(() => setControllerPanelOpen(true, "menu"))
                }
            />
            {settingsRows.map(({ id, label, run }) => (
                <MenuAction
                    key={id}
                    label={label}
                    leads
                    onClick={() => onLeave(run)}
                />
            ))}
            {!!settings?.items.length && (
                <MenuSection title={place.title || "This game"}>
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
