import { useSyncExternalStore } from "react";
import { subscribeControllerSettings, worldButton } from "./controllerStore";

/**
 * Where one of the walking buttons is now, for its label: the visitor can
 * move them (ControllerRemap).
 */
export const useWorldButton = (name: string) =>
    useSyncExternalStore(
        subscribeControllerSettings,
        () => worldButton(name),
        () => name
    );
