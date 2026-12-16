import * as THREE from "three";
import { domCanvas, tagStyle, type NameTagOptions } from "./tag.ts";

export interface CharacterTagOptions extends NameTagOptions {
    /** Leave the page's tap targets full size in a crowded view. */
    compact?: boolean;
    /** Pass a decoded, square portrait. A custom renderer owns its atlas. */
    portrait?: CanvasImageSource;
    touch?: boolean;
}

// Insets in ems from the right edge. Touch labels reserve no key space.
const keyboard = {
    width: 1.55,
    icons: [{ kind: "key", inset: 1.25 }],
} as const;
const touchOnly = { width: 0, icons: [] } as const;

function marks(touch: boolean) {
    return touch ? touchOnly : keyboard;
}

function paint(
    name: string,
    controls: ReturnType<typeof marks>,
    options: CharacterTagOptions
) {
    const { em, font, ink, fill } = tagStyle;
    const make = options.canvas ?? domCanvas;
    const probe = make(8, 8).getContext("2d");
    probe.font = font;
    let label = name;
    const max = 6;
    if (probe.measureText(label).width > max * em) {
        const chars = Array.from(label).slice(0, 32);
        do {
            label = chars.join("") + "…";
            chars.pop();
        } while (chars.length && probe.measureText(label).width > max * em);
    }
    const text = probe.measureText(label).width / em;
    const start = options.portrait ? 0.16 + 1.55 + 0.42 : 0.72;
    const width = start + text + controls.width + 0.72;
    const canvas = make(Math.ceil(width * em), Math.ceil(1.87 * em));
    const c = canvas.getContext("2d");
    c.scale(em, em);
    c.fillStyle = fill;
    c.beginPath();
    if (c.roundRect) c.roundRect(0, 0, width, 1.87, 0.935);
    else c.rect(0, 0, width, 1.87);
    c.fill();
    if (options.portrait) {
        c.save();
        c.beginPath();
        c.arc(0.935, 0.935, 0.775, 0, Math.PI * 2);
        c.clip();
        c.drawImage(options.portrait, 0.16, 0.16, 1.55, 1.55);
        c.restore();
    }
    c.fillStyle = ink;
    c.save();
    c.scale(1 / em, 1 / em);
    c.font = font;
    c.textBaseline = "middle";
    c.fillText(label, em * start, em * 0.96);
    c.restore();
    for (const icon of controls.icons) {
        c.save();
        c.translate(width - icon.inset, 0.935);
        c.fillStyle = ink;
        c.beginPath();
        c.arc(0, 0, 0.59, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = fill;
        c.lineWidth = 0.115;
        c.beginPath();
        c.moveTo(-0.24, -0.24);
        c.lineTo(0.24, -0.24);
        c.moveTo(0, -0.24);
        c.lineTo(0, 0.29);
        c.stroke();
        c.restore();
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return { map, width };
}

/**
 * A character's portrait, name and optional desktop T share one 3D anchor.
 * Attach it above the head. Call place for one chat target and update to fade.
 */
export function createCharacterTag(
    name: string,
    options: CharacterTagOptions = {}
) {
    const object = new THREE.Group();
    object.name = "character-tag";
    object.visible = false;
    const compact = options.compact ?? false;
    let touch = options.touch ?? false;
    let controls = marks(touch);
    const sprite =
        options.nameTagMode === "custom"
            ? null
            : new THREE.Sprite(
                  new THREE.SpriteMaterial({
                      transparent: true,
                      depthWrite: false,
                  })
              );
    let width = 0,
        alpha = 0;
    let disposed = false;
    if (sprite) {
        sprite.renderOrder = 10;
        object.add(sprite);
    }
    function size(ppm: number) {
        if (compact)
            return THREE.MathUtils.clamp(
                ppm * 0.11,
                touch ? 13 : 12,
                touch ? 14 : 13
            );
        return THREE.MathUtils.clamp(ppm * 0.145, touch ? 16 : 13, 17);
    }
    // Reuse the point. Read it synchronously when offering the character.
    const hit = { x: 0, y: 0, em: 0, talkWidth: 0, pixelsPerMetre: 0 };
    return {
        name,
        object,
        compact,
        get controls() {
            return controls;
        },
        get alpha() {
            return alpha;
        },
        size,
        /** Custom renderers report the finished chip width when the layout changes. */
        setPillWidth(ems: number) {
            if (!sprite && Number.isFinite(ems) && ems > 0) width = ems;
        },
        place(
            x: number,
            y: number,
            _viewportWidth: number,
            ppm: number,
            coarse = touch
        ) {
            const changed = touch !== coarse;
            if (changed) {
                touch = coarse;
                width = 0;
                controls = marks(touch);
            }
            const em = size(ppm);
            if (sprite && !disposed) {
                if (changed || !sprite.material.map) {
                    const next = paint(name, controls, options);
                    width = next.width;
                    sprite.material.map?.dispose();
                    sprite.material.map = next.map;
                    sprite.material.needsUpdate = true;
                }
                const unit = em / Math.max(1, ppm);
                sprite.scale.set(width * unit, 1.87 * unit, 1);
            }
            // A single centred button spans the whole pill, including the key.
            hit.x = x;
            hit.y = y;
            hit.talkWidth = width || 5.5;
            hit.em = em;
            hit.pixelsPerMetre = em / 0.081;
            return hit;
        },
        update(focused: boolean, seconds: number, immediate = false) {
            if (disposed) return false;
            alpha = immediate
                ? Number(focused)
                : THREE.MathUtils.damp(
                      alpha,
                      Number(focused),
                      focused ? 23 : 30,
                      seconds
                  );
            if (sprite) sprite.material.opacity = alpha;
            object.visible = alpha >= 0.01;
            return object.visible;
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            object.visible = false;
            object.removeFromParent();
            sprite?.material.map?.dispose();
            sprite?.material.dispose();
        },
    };
}

export type CharacterTag = ReturnType<typeof createCharacterTag>;
