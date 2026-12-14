/** @jest-environment node */
// Pages under pages/dev are internal test pages. Each must answer "not
// found" outside development. (This test lives outside pages/ because Next
// would build a test file there as a page.)
import { readdirSync, readFileSync } from "fs";
import path from "path";

jest.mock("@features/lobby/LobbyChat", () => ({
    __esModule: true,
    default: () => null,
    ConversationSocial: {},
}));
jest.mock("@features/lobby/LobbyConversationSurface", () => ({
    __esModule: true,
    default: () => null,
}));
jest.mock("@features/lobby/conversationStyles", () => ({
    conversationStyles: "",
}));
jest.mock("@styles/brand", () => ({ brandFoundation: "" }));

jest.mock("@features/games/GamePage", () => () => null);
jest.mock("@env", () => ({ nodeEnv: { GAME_COMMERCE: false } }));
jest.mock("@utils/serverside/BasicServerSideProps", () => ({
    BasicServerSideProps: jest.fn(),
}));

const DEV = path.join(__dirname, "..", "pages", "dev");
const GATE =
    /export function getServerSideProps\(\) \{\s*return process\.env\.NODE_ENV === "development"\s*\? \{ props: \{\} \}\s*: \{ notFound: true \};\s*\}/;

// A page that loads data on the server starts by turning everyone else away.
const EARLY_GATE =
    /export async function getServerSideProps\((?:context: GetServerSidePropsContext)?\) \{\s*if \(process\.env\.NODE_ENV !== "development"\) return \{ notFound: true \};/;

const pages = readdirSync(DEV).filter(
    (file) => /\.(tsx?|jsx?)$/.test(file) && !/\.test\./.test(file)
);

test.each(pages)("pages/dev/%s is not found outside development", (file) => {
    const source = readFileSync(path.join(DEV, file), "utf8");
    expect(GATE.test(source) || EARLY_GATE.test(source)).toBe(true);
});

describe("pages/dev/lobby-chat", () => {
    const env = process.env as Record<string, string>;
    const previous = env.NODE_ENV;
    afterEach(() => {
        env.NODE_ENV = previous;
    });

    test.each(["production", "test"])("is not found in %s", (mode) => {
        env.NODE_ENV = mode;
        const { getServerSideProps } = require("../pages/dev/lobby-chat");
        expect(getServerSideProps()).toEqual({ notFound: true });
    });

    test("renders in development", () => {
        env.NODE_ENV = "development";
        const { getServerSideProps } = require("../pages/dev/lobby-chat");
        expect(getServerSideProps()).toEqual({ props: {} });
    });
});

describe("pages/dev/lemonade", () => {
    const env = process.env as Record<string, string>;
    const previous = env.NODE_ENV;
    const { nodeEnv } = require("@env");
    const {
        BasicServerSideProps,
    } = require("@utils/serverside/BasicServerSideProps");
    const { getServerSideProps } = require("../pages/dev/lemonade");

    afterEach(() => {
        env.NODE_ENV = previous;
        nodeEnv.GAME_COMMERCE = false;
        BasicServerSideProps.mockReset();
    });

    test.each([
        ["production", true],
        ["test", true],
        ["development", false],
    ])(
        "returns 404 before reading the visitor in %s with commerce %s",
        async (mode, enabled) => {
            env.NODE_ENV = String(mode);
            nodeEnv.GAME_COMMERCE = enabled;
            await expect(getServerSideProps({})).resolves.toEqual({
                notFound: true,
            });
            expect(BasicServerSideProps).not.toHaveBeenCalled();
        }
    );

    test("keeps the signed-in visitor when testing checkout in development", async () => {
        env.NODE_ENV = "development";
        nodeEnv.GAME_COMMERCE = true;
        const visitor = jest
            .fn()
            .mockResolvedValue({ props: { userId: "player" } });
        BasicServerSideProps.mockReturnValue(visitor);
        const context = { req: {} };
        await expect(getServerSideProps(context)).resolves.toEqual({
            props: { userId: "player", lobbyWorld: true },
        });
        expect(visitor).toHaveBeenCalledWith(context);
    });
});
