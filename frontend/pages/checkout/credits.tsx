import { useContext, useState, useEffect, useRef } from "react";
import type { GetServerSideProps } from "next";
import Head from "next/head";
import styled from "styled-components";
import { UserContext } from "@components/context/UserContext";
import { BasicServerSideProps } from "@utils/serverside/BasicServerSideProps";
import { signedInAccount } from "@features/games/saved/savedDataBridge";
import { creditHost } from "@features/games/commerce/mainnet/creditHost";
import { CheckoutBrand } from "@features/games/commerce/mainnet/CheckoutBrand";
import CreditSheet from "@features/games/commerce/mainnet/CreditSheet";
import CommerceSignIn from "@features/games/commerce/CommerceSignIn";
import { ConfirmAccount } from "@features/games/commerce/ConfirmAccount";
import type { CreditAccess, CreditApi } from "@features/world-builder/credits";
import { brandFoundation } from "@styles/brand";
import { baseTokens as base, landingTokens as landing } from "@styles/tokens";

export const getServerSideProps: GetServerSideProps = async (context) => {
    const { req, res, query } = context;
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    const origin = creditHost(process.env);
    if (
        !origin ||
        req.method !== "GET" ||
        Object.keys(query).length ||
        req.headers.host !== new URL(origin).host
    )
        return { notFound: true };
    const visitor = await BasicServerSideProps()(context);
    return "props" in visitor
        ? { props: visitor.props }
        : { props: { authenticated: false } };
};

const Surface = styled.main`
    ${brandFoundation}
    position:fixed;
    inset: 0;
    display: grid;
    place-items: center;
    overflow: auto;
    padding: 24px;
    background: ${landing.console.background};
    color: ${base.color.ink};
    & > section {
        display: grid;
        gap: 20px;
        width: min(100%, 350px);
    }
    h1 {
        font-size: clamp(30px, 6vw, 46px);
        font-weight: 500;
        line-height: 1.08;
        letter-spacing: -0.04em;
        margin: 0;
    }
    p {
        margin: 0;
        color: ${base.color.secondary};
        font-size: 16px;
        line-height: 1.4;
    }
    .actions {
        display: grid;
        gap: 10px;
    }
    .primary,
    .link {
        min-height: 48px;
        font: inherit;
        font-weight: 500;
        cursor: pointer;
        border: none;
        border-radius: 99px;
        padding: 0 18px;
    }
    .primary {
        background: ${base.color.paper};
        color: ${base.color.paperInk};
    }
    .link {
        background: transparent;
        color: ${base.color.ink};
    }
`;

export default function WalletPage() {
    const account = signedInAccount(useContext(UserContext));
    const [visit, setVisit] = useState("");
    const [ended, end] = useState(false);
    const [invalid, fail] = useState(false);
    useEffect(() => {
        const value = location.hash.slice(1);
        if (
            window !== window.top ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
                value
            )
        )
            fail(true);
        else setVisit(value);
    }, []);
    const close = () => {
        end(true);
        window.close();
    };
    return (
        <>
            <Head>
                <title>AI credits · Oncyber</title>
                <meta name="robots" content="noindex,nofollow" />
            </Head>
            <Surface>
                {ended || invalid ? (
                    <section>
                        <CheckoutBrand busy={false} />
                        <h1>Return to Cloud Maker</h1>
                        <p>Open AI credits there to review a purchase.</p>
                    </section>
                ) : !visit ? (
                    <p>Opening wallet…</p>
                ) : !account ? (
                    <section>
                        <CheckoutBrand busy={false} />
                        <h1>Sign in to your game wallet</h1>
                        <p>
                            Use the same Oncyber account as Cloud Maker. You’ll
                            review the amount before paying.
                        </p>
                        <CommerceSignIn />
                        <button className="link" onClick={close}>
                            Cancel
                        </button>
                    </section>
                ) : (
                    <Wallet key={account} {...{ account, visit, close }} />
                )}
            </Surface>
        </>
    );
}

function Wallet({
    account,
    visit,
    close,
}: {
    account: string;
    visit: string;
    close: () => void;
}) {
    const [access, set] = useState<CreditAccess>();
    const [confirm, ask] = useState(false);
    const [failed, fail] = useState(false);
    const sequence = useRef(0);
    async function request(action: string, input: object) {
        const response = await fetch("/api/commerce/credits", {
            method: "POST",
            mode: "same-origin",
            credentials: "same-origin",
            cache: "no-store",
            redirect: "error",
            headers: {
                "Content-Type": "application/json",
                "X-OC-Credits": "1",
            },
            body: JSON.stringify({ ...input, action, visit }),
            signal: AbortSignal.timeout(30000),
        });
        if (!response.ok) throw Error(String(response.status));
        return response.json();
    }
    const api: CreditApi = {
        order: (payload) => request("order", payload),
        confirm: (payload) => request("confirm", payload),
        abandon: (payload) => request("abandon", payload),
    };
    async function refresh() {
        const token = ++sequence.current;
        try {
            const next = await request("access", { expectedAccount: account });
            if (token !== sequence.current) return;
            set(next);
            ask(false);
            fail(false);
        } catch (e) {
            if (token !== sequence.current) return;
            if ((e as Error).message === "401") {
                set(undefined);
                ask(true);
            } else fail(true);
        }
    }
    useEffect(() => {
        void refresh();
        return () => {
            sequence.current++;
        };
    }, []);
    return access ? (
        <CreditSheet
            {...{ account, api, access, refresh, close }}
            offline={failed}
        />
    ) : (
        <section>
            <CheckoutBrand busy={!confirm && !failed} />
            {confirm ? (
                <ConfirmAccount
                    account={account}
                    onConfirmed={() => void refresh()}
                />
            ) : failed ? (
                <>
                    <h1>Reopen AI credits</h1>
                    <p>
                        Make sure you’re signed in to the same account on both
                        tabs. Then open credits again in Cloud Maker.
                    </p>
                    <button className="primary" onClick={() => void refresh()}>
                        Try again
                    </button>
                </>
            ) : (
                <p>Checking your account…</p>
            )}
            <button className="link" onClick={close}>
                Back to creator
            </button>
        </section>
    );
}
