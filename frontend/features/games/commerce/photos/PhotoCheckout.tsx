import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { PHOTO_CENTS } from "../mainnet/terms";
import { printTicket } from "../../../../../games/runtime/src/momentPrint";
import type { BirdDeposit } from "../../birdwatch/BirdFundingSheet";
import { balanceChanged } from "../accountWallet";
import { recordPhoto } from "../mainnet/history";
import { relayRecipient } from "../mainnet/relayFunding";
import type { FundingProfile } from "../mainnet/useFundingSource";
import type { BirdVisit } from "../mainnet/visit";
import { mountMomentPreview } from "../moments/bridge";
import { decodePrint, keepPrint, takePrint } from "../moments/handoff";
import { followPhoto, orderPhoto, photoStand, tendPhotos } from "./client";
import type { PhotoStand, Round } from "./photo";
import { photoPrice, PhotoSheet, type Photo } from "./PhotoSheet";
import { photoPurchase } from "./purchase";

type Props = {
    frame: RefObject<HTMLIFrameElement>;
    /** Which of the game's documents is loaded. A new one is told again. */
    generation: number;
    account?: string;
    /** Whether that account is a guest's, which signing in replaces. */
    anonymous?: boolean;
    birdVisit: RefObject<BirdVisit>;
    fundingProfile?: FundingProfile;
    /** Whether something else has the screen. */
    busy: () => boolean;
    onBusyChange: (visible: boolean) => void;
    /** Told once photos are really sold here, open right now or not. */
    onShop: () => void;
};
type Review = ReturnType<BirdVisit["openBirdReview"]>;
type Client = Awaited<ReturnType<Review["connect"]>>;
type Opened = { photo: Photo; close: () => void };

const minutes = 60_000;

/** A page in the background doesn't ask. */
function inFront(signal: AbortSignal) {
    return new Promise<void>((resolve) => {
        const look = () => {
            if (document.hidden && !signal.aborted) return;
            document.removeEventListener("visibilitychange", look);
            resolve();
        };
        document.addEventListener("visibilitychange", look);
        signal.addEventListener("abort", look, { once: true });
        look();
    });
}

/**
 * Whether photos are minted right now. Every page that asks also helps
 * finish what others left behind, so the shop needs nobody to run it.
 */
function useStand() {
    const [stand, set] = useState<PhotoStand>();
    useEffect(() => {
        const task = new AbortController();
        const { signal } = task;
        let timer: ReturnType<typeof setTimeout>;
        async function look() {
            let next: PhotoStand | undefined;
            await inFront(signal);
            try {
                next = await photoStand(signal);
                if (signal.aborted) return;
                set(next);
                if (next.waiting) await tendPhotos(signal);
            } catch {
                // Without an answer, what was true a moment ago stays.
            }
            if (signal.aborted) return;
            timer = setTimeout(
                look,
                next?.waiting
                    ? minutes / 3
                    : next?.ready
                    ? 5 * minutes
                    : 2 * minutes
            );
        }
        void look();
        return () => {
            task.abort();
            clearTimeout(timer);
        };
    }, []);
    return stand;
}

/** The middle of the picture, small enough for the header. */
function thumbnail(card: HTMLCanvasElement) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 144;
    canvas.getContext("2d")?.drawImage(card, 232, 80, 600, 600, 0, 0, 144, 144);
    return canvas.toDataURL("image/png");
}

/**
 * The photos of one visit. It borrows the wallet from the lemonade stand
 * while a sheet is open. A photo that is paid for belongs to the visit: its
 * sheet can close, and the header says when it is minted.
 */
function photoShop(
    source: HTMLIFrameElement,
    account: string | undefined,
    birdVisit: RefObject<BirdVisit>,
    show: (opened?: Opened) => void
) {
    let lifetime = new AbortController();
    let park: Review;
    let link: { park: Review; client: Promise<Client> } | undefined;
    let open: Photo | undefined;
    const prints: Photo[] = [];

    async function connect() {
        const own = park;
        if (!own) throw Error("inactive");
        if (link?.park === own) {
            const client = await link.client.catch(() => undefined);
            if (client && own.current(client.wallet)) return client;
            if (park !== own) throw Error("inactive");
        }
        link = { park: own, client: own.connect(lifetime.signal) };
        return link.client;
    }

    function sell(image: string, small: string, round: Round): Photo {
        // The same card opened again goes on where it was, so nobody pays
        // for it twice.
        const known = prints.find((photo) => photo.image === image);
        if (known) return known;
        const purchase = photoPurchase({
            create: (signal) => orderPhoto(image, round, signal),
            follow: followPhoto,
            async connect() {
                const own = park;
                const { wallet, balance, photoPaid } = await connect();
                if (!wallet.photo) throw Error("unavailable");
                return {
                    balance,
                    paid: photoPaid,
                    pay: (order, signal, beforeBroadcast, allow) =>
                        wallet.photo(
                            order,
                            signal,
                            beforeBroadcast,
                            () => allow() && own.current(wallet)
                        ),
                };
            },
        });
        const photo = { image, small, round, purchase };
        let last = purchase.progress().step;
        purchase.subscribe(() => {
            const { step, payment } = purchase.progress();
            if (step === last) return;
            last = step;
            if (step === "paid") {
                balanceChanged();
                void recordPhoto(account, payment);
            }
            report(photo);
        });
        prints.unshift(photo);
        prints.length = Math.min(prints.length, 3);
        return photo;
    }

    const headers = new Map<Photo, ReturnType<BirdVisit["followBird"]>>();
    /** Says in the header how it is going, for somebody who has walked on. */
    function report(photo: Photo) {
        const { step } = photo.purchase.progress();
        if (step === "checking" && !headers.has(photo))
            headers.set(photo, birdVisit.current?.followBird("your photo"));
        const header = headers.get(photo);
        if (!header) return;
        const shown = open === photo;
        header.status(
            shown
                ? undefined
                : step === "checking"
                ? "Paying for your photo…"
                : step === "paid"
                ? "Minting your photo…"
                : undefined
        );
        if (step === "checking" || step === "paid") return;
        headers.delete(photo);
        header.end();
        // Whoever still has the sheet open has just read it there.
        if (shown) return;
        header.tell(
            step === "minted"
                ? { name: "Photo", price: photoPrice, image: photo.small }
                : "Your photo wasn’t minted. Nothing was charged."
        );
    }

    /** Throws when the lemonade stand is in the middle of something. */
    function present(
        card: HTMLCanvasElement,
        round: Round,
        close: (result?: "collected") => void
    ) {
        if (account) {
            park = birdVisit.current?.openBirdReview();
            if (!park) throw Error("busy");
        }
        const image = card.toDataURL("image/png");
        const small = thumbnail(card);
        card.width = card.height = 0;
        const photo = account
            ? sell(image, small, round)
            : { image, small, round };
        const { purchase } = photo;
        open = photo;
        const was = source.inert;
        source.inert = true;
        document.exitPointerLock?.();
        show({
            photo,
            close() {
                const step = purchase?.progress().step;
                close(
                    step === "paid" || step === "minted"
                        ? "collected"
                        : undefined
                );
            },
        });
        if (purchase) {
            void purchase.prepare();
            report(photo);
        }
        return () => {
            open = undefined;
            show(undefined);
            if (purchase) {
                purchase.leave();
                report(photo);
            }
            park?.release();
            park = undefined;
            source.inert = was;
        };
    }

    return {
        present,
        async addFunds(signal: AbortSignal): Promise<BirdDeposit> {
            const own = park;
            const { wallet } = await connect();
            const funding = own.funding?.(wallet);
            if (!funding || !relayRecipient(wallet.address))
                throw Error("funding-unavailable");
            const balance = await funding.readBalance();
            if (signal.aborted || !own.current(wallet)) throw Error("inactive");
            return { ...funding, owner: wallet.address, balance };
        },
        /** The page is put away. It may come back, without the wallet. */
        rest() {
            lifetime.abort();
            lifetime = new AbortController();
            link = undefined;
        },
        end() {
            lifetime.abort();
            for (const { purchase } of prints) purchase.end();
        },
    };
}

/** Sells the photos of the park's shooting gallery as NFTs. */
export function PhotoCheckout({
    frame,
    generation,
    account,
    anonymous,
    birdVisit,
    fundingProfile,
    busy,
    onBusyChange,
    onShop,
}: Props) {
    const stand = useStand();
    const [opened, show] = useState<Opened>();
    const shop = useRef<ReturnType<typeof photoShop>>();
    const occupied = useRef(busy);
    occupied.current = busy;
    // A guest's photo stays while they sign in, in this page or the next one.
    const kept = useRef<Photo>();
    const exists = !!stand?.collection;
    useEffect(() => {
        if (exists) onShop();
    }, [exists, onShop]);

    useEffect(() => {
        const mine = photoShop(frame.current, account, birdVisit, show);
        shop.current = mine;
        window.addEventListener("pagehide", mine.rest);
        return () => {
            window.removeEventListener("pagehide", mine.rest);
            mine.end();
        };
    }, [frame, account, birdVisit]);

    // An open sheet isn't taken away when the shop closes for a moment.
    const selling = !!stand?.ready || !!opened;
    useEffect(() => {
        const source = frame.current;
        if (!selling || !source) return;
        const pause = () => {
            onBusyChange(true);
            return () => onBusyChange(false);
        };
        const present = shop.current.present;
        const detach = mountMomentPreview({
            frame: source,
            cents: PHOTO_CENTS,
            busy: () => occupied.current(),
            pause,
            present(bitmap, round, close) {
                const card = document.createElement("canvas");
                printTicket(card, bitmap, round.score, round.cans);
                return present(card, round, close);
            },
        });
        const saved = account && (takePrint(account) ?? guestPrint());
        kept.current = undefined;
        const putBack = saved && takeBack(saved, source, pause, present);
        return () => {
            if (putBack) putBack();
            detach();
        };
    }, [frame, generation, account, birdVisit, selling, onBusyChange]);

    function guestPrint() {
        const photo = kept.current;
        return photo && { png: photo.image, offer: photo.round };
    }
    /** Opens the photo of somebody who had to sign in for it. */
    function takeBack(
        saved: NonNullable<ReturnType<typeof guestPrint>>,
        source: HTMLIFrameElement,
        pause: () => () => void,
        present: ReturnType<typeof photoShop>["present"]
    ) {
        let timer: ReturnType<typeof setTimeout>;
        let remove: (() => void) | undefined;
        let over = false;
        const close = () => {
            over = true;
            clearTimeout(timer);
            remove?.();
            remove = undefined;
        };
        void decodePrint(saved.png).then((card) => {
            let tries = 40;
            // The lemonade stand is still opening. It lends the wallet when
            // it is done, and only to the game that has the focus.
            function open() {
                if (over) return;
                if (!occupied.current() && !document.hidden)
                    try {
                        source.focus({ preventScroll: true });
                        const take = present(card, saved.offer, () => {
                            close();
                            if (source.isConnected && !document.hidden)
                                source.focus({ preventScroll: true });
                        });
                        const resume = pause();
                        remove = () => {
                            take();
                            resume();
                        };
                        return;
                    } catch {
                        // Not yet.
                    }
                if (tries--) timer = setTimeout(open, 500);
            }
            open();
        }, close);
        return close;
    }

    if (!opened) return null;
    const { photo, close } = opened;
    if (!photo.purchase) kept.current = photo;
    return createPortal(
        <PhotoSheet
            photo={photo}
            account={account}
            profile={fundingProfile}
            addFunds={(signal) => shop.current.addFunds(signal)}
            onAccount={(next) => {
                keepPrint(next, photo.image, photo.round);
                if (anonymous) window.location.reload();
            }}
            close={() => {
                kept.current = undefined;
                close();
            }}
        />,
        document.body
    );
}
