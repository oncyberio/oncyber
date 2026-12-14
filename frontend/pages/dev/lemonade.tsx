import type { GetServerSidePropsContext } from "next";
import GamePage from "@features/games/GamePage";
import { nodeEnv } from "@env";
import { BasicServerSideProps } from "@utils/serverside/BasicServerSideProps";
import manifest from "../../../scripts/games/fixtures/lemonade/game.json";

/** Local checkout exercise for the real game frame. See docs/games/commerce.md. */
export default function Lemonade() {
    return (
        <GamePage
            game={{
                id: "lemonade-test",
                title: manifest.name,
                commerce: manifest.commerce,
                tagline: "Open a bottle",
                description: "A lemonade counter for testing game purchases.",
                thumbnail: "/game-media/lemonade.webp",
                players: { min: 1, max: 1 },
                partySizes: [],
                devices: ["desktop", "phone"],
                tags: [],
                room: null,
                relay: false,
                crowdLabel: "",
            }}
        />
    );
}

export async function getServerSideProps(context: GetServerSidePropsContext) {
    if (process.env.NODE_ENV !== "development") return { notFound: true };
    if (!nodeEnv.GAME_COMMERCE) return { notFound: true };
    const visitor = await BasicServerSideProps()(context);
    return {
        props: {
            ...("props" in visitor ? visitor.props : {}),
            lobbyWorld: true,
        },
    };
}
