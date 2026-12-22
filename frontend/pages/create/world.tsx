import dynamic from "next/dynamic";
import Head from "next/head";
import type { GetServerSidePropsContext } from "next";
import { gamesPreviewEnabled } from "@features/games/gamesPreview";

const WorldBuilder = dynamic(() => import("@features/world-builder"), {
    ssr: false,
});

export default function CreateWorld() {
    return (
        <>
            <Head>
                <title>World builder — Oncyber</title>
                <meta name="robots" content="noindex" />
            </Head>
            <WorldBuilder />
        </>
    );
}

export async function getServerSideProps(context: GetServerSidePropsContext) {
    if (!gamesPreviewEnabled()) return { notFound: true };
    const { AuthServerSidePropsLite } = await import(
        "@utils/authServerSideProps"
    );
    return AuthServerSidePropsLite(async () => ({}))(context);
}
