/** @jest-environment node */
import { projectFiles } from "./download";
import { starter } from "./plan";

const template = {
    "package.json": JSON.stringify({
        name: "template",
        oncyber: { site: "oncyber", id: "template" },
    }),
    "game.json": JSON.stringify({ format: "world", name: "template" }),
    "src/game.js": "// unchanged",
    "index.html": "<title>Shared World</title>",
};

test("creator input stays in JSON and leaves reusable code and HTML intact", () => {
    const plan = { ...starter(), title: '“遊園地” / ${alert("x")}' };
    const files = projectFiles(template, plan, "world-1");
    expect(JSON.parse(files["public/plan.json"])).toEqual(plan);
    expect(JSON.parse(files["game.json"])).toEqual({
        name: plan.title,
        format: "world",
    });
    expect(JSON.parse(files["package.json"])).toEqual({
        name: "world-1",
        oncyber: { site: "oncyber", id: "world-1" },
    });
    expect(files["src/game.js"]).toBe(template["src/game.js"]);
    expect(files["index.html"]).toBe(template["index.html"]);
    expect(JSON.parse(template["game.json"]).name).toBe("template");
});

test.each([
    "../escape",
    "test\\escape",
    "name--1",
    "a-",
    "world-party",
    "x".repeat(33),
])("rejects invalid SDK id %s before constructing archive paths", (id) => {
    expect(() => projectFiles(template, starter(), id)).toThrow(/project id/);
});

test("validates even previously saved plans at export time", () => {
    const tampered = { ...starter(), code: "run()" };
    expect(() => projectFiles(template, tampered, "world-1")).toThrow(
        /Unknown field/
    );
});
