/** @jest-environment jsdom */
import React from "react";
import { createRoot } from "react-dom/client";
import { Simulate } from "react-dom/test-utils";
import ExperienceCard, { CoverImage, localizeCardText } from "./ExperienceCard";
import { translate } from "locales/language";
import { BUILD_CARDS } from "../buildOptions";
import { fallbackCover } from "../coverSources";
const act = (React as any).act;
(global as any).IS_REACT_ACT_ENVIRONMENT = true;
jest.mock("@components/InAppLink", () => ({
    __esModule: true,
    default: ({ children, href }) =>
        require("react").cloneElement(children, { href }),
}));
jest.mock("../activity", () => {
    const signal = jest.fn();
    return { useActivitySignal: () => signal };
});
let root: ReturnType<typeof createRoot>, container: HTMLDivElement;
beforeEach(() => {
    (global as any).IntersectionObserver = class {
        observe() {}
        disconnect() {}
    };
    container = document.createElement("div");
    root = createRoot(container);
});
afterEach(() => act(() => root.unmount()));
function render(imageUrls: string[]) {
    act(() =>
        root.render(
            <CoverImage
                card={
                    {
                        ...BUILD_CARDS[0],
                        imageUrls,
                        panoramaUrl: "/360.jpg",
                    } as any
                }
            />
        )
    );
}
it("uses a placeholder rather than a 360 capture when no ordinary cover is available", () => {
    render([]);
    expect(container.querySelector("img").getAttribute("src")).toBe(
        fallbackCover(BUILD_CARDS[0].id)
    );
});
it("tracks failed covers by URL so refreshed search metadata does not inherit an old fallback index", () => {
    render(["/broken.jpg", "/fallback.jpg"]);
    act(() => Simulate.error(container.querySelector("img")));
    expect(container.querySelector("img").getAttribute("src")).toBe(
        "/fallback.jpg"
    );
    render(["/fresh.jpg"]);
    expect(container.querySelector("img").getAttribute("src")).toBe(
        "/fresh.jpg"
    );
    act(() => Simulate.error(container.querySelector("img")));
    expect(container.querySelector("img").getAttribute("src")).toBe(
        fallbackCover(BUILD_CARDS[0].id)
    );
});

it("shows availability on the card", () => {
    const card = {
        ...BUILD_CARDS[0],
        id: "template-room",
        templateStatus: "uncollected" as const,
        actionLabel: "View gallery details",
    };
    act(() => root.render(<ExperienceCard card={card} />));
    const element = container.querySelector(
        '[data-template-status="uncollected"]'
    );
    expect(element.getAttribute("aria-description")).toBe("Not collected");
    expect(element.querySelector(".template-pill").textContent).toBe(
        "Not collected"
    );
});

it("draws its own picture, and a collage when the card has several covers", () => {
    const card = { ...BUILD_CARDS[0], imageUrls: ["/one.jpg"] };
    act(() => root.render(<ExperienceCard card={card} />));
    expect(container.querySelector("img").getAttribute("src")).toBe("/one.jpg");
    expect(container.querySelector(".collage-cover")).toBeNull();

    const many = { ...card, collage: ["/a.jpg", "/b.jpg", "/c.jpg"] };
    // Off screen, the collage names no picture yet.
    let show: () => void;
    (global as any).IntersectionObserver = class {
        constructor(callback) {
            show = () => callback([{ isIntersecting: true }]);
        }
        observe() {}
        disconnect() {}
    };
    act(() => root.render(<ExperienceCard card={many} />));
    const collage = container.querySelector(".collage-cover");
    expect(
        [...collage.querySelectorAll("image")].map((image) =>
            image.getAttribute("href")
        )
    ).toEqual([null, null, null]);
    act(() => show());
    expect(
        [...collage.querySelectorAll("image")].map((image) =>
            image.getAttribute("href")
        )
    ).toEqual(["/a.jpg", "/b.jpg", "/c.jpg"]);
    // A white rule between each pair of strips.
    expect(collage.querySelectorAll("line")).toHaveLength(2);

    // A cover that fails gives its place up; under two, the plain cover.
    act(() => Simulate.error(collage.querySelector("image")));
    expect(container.querySelectorAll(".collage-cover image")).toHaveLength(2);
    act(() => Simulate.error(container.querySelector(".collage-cover image")));
    expect(container.querySelector(".collage-cover")).toBeNull();
    expect(container.querySelector("img").getAttribute("src")).toBe("/one.jpg");
});

it.each([false, true])(
    "shows destination publication status at either density (featured=%s)",
    (featured) => {
        const card = {
            ...BUILD_CARDS[0],
            id: "destination-room",
            title: "My gallery",
            destinationStatus: "Published",
            buildStatus: "Ethereum · Community",
            actionLabel: "Manage My gallery",
            href: "/destinations/room",
        };
        act(() =>
            root.render(<ExperienceCard card={card} featured={featured} />)
        );
        const element = container.querySelector(
            '[data-destination-status="Published"]'
        );
        expect(element.getAttribute("aria-label")).toBe("Manage My gallery");
        expect(element.getAttribute("aria-description")).toBe("Published");
        expect(element.querySelector(".template-pill").textContent).toBe(
            "Published"
        );
        expect(element.textContent).not.toContain("visits");
    }
);

it("shows a loading state on the template being opened", () => {
    const card = {
        ...BUILD_CARDS[0],
        id: "template-room",
        templateStatus: "free" as const,
    };
    act(() => root.render(<ExperienceCard card={card} />));
    expect(container.querySelector(".card-loading")).toBeNull();
    act(() =>
        root.render(<ExperienceCard card={{ ...card, opening: true }} />)
    );
    const element = container.querySelector("[data-opening]");
    expect(element.getAttribute("aria-busy")).toBe("true");
    expect(element.querySelector('[role="status"]').textContent).toBe(
        "Creating your space…"
    );
});

it('labels a world card with its title, then "by @{creator}"', () => {
    act(() =>
        root.render(
            <ExperienceCard
                card={
                    {
                        id: "w1",
                        title: "Night Garden",
                        creator: "@mira",
                        room: "void",
                        href: "/night-garden",
                        imageUrls: ["/cover.jpg"],
                        visits: 12,
                    } as any
                }
            />
        )
    );
    expect(container.querySelector("h2").textContent).toBe("Night Garden");
    expect(container.querySelector(".card-meta span").textContent).toBe(
        "by @mira"
    );
});

test("card labels keep names and counts while the phrase is translated", () => {
    const es = (key: string, values?: Record<string, string>) =>
        translate("es", key, values);
    expect(localizeCardText("Open Show all 3 in Studio", es)).toBe(
        "Abrir Show all 3 en Studio"
    );
    expect(localizeCardText("Show all 12 of your drafts", es)).toBe(
        "Ver tus 12 borradores"
    );
    expect(localizeCardText("+4 more", es)).toBe("+4 más");
    expect(localizeCardText("1.2K visits", es)).toBe("1.2K visitas");
    expect(localizeCardText("Continue editing", es)).toBe("Seguir editando");
    expect(localizeCardText(undefined, es)).toBeUndefined();
});

it.each(["hotfoot", "hoop3000"])(
    "falls back to the real %s artwork on a missing release cover",
    (id) => {
        const card = {
            ...BUILD_CARDS[0],
            id: "game-" + id,
            href: "/games/" + id,
            imageUrls: ["/missing.jpg"],
        };
        act(() => root.render(<CoverImage card={card as any} onStage />));
        const image = container.querySelector("img");
        act(() => Simulate.error(image));
        expect(image.getAttribute("src")).toBe(
            `/console-home/screens/${id}.webp`
        );
    }
);
