/** @jest-environment jsdom */
import { renderToStaticMarkup } from "react-dom/server";
import { StarIcon, StarRating } from "./StarRating";

function render(value: number) {
    const view = document.createElement("div");
    view.innerHTML = renderToStaticMarkup(<StarRating value={value} />);
    return view;
}

it("labels the row once and fills only the fraction of the next star", () => {
    const view = render(3.25);
    const row = view.querySelector('[role="img"]');
    expect(row.getAttribute("aria-label")).toBe("3.3 out of 5 stars");
    const stars = row.querySelectorAll('svg[aria-hidden="true"]');
    expect(stars).toHaveLength(5);
    expect(row.querySelectorAll('path[opacity="1"]')).toHaveLength(3);
    expect(
        stars[3].querySelector("[clip-path]").getAttribute("clip-path")
    ).toBe("inset(0 75% 0 0)");
    expect(stars[4].querySelector("[clip-path]")).toBeNull();
});

it.each([
    [-1, 0],
    [0, 0],
    [4, 4],
    [5, 5],
    [6, 5],
])("keeps five stars for a score of %s", (score, full) => {
    const row = render(score);
    expect(row.querySelectorAll("svg")).toHaveLength(5);
    expect(row.querySelectorAll('path[opacity="1"]')).toHaveLength(full);
    expect(row.querySelector("[clip-path]")).toBeNull();
});

it("allows a specific label and sizes the same icon as a single star", () => {
    const view = document.createElement("div");
    view.innerHTML = renderToStaticMarkup(
        <StarRating value={5} size={18} label="Starting score" />
    );
    expect(view.querySelector('[aria-label="Starting score"]')).toBeTruthy();
    const star = renderToStaticMarkup(<StarIcon size={18} />);
    expect(view.querySelector("svg").outerHTML).toBe(star);
});
