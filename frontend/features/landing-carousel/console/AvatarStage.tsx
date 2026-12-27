import React, {
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
    type RefObject,
} from "react";
import { UPDATE_USER_DATA, UserContext } from "@components/context/UserContext";
import { useCyberTranslation } from "@components/context/I18nContext";
import { connectionAllowsPrefetch } from "@features/lobby/enginePrefetch";
import { lobbyAvatarScale } from "@utils/avatarSize";
import { readTravelAvatar } from "@utils/travelAvatar";
import { useProfilePhoto } from "@features/lobby/profilePhoto";
import type { LobbyAvatarIdentity } from "@features/lobby/avatarSelection";
import { ActionButton } from "@styles/brand";
import Icon from "../components/Icon";
import Hint from "./Hint";
import { useHomeName } from "./useHomeName";
import {
    accountOutfit,
    avatarStill,
    characters,
    initialOutfit,
    restoreOutfit,
    shirts,
    stageDefault,
    wearOutfit,
    type Outfit,
} from "./AvatarLooks";
import type { BriefCamera } from "./briefCamera";
import type { createAvatarRenderer } from "./AvatarRenderer";
import AvatarSaved from "./AvatarSaved";
import { Stage, Figure, Trigger, Editor } from "./AvatarStyles";
import { phoneHome } from "./display";
import type { Player } from "@features/local-players/LocalPlayers";
import type { PartyPerson } from "@features/party/partyLine";
import PartyFigures, {
    PartyPlaces,
    stageFigures,
    type StageInvite,
    type StageSize,
} from "./PartyFigures";
import { livingFigures, partyStage } from "./partyStage";
import { pillPlaces, useVoicePills, VoicePill } from "./VoicePills";
import { deviceTier } from "./homePerformance";
import { requestGameFigure } from "./gameFigure";

type Props = {
    camera?: BriefCamera;
    /** Everyone in the visitor's party, themself included. */
    party?: readonly PartyPerson[];
    portrait?: string;
    localPlayers?: readonly Player[];
    /** The + on the floor. Without it no one can be invited from here. */
    invite?: StageInvite;
    onPerson?(id: string): void;
    /** The shelf shows as a grid and leaves the party less room. */
    expanded?: boolean;
    editing: boolean;
    gameFocus?: boolean;
    hidden?: boolean;
    paused?: boolean;
    onOutfitChange?(outfit: Outfit | undefined): void;
    turning?: boolean;
    onEditingChange(editing: boolean): void;
    onEditProfile?(): void;
    onPortraitChange?(url: string): void;
    confirmation?: string;
    onMessage?(message: string, kind?: "saved"): void;
    onSound?(sound: "move" | "select" | "back"): void;
};

type Renderer = ReturnType<typeof createAvatarRenderer>;

// The server already painted the matching full-body cutout. Leave it in
// place for constrained connections and avoid a software animation on phones.
function usePreviewMode() {
    const [mode, setMode] = useState<"limited" | "still" | "phone" | "desktop">(
        "limited"
    );
    useEffect(() => {
        const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)");
        const phone = window.matchMedia?.(phoneHome);
        const connection = (
            navigator as Navigator & {
                connection?: EventTarget & {
                    saveData?: boolean;
                    effectiveType?: string;
                };
            }
        ).connection;
        const update = () => {
            if (!connectionAllowsPrefetch(connection)) setMode("limited");
            else if (
                reduced?.matches ||
                (phone?.matches &&
                    typeof window.WebGL2RenderingContext === "undefined")
            )
                setMode("still");
            else setMode(phone?.matches ? "phone" : "desktop");
        };
        update();
        const sources = [reduced, phone, connection];
        sources.forEach((source) =>
            source?.addEventListener?.("change", update)
        );
        return () =>
            sources.forEach((source) =>
                source?.removeEventListener?.("change", update)
            );
    }, []);
    return mode;
}

const nobody: readonly PartyPerson[] = [];
const noPlayers: readonly Player[] = [];

/** The size of the stage itself, which a sidebar or an address bar changes. */
function useStageSize(stage: RefObject<HTMLElement>) {
    const [size, setSize] = useState<StageSize & { titleTop?: number }>();
    const shelf = useRef<HTMLElement>();
    const observer = useRef<ResizeObserver>();
    useEffect(() => {
        const read = () => {
            const width = stage.current.clientWidth || window.innerWidth;
            const height = stage.current.clientHeight || window.innerHeight;
            // In portrait the title is the top of the shelf. Its height
            // depends on the game, its play modes and the safe area.
            const titleTop = shelf.current?.offsetTop || undefined;
            setSize((old) =>
                old?.width === width &&
                old.height === height &&
                old.titleTop === titleTop
                    ? old
                    : { width, height, titleTop }
            );
        };
        read();
        observer.current = window.ResizeObserver && new ResizeObserver(read);
        observer.current?.observe(stage.current);
        window.addEventListener("resize", read);
        return () => {
            observer.current?.disconnect();
            shelf.current = undefined;
            window.removeEventListener("resize", read);
        };
    }, []);
    // The shelf can arrive after the stage, or change with the tab.
    useEffect(() => {
        const next =
            stage.current.parentElement.querySelector<HTMLElement>(
                "[data-shelf]"
            );
        if (next === shelf.current) return;
        if (shelf.current) observer.current?.unobserve(shelf.current);
        shelf.current = next;
        if (next) observer.current?.observe(next);
    });
    return size;
}

export default function AvatarStage({
    camera,
    party = nobody,
    portrait,
    localPlayers = noPlayers,
    invite,
    onPerson,
    expanded = false,
    editing,
    hidden = false,
    gameFocus = false,
    paused = false,
    onOutfitChange,
    turning = false,
    onEditingChange,
    onEditProfile,
    onPortraitChange,
    onSound,
    confirmation,
    onMessage,
}: Props) {
    const account = useContext(UserContext);
    const { t } = useCyberTranslation();
    const { user, isSignedIn, userData, token } = account;
    const canvas = useRef<HTMLCanvasElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    const [renderer, setRenderer] = useState<Renderer>();
    const [inWorld, setInWorld] = useState(false);
    useEffect(() => {
        if (!camera) return;
        camera.setInWorld = setInWorld;
        return () => {
            camera.setInWorld = undefined;
            setInWorld(false);
        };
    }, [camera]);
    const [enabled, setEnabled] = useState(false);
    const [renderedId, setRenderedId] = useState<string>(null);
    const [saved, setSaved] = useState(() =>
        accountOutfit(userData?.settings?.vrm, userData?.settings?.vrmShirt)
    );
    const [draft, setDraft] = useState<Outfit>();
    // Only the Regulars have the compact preview rig. Custom and profile
    // avatars use the same loader as the lobby and stay out of this picker
    // until the visitor explicitly chooses a replacement.
    const identity = userData as LobbyAvatarIdentity;
    const direct = identity?.vrmUrl || identity?.VRM;
    const [profile, setProfile] = useState<string>(
        () =>
            direct ||
            (saved === initialOutfit &&
                (identity?.settings?.vrm ||
                    (isSignedIn ? user?.id : undefined))) ||
            undefined
    );
    const wearingProfile = !!profile && !(editing && draft);
    useEffect(() => {
        if (!camera) return;
        camera.avatarScale = lobbyAvatarScale(userData?.settings);
        // The two portrait cameras leave different margins around the player.
        camera.portrait = wearingProfile ? 0.908 : 0.8855;
    }, [camera, wearingProfile, userData?.settings?.avatar_size]);
    const outfit = editing && draft ? draft : saved;
    const model = outfit === initialOutfit ? stageDefault : outfit.character;
    const mode = usePreviewMode();
    const [playing, setPlaying] = useState(false);
    useEffect(() => {
        const target = canvas.current;
        const request = (event: CustomEvent<AbortSignal>) => {
            if (event.detail.aborted) return;
            setPlaying(true);
            event.detail.addEventListener("abort", () => setPlaying(false), {
                once: true,
            });
        };
        target.addEventListener(requestGameFigure, request);
        return () => target.removeEventListener(requestGameFigure, request);
    }, []);
    const still =
        !editing &&
        ((mode === "limited" && (!playing || !!renderer?.software)) ||
            mode === "still" ||
            (mode === "phone" && !!renderer?.software));
    // A saved shirt needs the actual material, even for a single still pose.
    const showModel = !wearingProfile && (!still || !!outfit.shirt);
    const ready = showModel && renderedId === outfit.character.id;
    const pose = gameFocus && !editing && !turning && !paused;

    const owner = isSignedIn ? user.id : "guest";
    const previousOwner = useRef(owner);
    const saveQueue = useRef(Promise.resolve());
    const saveId = useRef(0);
    useEffect(
        () => () => {
            saveId.current++;
        },
        [owner]
    );
    useEffect(() => {
        if (paused) return;
        const restored = restoreOutfit(account);
        const travel = readTravelAvatar(userData);
        const custom =
            restored === initialOutfit &&
            (travel?.url || identity?.settings?.vrm || (isSignedIn && owner));
        setProfile((!travel && direct) || custom || undefined);
        // A context update acknowledging our own save must not erase
        // an in-memory dye when the browser refuses local storage.
        if (
            previousOwner.current !== owner ||
            saved.character !== restored.character ||
            (saved === initialOutfit && restored !== saved) ||
            restored.shirt ||
            (isSignedIn &&
                userData?.settings?.vrmShirt?.id === restored.character.id)
        )
            setSaved(restored);
        previousOwner.current = owner;
    }, [
        user?.id,
        isSignedIn,
        userData?.settings?.vrm,
        userData?.settings?.vrmShirt?.id,
        userData?.settings?.vrmShirt?.color,
        userData?.walletId,
        direct,
        paused,
    ]);

    useEffect(() => {
        onOutfitChange?.(profile ? undefined : saved);
    }, [saved, profile, onOutfitChange]);

    useEffect(() => {
        onPortraitChange?.(profile ? userData?.avatar : saved.character.image);
    }, [saved.character, profile, userData?.avatar, onPortraitChange]);

    useEffect(() => {
        if (enabled || !showModel || paused) return;
        if (editing || turning || camera || playing) {
            setEnabled(true);
            return;
        }
        let idle: number;
        const start = () => setEnabled(true);
        const schedule = () => {
            if (window.requestIdleCallback)
                idle = window.requestIdleCallback(start, { timeout: 1200 });
            else start();
        };
        // An unrelated slow resource shouldn't strand the avatar on its still.
        let fallback: number;
        if (document.readyState === "complete") schedule();
        else {
            window.addEventListener("load", schedule, { once: true });
            fallback = window.setTimeout(start, 2500);
        }
        return () => {
            window.removeEventListener("load", schedule);
            window.clearTimeout(fallback);
            if (idle !== undefined) window.cancelIdleCallback?.(idle);
        };
    }, [enabled, showModel, editing, turning, paused, camera, playing]);

    useEffect(() => {
        if (!enabled) return;
        let preview: Renderer;
        let cancelled = false;
        let loading = false;
        let retry: number;
        async function attach() {
            if (loading || preview || document.hidden || cancelled) return;
            loading = true;
            try {
                const { createAvatarRenderer } = await import(
                    "./AvatarRenderer"
                );
                if (cancelled) return;
                preview = createAvatarRenderer(canvas.current, setRenderedId);
                setRenderer(preview);
            } catch {
                // A transient chunk failure should not strand a visitor on
                // the still for the rest of the session.
                if (!cancelled && !retry)
                    retry = window.setTimeout(attach, 1500);
            } finally {
                loading = false;
            }
        }
        void attach();
        document.addEventListener("visibilitychange", attach);
        window.addEventListener("pageshow", attach);
        window.addEventListener("online", attach);
        return () => {
            cancelled = true;
            clearTimeout(retry);
            document.removeEventListener("visibilitychange", attach);
            window.removeEventListener("pageshow", attach);
            window.removeEventListener("online", attach);
            preview?.dispose();
        };
    }, [enabled]);

    useEffect(() => {
        renderer?.setCovered(
            still || hidden || paused || wearingProfile || inWorld
        );
    }, [renderer, still, hidden, paused, wearingProfile, inWorld]);

    useEffect(() => {
        renderer?.gameFocus(pose);
    }, [renderer, pose]);

    useEffect(() => {
        if (showModel) void renderer?.change(model);
    }, [renderer, showModel, model]);

    useEffect(() => {
        renderer?.paint(shirts[outfit.shirt].paint);
    }, [renderer, outfit.shirt]);

    useEffect(() => {
        if (!camera || wearingProfile) return;
        renderer?.setBrief(camera);
        return () => renderer?.setBrief(undefined);
    }, [renderer, camera, wearingProfile]);

    const departure = useRef<number>();
    useEffect(() => {
        // If WebGL arrives mid-transition, start at the current phase.
        if (turning) departure.current ??= performance.now();
        else departure.current = undefined;
        renderer?.turnToLobby(turning, departure.current);
    }, [turning, renderer]);

    const wasEditing = useRef(false);
    useEffect(() => {
        renderer?.turn(0);
        renderer?.aim(false);
        if (!editing && wasEditing.current) {
            setDraft(undefined);
            trigger.current?.focus({ preventScroll: true });
        }
        wasEditing.current = editing;
    }, [editing, renderer]);

    function save() {
        if (wearingProfile) {
            onEditingChange(false);
            return;
        }
        setProfile(undefined);
        const { settings, stored } = wearOutfit(account, outfit);
        setSaved(outfit);
        const savedMessage = () => onMessage?.(t("Avatar saved"), "saved");
        if (isSignedIn) {
            // Serialize quick successive choices. A late response must not
            // acknowledge a newer outfit, or write to a different account.
            const revision = ++saveId.current;
            saveQueue.current = saveQueue.current.then(async () => {
                if (revision !== saveId.current) return;
                try {
                    const { updateUser } = await import("@utils/saveToDb");
                    if (revision !== saveId.current) return;
                    const result = await updateUser(
                        token,
                        { settings },
                        user.id
                    );
                    if (revision !== saveId.current) return;
                    if (result?.success) {
                        account.dispatch({
                            type: UPDATE_USER_DATA,
                            payload: { settings },
                        });
                        savedMessage();
                        return;
                    }
                } catch {
                    if (revision !== saveId.current) return;
                }
                onMessage?.(
                    t(
                        "Avatar changed for this visit. Couldn’t save to your account."
                    )
                );
            });
        } else if (stored) savedMessage();
        else onMessage?.(t("Avatar changed for this visit"));
        onSound?.("select");
        onEditingChange(false);
    }

    const frame = useRef<HTMLDivElement>(null);
    const size = useStageSize(frame);
    const self = party.find((person) => person.self);
    const figures = useMemo(
        () =>
            stageFigures(
                party.filter((person) => !person.self),
                localPlayers,
                saved.character
            ),
        [party, localPlayers, saved.character]
    );
    const layout = useMemo(
        () =>
            size &&
            partyStage({
                ...size,
                people: figures.length + 1,
                wide: [
                    wearingProfile,
                    ...figures.map(
                        ({ model }) => !model.id.startsWith("regulars-")
                    ),
                ],
                marker: !!invite,
                expanded,
            }),
        [size, figures, wearingProfile, !!invite, expanded]
    );
    const [visitor, ...others] = layout?.people ?? [];
    const meters = useVoicePills(
        !!layout &&
            party.length > 0 &&
            !hidden &&
            !camera &&
            !editing &&
            !turning
    );
    const slots = meters && pillPlaces(layout.people, size);
    // A Regular alone keeps the stylesheet's pose from the first paint.
    const together =
        visitor &&
        (figures.length > 0 || (wearingProfile && invite)) &&
        !editing &&
        !turning
            ? ({
                  "--center": (visitor.x / size.width) * 100 + "%",
                  "--feet": (visitor.feet / size.height) * 100 + "%",
                  "--body": (visitor.body / size.height) * 100 + "%",
                  "--reach":
                      (visitor.hit.width / visitor.body / 0.58) * 50 + "%",
              } as CSSProperties)
            : undefined;
    // Friends move where the visitor's own figure does, as many of them as
    // the device can carry.
    const living =
        (mode === "limited" && !playing) ||
        mode === "still" ||
        renderer?.software
            ? 0
            : livingFigures(
                  mode === "phone",
                  deviceTier(
                      navigator.hardwareConcurrency,
                      (navigator as { deviceMemory?: number }).deviceMemory
                  ) === "low"
              );
    return (
        <Stage
            ref={frame}
            style={together}
            data-brief-stage={!!camera || undefined}
            data-in-world={(!!camera && inWorld) || undefined}
            data-party-count={figures.length}
            hidden={hidden}
            data-editing={editing}
            data-turning={turning || undefined}
            data-game-pose={(pose && (ready || wearingProfile)) || undefined}
        >
            {layout && (
                <PartyFigures
                    figures={figures}
                    places={others}
                    size={size}
                    marker={layout.marker}
                    live={living}
                    paused={paused || hidden || editing || turning}
                />
            )}
            <div className="camera">
                <Figure
                    ref={camera?.figure}
                    data-console-figure={ready ? "live" : "still"}
                    data-profile-solo={
                        (wearingProfile && !together && !turning && !editing) ||
                        undefined
                    }
                >
                    <div className="shadow" />
                    <canvas
                        aria-hidden="true"
                        ref={canvas}
                        style={{ opacity: ready ? 1 : 0 }}
                    />
                    {profile && (
                        <ProfileFigure
                            key={owner + ":" + profile}
                            identity={userData}
                            hidden={!wearingProfile}
                            covered={
                                !wearingProfile || paused || hidden || inWorld
                            }
                            turning={turning}
                            camera={camera}
                            gameFocus={pose}
                        />
                    )}
                    {!ready && !wearingProfile && (
                        <img
                            src={avatarStill(outfit.character, turning)}
                            alt=""
                            loading="eager"
                        />
                    )}
                    {!editing && !turning && !camera && (
                        <Trigger
                            type="button"
                            data-console-avatar
                            data-pad-plain=""
                            data-stage-spot=""
                            aria-label={t("Customize avatar")}
                            ref={trigger}
                            aria-haspopup="dialog"
                            onPointerEnter={() => renderer?.aim(true)}
                            onPointerLeave={() => renderer?.aim(false)}
                            onFocus={() => renderer?.aim(true)}
                            onBlur={() => renderer?.aim(false)}
                            onClick={() => {
                                onSound?.("select");
                                onEditingChange(true);
                            }}
                        >
                            <span>
                                <Icon name="edit" />
                            </span>
                            <span>{t("Customize avatar")}</span>
                        </Trigger>
                    )}
                    {meters && self && !self.away ? (
                        <VoicePill
                            member={self}
                            meters={meters}
                            slot={slots[0]}
                            portrait={portrait}
                        >
                            {self.ready && <Icon name="check" />}
                        </VoicePill>
                    ) : (
                        self?.ready &&
                        !editing &&
                        !turning &&
                        !camera && (
                            <span className="ready">
                                <Icon name="check" />
                                {t("Ready")}
                            </span>
                        )
                    )}
                </Figure>
                {camera && (
                    <div
                        className="brief-glass"
                        ref={camera.glass}
                        aria-hidden="true"
                    >
                        <div ref={camera.screen} />
                    </div>
                )}
            </div>
            {layout && !editing && !turning && (
                <PartyPlaces
                    meters={meters}
                    slots={slots?.slice(1)}
                    figures={figures}
                    places={others}
                    size={size}
                    marker={layout.marker}
                    invite={invite}
                    select={onPerson}
                />
            )}
            {confirmation &&
                !editing &&
                !turning &&
                !camera &&
                !paused &&
                !hidden && <AvatarSaved message={confirmation} />}
            {editing && (
                <Wardrobe
                    outfit={outfit}
                    setOutfit={setDraft}
                    profile={wearingProfile}
                    // A pending model swap keeps the same dye and turn
                    // controls. The renderer applies their values on load.
                    preview={showModel ? renderer : null}
                    editProfile={onEditProfile}
                    save={save}
                    cancel={() => {
                        onSound?.("back");
                        onEditingChange(false);
                    }}
                    onSound={onSound}
                />
            )}
        </Stage>
    );
}

function ProfileFigure({
    camera,
    identity,
    hidden,
    covered,
    turning,
    gameFocus,
}: {
    camera?: BriefCamera;
    identity: LobbyAvatarIdentity & { avatar?: string };
    hidden: boolean;
    covered: boolean;
    turning: boolean;
    gameFocus: boolean;
}) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const preview =
        useRef<
            ReturnType<typeof import("./ProfilePreview").createProfilePreview>
        >();
    const state = useRef({ covered, turning, gameFocus, camera });
    state.current = { covered, turning, gameFocus, camera };
    const photo = useProfilePhoto(identity);
    const [ready, setReady] = useState(false);
    useEffect(() => {
        setReady(false);
        const request = new AbortController();
        void Promise.all([
            import("./ProfilePreview"),
            import("@features/lobby/avatarSelection"),
        ])
            .then(
                async ([{ createProfilePreview }, { resolveLobbyAvatar }]) => {
                    const avatar = await resolveLobbyAvatar(identity);
                    if (request.signal.aborted) return;
                    const stage = createProfilePreview(canvas.current, () => {
                        if (!request.signal.aborted) setReady(true);
                    });
                    preview.current = stage;
                    stage.present(state.current);
                    await stage.load(avatar.url, photo, request.signal);
                }
            )
            .catch(() => {
                // Keep the wardrobe accessible when the model is unavailable.
                if (!request.signal.aborted) {
                    setReady(false);
                    preview.current?.dispose();
                    preview.current = undefined;
                }
            });
        return () => {
            request.abort();
            preview.current?.dispose();
            preview.current = undefined;
        };
    }, [
        photo,
        identity?.avatarContractAddress,
        identity?.walletId,
        identity?.settings?.vrm,
        identity?.vrmUrl,
        identity?.VRM,
    ]);
    useEffect(
        () => preview.current?.present(state.current),
        [covered, turning, gameFocus, camera]
    );
    return (
        <>
            <canvas ref={canvas} aria-hidden="true" hidden={hidden || !ready} />
            {!ready && !hidden && (
                <img src={photo} alt="" data-profile-preview="" />
            )}
        </>
    );
}

function Wardrobe({
    profile,
    outfit,
    setOutfit,
    preview,
    editProfile,
    save,
    cancel,
    onSound,
}: {
    profile: boolean;
    outfit: Outfit;
    setOutfit(outfit: Outfit): void;
    preview: Renderer;
    editProfile?(): void;
    save(): void;
    cancel(): void;
    onSound?: Props["onSound"];
}) {
    const panel = useRef<HTMLElement>(null);
    const { t } = useCyberTranslation();
    const name = useHomeName();
    const angle = useRef(0);
    const drag = useRef<{ pointerId: number; x: number; start: number }>();
    const tintable = preview && characters.includes(outfit.character);

    useEffect(() => {
        if (panel.current.contains(document.activeElement)) return;
        const selected = panel.current.querySelector<HTMLButtonElement>(
            '[aria-pressed="true"]'
        );
        (selected || panel.current.querySelector("button")).focus({
            preventScroll: true,
        });
    }, []);

    function rotate(direction: number) {
        angle.current += (direction * Math.PI) / 4;
        preview?.turn(angle.current);
        onSound?.("move");
    }

    function navigate(event: React.KeyboardEvent<HTMLElement>) {
        const key = event.key.toLowerCase();
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        if (
            ![
                "escape",
                "s",
                "q",
                "e",
                "enter",
                "tab",
                "arrowleft",
                "arrowright",
                "arrowup",
                "arrowdown",
            ].includes(key)
        )
            return;
        event.preventDefault();
        event.stopPropagation();
        if (key === "escape") return cancel();
        if (key === "s") {
            if (!event.repeat) save();
            return;
        }
        if (key === "q" || key === "e") return rotate(key === "q" ? -1 : 1);

        const buttons = Array.from(panel.current.querySelectorAll("button"));
        const here = document.activeElement as HTMLButtonElement;
        if (key === "tab") {
            const step = event.shiftKey ? -1 : 1;
            buttons[
                (buttons.indexOf(here) + step + buttons.length) % buttons.length
            ].focus();
            return;
        }
        if (key === "enter") {
            if (event.repeat) return;
            here.click();
            if (here.hasAttribute("aria-pressed")) {
                const target =
                    here.dataset.row === "shirt" || !tintable
                        ? '[data-row="actions"]'
                        : '[data-row="shirt"][aria-pressed="true"]';
                panel.current.querySelector<HTMLButtonElement>(target)?.focus();
            }
            return;
        }
        // The console sends controller directions through the same handler.
        // A horizontal move previews the option. Vertical moves keep the draft.
        const rows = Array.from(
            new Set(buttons.map((button) => button.dataset.row))
        );
        const row = here.dataset.row;
        const current = buttons.filter((button) => button.dataset.row === row);
        const column = current.indexOf(here);
        const step = key === "arrowleft" || key === "arrowup" ? -1 : 1;
        if (key === "arrowleft" || key === "arrowright") {
            const target =
                current[(column + step + current.length) % current.length];
            target.focus();
            if (target.hasAttribute("aria-pressed")) target.click();
        } else {
            const next =
                rows[(rows.indexOf(row) + step + rows.length) % rows.length];
            const group = buttons.filter(
                (button) => button.dataset.row === next
            );
            const chosen = group.find(
                (button) => button.getAttribute("aria-pressed") === "true"
            );
            (
                chosen ||
                group[Math.floor((column * group.length) / current.length)]
            ).focus();
        }
        onSound?.("move");
    }

    return (
        <Editor
            role="dialog"
            data-wardrobe=""
            aria-modal="true"
            aria-labelledby="console-outfit-title"
            ref={panel}
            onKeyDown={navigate}
            onMouseDown={(event) => {
                if (!(event.target as Element).closest("button"))
                    event.preventDefault();
            }}
        >
            <div className="outfit-panel">
                <h2 id="console-outfit-title">{t("Your avatar")}</h2>
                <h3>
                    {t("Character")}{" "}
                    <span>
                        {profile ? t("Current avatar") : outfit.character.name}
                    </span>
                </h3>
                <div className="characters">
                    {characters.map((character, index) => (
                        <button
                            type="button"
                            key={character.id}
                            data-row={Math.floor(index / 4)}
                            aria-label={character.name}
                            aria-pressed={
                                !profile && outfit.character === character
                            }
                            onClick={(event) => {
                                setOutfit({ ...outfit, character });
                                if (event.detail) onSound?.("select");
                            }}
                        >
                            <img src={character.image} alt="" />
                        </button>
                    ))}
                </div>
                {tintable && (
                    <>
                        <h3>
                            {t("Shirt")}{" "}
                            <span>{t(shirts[outfit.shirt].name)}</span>
                        </h3>
                        <div className="shirts">
                            {shirts.map(({ name, paint }, shirt) => (
                                <button
                                    type="button"
                                    key={name}
                                    data-row="shirt"
                                    style={{ backgroundColor: paint }}
                                    title={t(name)}
                                    aria-label={t(name)}
                                    aria-pressed={outfit.shirt === shirt}
                                    onClick={(event) => {
                                        setOutfit({ ...outfit, shirt });
                                        if (event.detail) onSound?.("select");
                                    }}
                                >
                                    {!paint && <Icon name="refresh" />}
                                </button>
                            ))}
                        </div>
                    </>
                )}
                <div className="outfit-actions">
                    <ActionButton
                        data-row="actions"
                        aria-label={t("Save avatar")}
                        aria-keyshortcuts="S"
                        data-save=""
                        $variant="white"
                        $shape="pill"
                        onClick={save}
                    >
                        <Hint name="save" />
                        {t("Save")}
                    </ActionButton>
                    <ActionButton
                        data-row="actions"
                        $shape="pill"
                        onClick={cancel}
                        aria-keyshortcuts="Escape"
                    >
                        <Hint name="back" />
                        {t("Cancel")}
                    </ActionButton>
                </div>
            </div>
            {editProfile && (
                <button
                    type="button"
                    className="edit-name"
                    data-row="identity"
                    aria-label={t("Edit profile") + ", " + name}
                    aria-haspopup="dialog"
                    title={t("Edit profile")}
                    onClick={editProfile}
                >
                    <bdi>{name}</bdi>
                    <Icon name="edit" size={16} />
                </button>
            )}
            {preview && (
                <div className="turntable">
                    <ActionButton
                        data-row="turn"
                        aria-label={t("Turn left")}
                        aria-keyshortcuts="Q"
                        $shape="pill"
                        onClick={() => rotate(-1)}
                    >
                        <Icon name="chevron" />
                        <Hint name="sections" />
                    </ActionButton>
                    <span
                        aria-hidden="true"
                        onPointerDown={(event) => {
                            if (event.button !== 0 || drag.current) return;
                            drag.current = {
                                pointerId: event.pointerId,
                                x: event.clientX,
                                start: angle.current,
                            };
                            event.currentTarget.setPointerCapture(
                                event.pointerId
                            );
                        }}
                        onPointerMove={(event) => {
                            const origin = drag.current;
                            if (origin?.pointerId !== event.pointerId) return;
                            angle.current =
                                origin.start +
                                ((event.clientX - origin.x) * 4) /
                                    event.currentTarget.clientWidth;
                            preview.turn(angle.current, true);
                        }}
                        onLostPointerCapture={() => {
                            drag.current = undefined;
                        }}
                    />
                    <ActionButton
                        data-row="turn"
                        aria-label={t("Turn right")}
                        aria-keyshortcuts="E"
                        $shape="pill"
                        onClick={() => rotate(1)}
                    >
                        <Icon name="chevron" />
                        <Hint name="sections" part={1} />
                    </ActionButton>
                </div>
            )}
        </Editor>
    );
}
