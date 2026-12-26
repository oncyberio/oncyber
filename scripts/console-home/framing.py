"""Which part of a wide picture shows on Home's screen, at nine window sizes.

    python3 framing.py <picture> <sheet.jpg> <x> <y> <closer>

The three numbers are the game's `focus` in
frontend/features/landing-carousel/console/catalog.ts. The arithmetic is
that of console/display.ts; display.test.ts holds the rule itself.
"""
import math
import sys

from PIL import Image, ImageDraw

source, sheet_path = sys.argv[1:3]
focus = tuple(float(v) for v in sys.argv[3:6])
picture = Image.open(source).convert("RGB")
W, H = picture.size

# Width, height, and whether Home stands upright (as on a phone).
SIZES = [
    (320, 568, True),
    (393, 852, True),
    (500, 900, True),
    (844, 390, False),
    (1024, 768, False),
    (1440, 900, False),
    (1920, 1080, False),
    (3440, 1440, False),
    (5120, 1440, False),
]


def shown(w, h, upright):
    if upright:
        top = min(0.3, max(0.194, (105 if h < 740 else 131) / h))
        bottom = 0.46
    else:
        top, bottom = 0.164, 0.572
    lens = 0.81
    wall = w * math.asinh(lens) / lens / ((bottom - top) * h)
    image = W / H
    x, y, closer = focus
    wide, tall = min(1, wall / image), min(1, image / wall)
    zoom = max(1, closer * min(wide, tall))
    across, down = wide / zoom, tall / zoom

    def within(at, span):
        return max(0, min(1 - span, at))

    left = within(x - across * (0.42 if upright else 0.5), across)
    return left, within(y - down * 0.5, down), across, down


sheet = Image.new("RGB", (1500, 1050), "#222")
draw = ImageDraw.Draw(sheet)
X = Y = 10
row = 0
for w, h, upright in SIZES:
    left, top, across, down = shown(w, h, upright)
    part = picture.crop(
        (
            round(left * W),
            round(top * H),
            round((left + across) * W),
            round((top + down) * H),
        )
    )
    scale = min(300 / part.height, 720 / part.width)
    part = part.resize((round(part.width * scale), round(part.height * scale)))
    if X + part.width > 1490:
        X, Y, row = 10, Y + row + 24, 0
    sheet.paste(part, (X, Y))
    label = f"{w}x{h}  x {left:.2f}-{left + across:.2f}  y {top:.2f}-{top + down:.2f}"
    draw.text((X, Y + part.height + 4), label, fill="white")
    X += part.width + 10
    row = max(row, part.height)
sheet.save(sheet_path, quality=85)
