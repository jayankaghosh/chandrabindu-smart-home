#!/usr/bin/env python3
"""Turns a character's picture into one of the TV avatars, so all of them look like one set: 256x256, see-through,
the same muted colours. Then add it to lib/avatars.ts and public/avatars/CREDITS.md.

  python3 scripts/make-avatar.py IN.png public/avatars/<id>.png [--crop L,T,R,B] [--bust] [--key]

--crop  the part to keep, as fractions of the picture without its empty edges (head and shoulders look best)
--bust  stands on the bottom edge, for a character cut off below the shoulders
--key   removes a plain background, starting from the corners
Needs Pillow.
"""
import argparse
from PIL import Image, ImageChops, ImageDraw, ImageOps

SIZE = 256
DARK, LIGHT = (38, 46, 66), (244, 236, 222)
KEEP = 0.5  # how much of the picture's own (already softened) colour stays beside the shared tint


def muted(im):
    a = im.getchannel("A")
    rgb = im.convert("RGB")
    grey = ImageOps.grayscale(rgb)
    # The same range of light and dark for everyone, measured on the character alone.
    grey = ImageOps.autocontrast(grey, cutoff=1, mask=a.point(lambda v: 255 if v > 200 else 0))
    tint = ImageOps.colorize(grey, DARK, LIGHT)
    soft = Image.blend(ImageOps.grayscale(rgb).convert("RGB"), rgb, 0.7)
    out = Image.blend(tint, soft, KEEP)
    out.putalpha(a)
    return out


def main():
    p = argparse.ArgumentParser()
    p.add_argument("src"), p.add_argument("out")
    p.add_argument("--crop"), p.add_argument("--bust", action="store_true"), p.add_argument("--key", action="store_true")
    o = p.parse_args()
    im = Image.open(o.src).convert("RGBA")
    if o.key:
        flat = im.convert("RGB")
        mark = (255, 0, 255)
        for x, y in [(0, 0), (im.width - 1, 0), (0, im.height - 1), (im.width - 1, im.height - 1)]:
            ImageDraw.floodfill(flat, (x, y), mark, thresh=60)
        gone = ImageChops.difference(flat, Image.new("RGB", im.size, mark)).convert("L").point(lambda v: 255 if v else 0)
        im.putalpha(ImageChops.darker(im.getchannel("A"), gone))
    solid = lambda i: i.getchannel("A").point(lambda v: 255 if v > 24 else 0).getbbox()
    im = im.crop(solid(im))
    if o.crop:
        l, t, r, b = map(float, o.crop.split(","))
        im = im.crop((int(l * im.width), int(t * im.height), int(r * im.width), int(b * im.height)))
        im = im.crop(solid(im))
    im = muted(im)
    box = (236, 236) if o.bust else (208, 208)
    im = im.resize([max(1, round(s * min(box[0] / im.width, box[1] / im.height))) for s in im.size], Image.LANCZOS)
    page = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    page.paste(im, ((SIZE - im.width) // 2, SIZE - im.height if o.bust else (SIZE - im.height) // 2))
    page.save(o.out, optimize=True)


if __name__ == "__main__":
    main()
