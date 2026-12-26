import { useCyberTranslation } from "@components/context/I18nContext";
import type { GetServerSideProps } from "next";
import Head from "next/head";
import { useContext, useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { UserContext } from "@components/context/UserContext";
import { baseTokens as base } from "@styles/tokens";
import { hasGameLogin } from "@utils/auth/gameLogin";
import { BasicServerSideProps } from "@utils/serverside/BasicServerSideProps";
import { loadGameRoute } from "@features/games/gameRouteServer";
import { PARK } from "@features/games/townsfolk/npcCast";
import { LOCAL_RELEASES_PATH } from "@features/games/publish/gameRelease";
import { signedInAccount } from "@features/games/saved/savedDataBridge";
import CommerceSignIn from "@features/games/commerce/CommerceSignIn";
import { CheckoutBrand } from "@features/games/commerce/mainnet/CheckoutBrand";
import { MainnetCheckout } from "@features/games/commerce/mainnet/MainnetCheckout";
import { listenForCheckout } from "@features/games/commerce/mainnet/checkoutChannel";
import {
    tempoOrigin,
    tempoPrivyApp,
    tempoEmbeddedEnabled,
} from "@features/games/commerce/mainnet/serverConfig";
import { ORIGIN } from "@features/games/commerce/mainnet/terms";
import type { Offer } from "@features/games/commerce/social/bridge";

// The initiating site cannot choose the account, product, recipient or chain.
// Check the promoted release on this deployment independently of the opener.
export const getServerSideProps: GetServerSideProps = async (context) => {
    const { req, res, query } = context;
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (
        req.method !== "GET" ||
        Object.keys(query).length ||
        req.headers.host !== new URL(ORIGIN).host ||
        tempoOrigin(process.env) !== ORIGIN ||
        !tempoEmbeddedEnabled(process.env) ||
        process.env.LUNA_SHARED_BUILD === "0"
    )
        return { notFound: true };
    const route = await loadGameRoute(PARK);
    const frame = route?.frame;
    if (
        !route?.game.registered ||
        route.game.id !== PARK ||
        route.killSwitch.paused ||
        frame?.source !== "hosted" ||
        !frame.release ||
        frame.preview !== undefined ||
        frame.src !==
            `${LOCAL_RELEASES_PATH}/${PARK}/${frame.release}/index.html` ||
        !frame.hostFeatures?.includes("commerce")
    )
        return { notFound: true };
    if (
        !tempoPrivyApp(process.env) ||
        !process.env.PRIVY_GAME_JWT_PRIVATE_KEY?.trim() ||
        !(process.env.PRIVY_GAME_SESSION_KEY?.length >= 32)
    )
        return { props: { paused: true } };
    const visitor = await BasicServerSideProps()(context);
    if ("props" in visitor) {
        const login = visitor.props;
        if (
            login.authenticated &&
            "userId" in login &&
            typeof login.userId === "string" &&
            hasGameLogin(req.cookies, login.userId)
        )
            return { props: login };
    }
    return { props: { authenticated: false } };
};

const Surface = styled.main`
    position: fixed;
    inset: 0;
    display: grid;
    place-items: center;
    overflow-y: auto;
    padding: 24px;
    font-family: ${base.font.sans};
    color: ${base.color.ink};
    background: ${base.color.black};
    > section {
        display: grid;
        width: min(100%, 320px);
        gap: 18px;
    }
    h1,
    p {
        margin: 0;
        line-height: 1.35;
    }
    h1 {
        font-size: 22px;
        font-weight: ${base.font.weight.medium};
    }
    p {
        color: ${base.color.secondary};
        font-size: ${base.font.size.body}px;
    }
    .primary {
        width: 100%;
        background: ${base.color.paper};
        color: ${base.color.paperInk};
        font-weight: ${base.font.weight.medium};
        padding: 14px;
        border-radius: ${base.radius.inset}px;
        cursor: pointer;
    }
    .primary:disabled {
        opacity: 0.6;
    }
`;

export default function HostedCheckout({ paused }: { paused?: boolean }) {
    const { t } = useCyberTranslation();
    const user = useContext(UserContext);
    const account = signedInAccount(user);
    const payer = useRef<string>();
    const [offer, setOffer] = useState<Offer>();
    const [ended, end] = useState(false);
    useEffect(
        () =>
            listenForCheckout(
                ORIGIN,
                (order) => {
                    setOffer({
                        ...order,
                        finish(result) {
                            order.finish(result);
                            if (
                                !result.ok &&
                                (result.reason === "unavailable" ||
                                    result.reason === "busy")
                            )
                                end(true);
                        },
                    });
                },
                () => end(true)
            ),
        []
    );
    const close = () => {
        offer?.finish({ ok: false, reason: "cancelled" });
        end(true);
        window.close();
    };
    const changed = payer.current && payer.current !== account;
    useEffect(() => {
        if (changed) {
            offer?.finish({ ok: false, reason: "cancelled" });
            end(true);
        } else if (offer && account) payer.current = account;
    }, [changed, offer, account]);
    const reviewing = offer && !ended && !changed && !paused && account;
    return (
        <>
            <Head>
                <title>
                    {t("PAYMENT_FOR", { item: "Luna Luna" })} · Oncyber
                </title>
                <meta name="robots" content="noindex,nofollow" />
            </Head>
            <Surface>
                {!reviewing && (
                    <section>
                        <CheckoutBrand busy={!ended && !offer} />
                        {ended ? (
                            <p>Return to the lemonade stand to pay.</p>
                        ) : !offer ? (
                            <p>Connecting to Luna Luna…</p>
                        ) : paused ? (
                            <p>
                                Game payments are paused. No funds were moved.
                            </p>
                        ) : (
                            <>
                                <h1>Sign in to Oncyber</h1>
                                <p>
                                    Review a 2¢ lemonade in Luna Luna 1987.
                                    You’ll confirm before paying.
                                </p>
                                <CommerceSignIn />
                            </>
                        )}
                        {offer && (
                            <button className="primary" onClick={close}>
                                Back to game
                            </button>
                        )}
                    </section>
                )}
            </Surface>
            {reviewing && (
                <MainnetCheckout
                    account={account}
                    hostedOffer={offer}
                    hostedUsername={user.userData?.username}
                    onClose={close}
                />
            )}
        </>
    );
}
