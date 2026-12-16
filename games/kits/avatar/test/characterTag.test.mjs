import { test } from "node:test";
import assert from "node:assert/strict";
import { createCharacterTag } from "../src/index.ts";

test("a single centred chat target spans the name, portrait and desktop T", () => {
    for (const compact of [false, true]) {
        const tag = createCharacterTag("Fritzi", {
            nameTagMode: "custom",
            compact,
        });
        assert.equal(tag.object.children.length, 0);
        for (const touch of [false, true, false]) {
            tag.place(0.5, 0.25, 390, 100, touch);
            const controls = tag.controls;
            assert.deepEqual(
                controls.icons.map((icon) => icon.kind),
                touch ? [] : ["key"]
            );
            assert.equal(controls.width, touch ? 0 : 1.55);
            const width = 5.25 + controls.width;
            tag.setPillWidth(width);
            for (const ppm of [45, 80, 116, 400]) {
                for (const x of [0.05, 0.5, 0.95]) {
                    const hit = tag.place(x, 0.25, 390, ppm, touch);
                    assert.equal(hit.x, x);
                    assert.equal(hit.y, 0.25);
                    assert.equal(hit.talkWidth, width);
                    assert.equal(hit.em, tag.size(ppm));
                    assert.ok(
                        Math.abs(hit.pixelsPerMetre * 0.081 - hit.em) < 1e-6
                    );
                    assert.ok(
                        hit.em >= (compact ? 12 : 13) &&
                            hit.em <= (compact ? (touch ? 14 : 13) : 17)
                    );
                    assert.equal(tag.controls, controls);
                }
            }
        }
        tag.dispose();
    }
});

test("a tag fades on approach, reverses and can hide immediately for reply bubbles", () => {
    const tag = createCharacterTag("Guide", { nameTagMode: "custom" });
    assert.equal(tag.object.visible, false);
    assert.equal(tag.update(true, 1 / 60), true);
    const initial = tag.alpha;
    assert.ok(initial > 0 && initial < 1);
    tag.update(false, 1 / 60);
    assert.ok(tag.alpha > 0 && tag.alpha < initial);
    tag.update(true, 0, true);
    assert.equal(tag.alpha, 1);
    assert.equal(tag.update(false, 0, true), false);
    assert.equal(tag.alpha, 0);
    tag.dispose();
    assert.equal(tag.update(true, 0, true), false);
});

test("stock sprite reuses its texture and reports the complete width for short and long names", () => {
    let portraits = 0;
    const canvas = (width, height) => ({
        width,
        height,
        getContext() {
            return new Proxy(
                {
                    measureText: (s) => ({ width: s.length * 26 }),
                    drawImage() {
                        portraits++;
                    },
                },
                { get: (t, k) => t[k] ?? (() => {}) }
            );
        },
    });
    for (const name of ["Jo", "An unusually long name"]) {
        const tag = createCharacterTag(name, { canvas, portrait: {} });
        const [sprite] = tag.object.children;
        tag.update(true, 0, true);
        let disposed = 0;
        for (const touch of [false, true]) {
            const hit = tag.place(0.5, 0.3, 390, 100, touch);
            const map = sprite.material.map;
            map.addEventListener("dispose", () => disposed++);
            assert.ok(
                Math.abs(sprite.scale.x * 100 - hit.talkWidth * hit.em) < 1e-6
            );
            assert.equal(tag.controls.icons.length, touch ? 0 : 1);
            tag.place(0.4, 0.3, 390, 125, touch);
            assert.equal(sprite.material.map, map);
        }
        assert.equal(disposed, 1);
        tag.dispose();
        tag.dispose();
        assert.equal(disposed, 2);
    }
    assert.equal(portraits, 4);
});
