import { useContext, useEffect, useRef, useState } from "react";
import { UserContext } from "@components/context/UserContext";
import { useCyberTranslation } from "@components/context/I18nContext";
import { useMediaQuery } from "@components/hooks/useMediaQuery";
import ControllerGuide from "@features/controller/ControllerGuide";
import { PadOr } from "@features/controller/PadGlyph";
import Icon from "@features/landing-carousel/components/Icon";
import {
    avatarStill,
    characters,
    localCharacter,
    restoreOutfit,
    type Character,
} from "@features/landing-carousel/console/AvatarLooks";
import { ActionButton } from "@styles/brand";
import { baseTokens as base } from "@styles/tokens";
import InlineError from "@ui/components/InlineError";
import Sidebar from "@ui/components/Sidebar";
import { LOCAL_MAX } from "../../../games/runtime/src/players";
import { useLocalPlayers } from "./LocalPlayers";
import Pairing from "./Pairing";
import { Body } from "./PlayerStyles";
import { usePlayerInput } from "./usePlayerInput";

type Page =
    | { name: "lineup" }
    /** Someone who has joined, and how they leave. */
    | { name: "player"; controller: number }
    /** A controller on its way in. It keeps its seat while the page is up. */
    | {
          name: "join";
          controller: number;
          slot: number;
          look: Character;
          pairing?: boolean;
      };

/**
 * Who plays on this screen, in the shared sidebar. A second controller opens
 * it at a page of its own (`initial`); everyone else starts from the lineup.
 */
export default function PlayerSetup({
    initial,
    shade,
    back,
    close,
}: {
    initial?: number;
    shade?: boolean;
    /** To the panel this was opened from. */
    back?: () => void;
    close: () => void;
}) {
    const { t } = useCyberTranslation();
    const account = useContext(UserContext);
    const [me] = useState(() => restoreOutfit(account).character);
    const phone = useMediaQuery(`(max-width: ${base.breakpoint.phone}px)`);
    const { devices, host, session, nextSlot } = useLocalPlayers();
    const { players } = session;
    const free = devices.filter(
        (i) =>
            nextSlot && i !== host && !players.some((p) => p.controller === i)
    );
    const looks = characters.filter(
        ({ id }) => id !== me.id && !players.some((p) => p.characterId === id)
    );
    const usual = localCharacter(me, nextSlot - 2);
    const pageFor = (controller?: number): Page =>
        players.some((p) => p.controller === controller)
            ? { name: "player", controller }
            : nextSlot && devices.includes(controller)
            ? {
                  name: "join",
                  controller,
                  slot: nextSlot,
                  look: looks.includes(usual) ? usual : looks[0],
              }
            : { name: "lineup" };
    const [page, show] = useState(() => pageFor(initial ?? free[0]));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);
    const [open, setOpen] = useState(true);
    const body = useRef<HTMLDivElement>(null);

    // Opened at one page, there is no lineup behind it to go back to.
    const direct = initial != null;
    const leave = back ?? (() => setOpen(false));
    const lineup = () => go({ name: "lineup" });
    const finish = direct ? leave : lineup;
    const joining = page.name === "join" ? page : undefined;
    const selected =
        page.name === "player" &&
        players.find((p) => p.controller === page.controller);

    function go(next: Page) {
        setError(false);
        show(next);
    }
    async function change(update: () => Promise<void> | void) {
        if (busy) return;
        setBusy(true);
        setError(false);
        try {
            await update();
            finish();
        } catch {
            setError(true);
        } finally {
            setBusy(false);
        }
    }
    /** Tries on the next avatar that nobody on this screen wears. */
    function browse(step: number) {
        const at = looks.indexOf(joining.look);
        const look = looks[(at + step + looks.length) % looks.length];
        show({ ...joining, look });
    }

    usePlayerInput(body, (controller) => {
        if (controller === host || controller === joining?.controller)
            return false;
        if (free.includes(controller)) {
            if (!busy && !joining?.pairing) go(pageFor(controller));
            return true;
        }
        // Someone who has joined can agree that everyone is in, no more.
        return !(
            page.name === "lineup" &&
            document.activeElement?.matches("[data-preferred]")
        );
    });

    const known = useRef(devices);
    useEffect(() => {
        const added = free.find((i) => !known.current.includes(i));
        known.current = devices;
        if (busy) return;
        if (page.name === "lineup") {
            if (added != null) go(pageFor(added));
        } else if (joining ? !devices.includes(joining.controller) : !selected)
            finish();
    }, [devices, players, page, busy]);

    // Whatever was pressed goes away with its page. Focus moves on to the
    // main action, else to Back or Close, which can't do any harm.
    const guiding = page.name === "lineup" && !players.length && !free.length;
    useEffect(() => {
        const find = (selector: string, root: Element = body.current) =>
            root.querySelector<HTMLElement>(selector);
        const target =
            find("[data-preferred]") ??
            (page.name === "lineup" ? find("button") : null) ??
            find("header button", body.current.closest("dialog"));
        target.focus({ preventScroll: true });
    }, [
        page.name,
        joining?.controller,
        joining?.pairing,
        guiding,
        host == null,
        players.length,
    ]);

    const input = (controller?: number) =>
        controller == null
            ? t(phone ? "This device" : "Keyboard")
            : !devices.includes(controller)
            ? t("Disconnected")
            : t("Controller {number}", { number: controller + 1 });
    const button = {
        type: "button" as const,
        "aria-disabled": busy || undefined,
    };
    const failed = error && (
        <InlineError message={t("Couldn’t update players. Try again.")} />
    );

    return (
        <Sidebar
            data-player-setup=""
            side="left"
            shade={shade}
            open={open}
            title={
                joining?.pairing ? (
                    t("Sign in with phone")
                ) : joining ? (
                    t("Player {number}", { number: joining.slot })
                ) : selected ? (
                    <bdi>{selected.name}</bdi>
                ) : (
                    t("Local players")
                )
            }
            note={
                page.name === "lineup" &&
                t("{count} of {max}", {
                    count: players.length + 1,
                    max: LOCAL_MAX,
                })
            }
            onBack={
                joining?.pairing
                    ? () => go({ ...joining, pairing: false })
                    : page.name === "lineup" || direct
                    ? back
                    : lineup
            }
            onClose={close}
        >
            <Body
                ref={body}
                key={page.name + (joining?.pairing ? "-code" : "")}
            >
                {joining?.pairing ? (
                    <Pairing
                        controller={joining.controller}
                        characterId={joining.look.id}
                        complete={finish}
                    />
                ) : joining ? (
                    <>
                        <div className="looks">
                            <button
                                type="button"
                                aria-label={t("Previous avatar")}
                                onClick={() => browse(-1)}
                            >
                                <PadOr name="dpad-left">
                                    <Icon name="back" size={18} />
                                </PadOr>
                            </button>
                            <Figure character={joining.look} />
                            <button
                                type="button"
                                aria-label={t("Next avatar")}
                                onClick={() => browse(1)}
                            >
                                <PadOr name="dpad-right">
                                    <Icon name="forward" size={18} />
                                </PadOr>
                            </button>
                        </div>
                        <p className="status" role="status">
                            <Icon name="game" size={18} />
                            {t(
                                joining.controller === host
                                    ? "You keep the keyboard"
                                    : "Controller connected"
                            )}
                        </p>
                        {failed}
                        <ActionButton
                            {...button}
                            $variant="white"
                            data-preferred=""
                            onKeyDown={(event) => {
                                // Left and right try on another avatar.
                                const step =
                                    Number(event.key === "ArrowRight") -
                                    Number(event.key === "ArrowLeft");
                                if (!step) return;
                                event.preventDefault();
                                browse(step);
                            }}
                            onClick={() =>
                                change(() =>
                                    session.guest(
                                        joining.controller,
                                        joining.look.id
                                    )
                                )
                            }
                        >
                            <PadOr name="menu-select" />
                            {t(busy ? "Joining…" : "Play as guest")}
                        </ActionButton>
                        {session.pair && (
                            <ActionButton
                                {...button}
                                onClick={() =>
                                    !busy && go({ ...joining, pairing: true })
                                }
                            >
                                <Icon name="scan" size={18} />
                                {t("Sign in with phone")}
                            </ActionButton>
                        )}
                    </>
                ) : selected ? (
                    <>
                        <Figure
                            character={localCharacter(
                                me,
                                players.indexOf(selected),
                                selected.characterId
                            )}
                            offline={!devices.includes(selected.controller)}
                        />
                        <p className="status" role="status">
                            <Icon name="game" size={18} />
                            {input(selected.controller)}
                        </p>
                        {failed}
                        <ActionButton
                            {...button}
                            onClick={() =>
                                change(() =>
                                    session.remove(selected.controller)
                                )
                            }
                        >
                            {t("Remove {name}", { name: selected.name })}
                        </ActionButton>
                    </>
                ) : (
                    <>
                        <ul className="lineup" aria-live="polite">
                            <li>
                                <Figure character={me} />
                                <strong>{t("You")}</strong>
                                <small>{input(host)}</small>
                            </li>
                            {players.map((player, seat) => (
                                <li key={player.controller}>
                                    <button
                                        type="button"
                                        className="seat"
                                        aria-label={t(
                                            "Manage {name}, {status}",
                                            {
                                                name: player.name,
                                                status: input(
                                                    player.controller
                                                ),
                                            }
                                        )}
                                        onClick={() =>
                                            go(pageFor(player.controller))
                                        }
                                    >
                                        <Figure
                                            character={localCharacter(
                                                me,
                                                seat,
                                                player.characterId
                                            )}
                                            offline={
                                                !devices.includes(
                                                    player.controller
                                                )
                                            }
                                        />
                                        <strong>
                                            <bdi>{player.name}</bdi>
                                        </strong>
                                        <small>
                                            {input(player.controller)}
                                        </small>
                                    </button>
                                </li>
                            ))}
                            {nextSlot > 0 && (
                                <li>
                                    <NextSeat
                                        slot={nextSlot}
                                        waiting={
                                            free.length
                                                ? t("Controller connected")
                                                : devices.length
                                                ? t("Press any button")
                                                : t("No controller yet")
                                        }
                                        add={
                                            free.length > 0 &&
                                            (() => go(pageFor(free[0])))
                                        }
                                        preferred={!players.length}
                                    />
                                </li>
                            )}
                        </ul>
                        {players.some(
                            (p) => !devices.includes(p.controller)
                        ) && (
                            <p role="status">
                                {t(
                                    "Reconnect a controller or select the player to remove them."
                                )}
                            </p>
                        )}
                        {guiding && host != null && (
                            <section>
                                <h3>{t("One controller")}</h3>
                                <button
                                    type="button"
                                    className="option"
                                    onClick={() => go(pageFor(host))}
                                >
                                    <Icon name="game" size={22} />
                                    <span>
                                        {t("Use keyboard + controller")}
                                        <small>
                                            {t(
                                                "You play on the keyboard, player 2 on the controller."
                                            )}
                                        </small>
                                    </span>
                                    <Icon name="forward" size={16} />
                                </button>
                            </section>
                        )}
                        {guiding && (
                            <section>
                                <h3>
                                    {t(
                                        host == null
                                            ? "Connect a controller"
                                            : "Connect another controller"
                                    )}
                                </h3>
                                <ControllerGuide key={host} stacked />
                            </section>
                        )}
                        {players.length > 0 && (
                            <ActionButton
                                type="button"
                                $variant="white"
                                data-preferred=""
                                onClick={() => setOpen(false)}
                            >
                                <PadOr name="menu-select" />
                                {t("Done")}
                            </ActionButton>
                        )}
                    </>
                )}
            </Body>
        </Sidebar>
    );
}

function Figure({
    character,
    offline,
}: {
    character: Character;
    offline?: boolean;
}) {
    const art = avatarStill(character);
    return (
        <span className="figure" data-offline={offline || undefined}>
            <img key={art} alt="" src={art} />
        </span>
    );
}

/** The seat that is free: a button once a controller is there to take it. */
function NextSeat({
    slot,
    waiting,
    add,
    preferred,
}: {
    slot: number;
    waiting: string;
    add: false | (() => void);
    preferred: boolean;
}) {
    const { t } = useCyberTranslation();
    const content = (
        <>
            <span className="figure empty">
                <Icon name={add ? "plus" : "game"} size={add ? 30 : 38} />
            </span>
            <strong>{t("Player {number}", { number: slot })}</strong>
            <small>{waiting}</small>
        </>
    );
    return add ? (
        <button
            type="button"
            className="seat"
            data-preferred={preferred ? "" : undefined}
            onClick={add}
        >
            {content}
        </button>
    ) : (
        content
    );
}
