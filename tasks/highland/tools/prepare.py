"""Turns the Nano Banana 3 outputs (source/) into the scene's textures
(textures/): tiling maps as 1024 px JPEG, plant and tree cards cropped to
the plant with its base on the bottom edge and colour bled into the clear
area (so mipmaps carry no dark halo), and the glen panorama with its two
ends blended so it wraps.

    python3 -I tools/prepare.py <source dir> <textures dir>
"""
import sys
from pathlib import Path
from PIL import Image, ImageFilter

TILING = ["stone", "slate", "corrugated", "mud", "floor", "bark",
          "cladding", "flagstone", "plaster", "planks"]
CARDS = {"fern": 512, "bracken": 512, "spruce": 1024, "birch": 1024,
         "sapling": 512}


def bleed(im):
    """Fills clear pixels with the colour of the nearest plant pixels."""
    rgb = im.convert("RGB")
    alpha = im.getchannel("A")
    filled = Image.new("RGB", im.size, (0, 0, 0))
    mask = alpha.point(lambda a: 255 if a > 8 else 0)
    filled.paste(rgb, (0, 0), mask)
    grown = mask
    for radius in (2, 4, 8, 16, 32, 64):
        blurred = filled.filter(ImageFilter.BoxBlur(radius))
        weight = grown.filter(ImageFilter.BoxBlur(radius))
        # Normalise the blurred colour by how much plant it saw.
        px, w = blurred.load(), weight.load()
        out = blurred.copy()
        po = out.load()
        for y in range(out.height):
            for x in range(out.width):
                k = w[x, y]
                if k > 0:
                    r, g, b = px[x, y]
                    s = 255 / k
                    po[x, y] = (min(255, int(r * s)), min(255, int(g * s)),
                                min(255, int(b * s)))
        add = grown.point(lambda a: 255 - a)
        filled.paste(out, (0, 0), Image.composite(
            add, Image.new("L", im.size, 0),
            weight.point(lambda a: 255 if a > 0 else 0)))
        grown = Image.composite(Image.new("L", im.size, 255), grown,
                                weight.point(lambda a: 255 if a > 0 else 0))
    filled.putalpha(alpha)
    return filled


def card(src, dst, height):
    im = Image.open(src).convert("RGBA")
    box = im.getchannel("A").point(lambda a: 255 if a > 24 else 0).getbbox()
    im = im.crop(box)
    w = max(4, round(im.width * height / im.height / 4) * 4)
    im = im.resize((w, height), Image.LANCZOS)
    bleed(im).save(dst, optimize=True)
    return im.width / im.height


def panorama(src, dst):
    im = Image.open(src).convert("RGB").resize((4096, 1024), Image.LANCZOS)
    band = 256
    left = im.crop((0, 0, band, im.height))
    right = im.crop((im.width - band, 0, im.width, im.height))
    ramp = Image.linear_gradient("L").rotate(90).resize((band, im.height))
    # The last columns fade into the first ones, so the seam disappears.
    im.paste(Image.composite(left, right, ramp.transpose(
        Image.FLIP_LEFT_RIGHT)), (im.width - band, 0))
    im.save(dst, quality=88)


def main(source, out):
    source, out = Path(source), Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for name in TILING:
        Image.open(source / f"{name}.png").convert("RGB").resize(
            (1024, 1024), Image.LANCZOS).save(out / f"{name}.jpg", quality=88)
    ratios = {}
    for name, height in CARDS.items():
        ratios[name] = card(source / f"{name}.png", out / f"{name}.png",
                            height)
    panorama(source / "pano.png", out / "glen.jpg")
    print(ratios)


if __name__ == "__main__":
    main(*sys.argv[1:3])
