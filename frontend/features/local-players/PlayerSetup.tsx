import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { UserContext } from "@components/context/UserContext";
import { useCyberTranslation } from "@components/context/I18nContext";
import { useIsoLayoutEffect } from "@components/hooks/useIsoLayoutEffect";
import { ActionButton } from "@styles/brand";
import { useMediaQuery } from "@components/hooks/useMediaQuery";
import { consoleCreate as ui } from "@styles/tokens/consoleCreate";
import Icon from "@features/landing-carousel/components/Icon";
import {
    localCharacter,
    restoreOutfit,
    avatarStill,
} from "@features/landing-carousel/console/AvatarLooks";
import { useLocalPlayers } from "./LocalPlayers";
import ControllerGuide from "@features/controller/ControllerGuide";
import Pairing from "./Pairing";
import { usePlayerInput } from "./usePlayerInput";
import { useSheetDrag } from "./useSheetDrag";
import { Sheet } from "./PlayerStyles";

export default function PlayerSetup({
    initial,
    close,
}: {
    initial?: number;
    close(): void;
}) {
    const { t } = useCyberTranslation();
    const account = useContext(UserContext);
    const [hostAvatar] = useState(() => restoreOutfit(account).character);
    const { devices, host, session, nextSlot } = useLocalPlayers();
    const { players } = session;
    const free = devices.filter(
        (i) =>
            nextSlot && i !== host && !players.some((p) => p.controller === i)
    );
    const [controller, pick] = useState(initial ?? free[0]);
    const previous = useRef(devices);
    const [pairing, setPairing] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);

    const selected = players.find((p) => p.controller === controller);
    const adding =
        !!nextSlot &&
        controller != null &&
        !selected &&
        devices.includes(controller);
    const share = host != null && !players.length && !free.length && !adding;
    const waiting = !players.length && !adding;
    // Nothing can be confirmed before a controller connects. The pairing guide
    // owns the next step; the close button and Escape leave without a second,
    // competing action.
    const guiding = waiting && !devices.length;
    const phone = useMediaQuery(`(max-width: ${ui.phone}px)`);
    const dialog = useRef<HTMLDialogElement>(null);
    const back = useCallback(() => {
        setPairing(false);
        pick(undefined);
        setError(false);
    }, []);
    function cancel() {
        if (pairing) setPairing(false);
        else if (selected || (controller === host && controller != null))
            back();
        else dismiss();
    }
    const { grip, dismiss } = useSheetDrag(dialog, close);
    usePlayerInput(dialog, cancel, (index) => {
        if (index === controller || index === host) return false;
        if (
            controller == null &&
            players.some((p) => p.controller === index) &&
            document.activeElement?.hasAttribute("data-preferred")
        )
            return false;
        if (!busy && !pairing && free.includes(index)) {
            pick(index);
            setError(false);
        }
        return true;
    });
    useEffect(() => {
        const connected = free.find(
            (index) => !previous.current.includes(index)
        );
        previous.current = devices;
        if (pairing && (!adding || !session.pair)) back();
        else if (
            controller != null &&
            !devices.includes(controller) &&
            !selected
        )
            back();
        else if (controller == null && connected != null) pick(connected);
    }, [
        devices,
        free,
        controller,
        selected,
        back,
        pairing,
        adding,
        session.pair,
    ]);
    useIsoLayoutEffect(() => {
        dialog.current
            .querySelector<HTMLElement>(
                guiding
                    ? "[data-controller-guide] [data-primary]"
                    : "[data-preferred]:enabled, .scan + button:enabled"
            )
            ?.focus({ preventScroll: true });
    }, [adding, selected, controller, players.length, pairing, busy, guiding]);
    async function change() {
        setError(false);
        setBusy(true);
        try {
            if (selected) await session.remove(controller);
            else await session.guest(controller, guestCharacter.id);
            back();
        } catch {
            setError(true);
        } finally {
            setBusy(false);
        }
    }

    const guestCharacter = localCharacter(hostAvatar, nextSlot - 2);
    const seats = [
        {
            name: t("You"),
            controller: host === controller && adding ? undefined : host,
            character: hostAvatar,
        },
        ...players.map((p, i) => ({
            ...p,
            character: localCharacter(hostAvatar, i, p.characterId),
        })),
        ...(adding
            ? [
                  {
                      name: t("Player {number}", { number: nextSlot }),
                      controller,
                      character: guestCharacter,
                  },
              ]
            : []),
    ];
    const missing = players.some((p) => !devices.includes(p.controller));
    return (
        <Sheet
            data-player-setup=""
            data-guide={guiding || undefined}
            role="dialog"
            aria-modal="true"
            ref={dialog}
            aria-labelledby="local-title"
            onCancel={(e) => {
                e.preventDefault();
                cancel();
            }}
            onClick={(e) => {
                if (e.target === e.currentTarget) dismiss();
            }}
        >
            <div aria-hidden="true" className="grip" {...grip} />
            <div className="body">
                <div className="title">
                    <h2 id="local-title">
                        {pairing && adding
                            ? t("Sign in with phone")
                            : t("Local players")}
                    </h2>
                    <button
                        type="button"
                        className="exit"
                        aria-label={t("Close")}
                        onClick={dismiss}
                    >
                        <Icon name="close" size={23} />
                    </button>
                </div>
                {pairing && adding && session.pair ? (
                    <Pairing
                        controller={controller}
                        characterId={guestCharacter.id}
                        back={() => setPairing(false)}
                        complete={back}
                    />
                ) : (
                    <>
                        <div className="players-scroll">
                            <div className="lineup">
                                {seats.map((seat, i) => (
                                    <Seat
                                        key={i}
                                        slot={i + 1}
                                        defaultInput={t(
                                            guiding && phone
                                                ? "This device"
                                                : "Keyboard"
                                        )}
                                        name={seat.name}
                                        controller={seat.controller}
                                        art={avatarStill(seat.character)}
                                        preview={i > players.length}
                                        offline={
                                            i > 0 &&
                                            !devices.includes(seat.controller)
                                        }
                                        busy={busy}
                                        selected={
                                            !!selected &&
                                            selected.controller ===
                                                seat.controller
                                        }
                                        onSelect={() => {
                                            setError(false);
                                            pick(
                                                selected?.controller ===
                                                    seat.controller
                                                    ? undefined
                                                    : seat.controller
                                            );
                                        }}
                                    />
                                ))}
                                {waiting && (
                                    <div className="seat">
                                        <span className="art waiting">
                                            <Icon name="game" size={50} />
                                            <span className="badge">P2</span>
                                        </span>
                                        <bdi>{t("Player 2")}</bdi>
                                        <small>{t("Waiting")}</small>
                                    </div>
                                )}
                            </div>
                            {guiding && <ControllerGuide />}
                        </div>
                        <div className="actions">
                            {error && (
                                <p role="alert">
                                    {t("Couldn’t update players. Try again.")}
                                </p>
                            )}
                            {selected ? (
                                <>
                                    <ActionButton
                                        $shape="pill"
                                        data-preferred=""
                                        onClick={back}
                                        disabled={busy}
                                    >
                                        {t("Back")}
                                    </ActionButton>
                                    <ActionButton
                                        $shape="pill"
                                        onClick={change}
                                        disabled={busy}
                                    >
                                        {t("Remove {name}", {
                                            name: selected.name,
                                        })}
                                    </ActionButton>
                                </>
                            ) : adding ? (
                                <>
                                    <ActionButton
                                        $shape="pill"
                                        $variant="white"
                                        data-preferred=""
                                        disabled={busy}
                                        onClick={change}
                                    >
                                        {t(busy ? "Joining…" : "Play as guest")}
                                    </ActionButton>
                                    {session.pair && (
                                        <ActionButton
                                            $shape="pill"
                                            disabled={busy}
                                            onClick={() => setPairing(true)}
                                        >
                                            <Icon name="scan" />
                                            {t("Sign in with phone")}
                                        </ActionButton>
                                    )}
                                </>
                            ) : (
                                <>
                                    {!guiding && (
                                        <p role="status">
                                            {missing
                                                ? t(
                                                      "Reconnect a controller or select the player to remove them."
                                                  )
                                                : waiting
                                                ? free.length
                                                    ? t("Controller connected")
                                                    : t(
                                                          "Press A on another controller to join."
                                                      )
                                                : t(
                                                      "{count} players on this screen",
                                                      {
                                                          count:
                                                              players.length +
                                                              1,
                                                      }
                                                  )}
                                        </p>
                                    )}
                                    {free.length > 0 && (
                                        <ActionButton
                                            $shape="pill"
                                            onClick={() => pick(free[0])}
                                        >
                                            <Icon name="plus" />
                                            {t("Add player")}
                                        </ActionButton>
                                    )}
                                    {share && (
                                        <ActionButton
                                            $shape="pill"
                                            onClick={() => pick(host)}
                                        >
                                            {t("Use keyboard + controller")}
                                        </ActionButton>
                                    )}
                                    {!guiding && (
                                        <ActionButton
                                            $variant="white"
                                            $shape="pill"
                                            data-preferred=""
                                            onClick={dismiss}
                                        >
                                            {t("Done")}
                                        </ActionButton>
                                    )}
                                </>
                            )}
                        </div>
                    </>
                )}
            </div>
        </Sheet>
    );
}

function Seat({
    slot,
    defaultInput,
    name,
    art,
    controller,
    offline,
    preview,
    selected,
    busy,
    onSelect,
}: {
    slot: number;
    defaultInput: string;
    name: string;
    art: string;
    controller?: number;
    offline: boolean;
    preview: boolean;
    selected: boolean;
    busy: boolean;
    onSelect(): void;
}) {
    const { t } = useCyberTranslation();
    const [loaded, setLoaded] = useState("");
    const status = offline
        ? t("Disconnected")
        : controller == null
        ? defaultInput
        : t("Controller {number}", { number: controller + 1 });
    const editable = slot > 1 && !preview;
    const content = (
        <>
            <span className="art" data-offline={offline || undefined}>
                {loaded !== art && <Icon name="user" size={42} />}
                <img
                    key={art}
                    alt=""
                    src={art}
                    onLoad={() => setLoaded(art)}
                    hidden={loaded !== art}
                />
                <span className="badge">P{slot}</span>
                {editable && (
                    <span className="edit-seat" aria-hidden="true">
                        •••
                    </span>
                )}
            </span>
            <bdi>{name}</bdi>
            <small>{status}</small>
        </>
    );
    return editable ? (
        <button
            type="button"
            className="seat"
            disabled={busy}
            aria-pressed={selected}
            aria-label={t("Manage {name}, {status}", { name, status })}
            onClick={onSelect}
        >
            {content}
        </button>
    ) : (
        <div className="seat" data-preview={preview || undefined}>
            {content}
        </div>
    );
}
