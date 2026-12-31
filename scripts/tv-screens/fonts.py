"""Makes the TVs' copies of the Game Nights fonts: public/games/fonts/tv/<font>[-<weight>].ttf, and tv.json with what they
are called in CSS. Run it after adding a font to a game's css. Needs fonttools and brotli:

    python3 scripts/tv-screens/fonts.py

The TV apps can't read woff2 or fonts with many weights in one, so each weight is a file. Every file says its height the
same way in all three places a system may look, so a line of text sits at the same place on every TV."""
import glob, json, os, re, sys
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../.."))
OUT = "public/games/fonts/tv"
os.makedirs(OUT, exist_ok=True)
faces = {}
for css in glob.glob("components/games/**/*.css", recursive=True):
    for face in re.findall(r"@font-face\s*{([^}]*)}", open(css).read()):
        family = re.search(r'font-family:\s*"?([^";]+)', face)[1].strip()
        weight = re.search(r"font-weight:\s*(\d+)(?:\s+(\d+))?", face)
        lo, hi = (int(weight[1]), int(weight[2] or weight[1])) if weight else (400, 400)
        file = re.search(r"/([\w-]+)\.woff2", face)[1]
        f = faces.setdefault(family, {"file": file, "lo": lo, "hi": hi})
        f["lo"], f["hi"] = min(f["lo"], lo), max(f["hi"], hi)

for f in glob.glob(OUT + "/*.ttf"):
    os.remove(f)
index = {}
for family, f in sorted(faces.items()):
    weights = {}
    src = f"public/games/fonts/{f['file']}.woff2"
    many = "fvar" in TTFont(src)
    for w in range(f["lo"], f["hi"] + 1, 100) if many else [f["lo"]]:
        font = TTFont(src)
        if many:
            font = instancer.instantiateVariableFont(font, {"wght": w})
        name = f"{f['file']}-{w}" if many else f["file"]
        font.flavor = None
        up, down = font["hhea"].ascent, -font["hhea"].descent
        font["hhea"].lineGap = font["OS/2"].sTypoLineGap = 0
        font["OS/2"].sTypoAscender, font["OS/2"].sTypoDescender = up, -down
        font["OS/2"].usWinAscent, font["OS/2"].usWinDescent = up, down
        # A single plain style each: the app asks for the file by name and must not embolden it.
        font["OS/2"].usWeightClass = 400
        font["OS/2"].fsSelection = 0x40 | (font["OS/2"].fsSelection & 0x80)
        font["head"].macStyle = 0
        table = font["name"]
        table.names = [n for n in table.names if n.nameID in (0, 13, 14)]
        for i, text in {1: name, 2: "Regular", 3: name, 4: name, 6: name}.items():
            table.setName(text, i, 3, 1, 0x409)
        for t in ("fpgm", "prep", "cvt ", "gasp", "STAT", "DSIG"):
            if t in font:
                del font[t]
        for t in font.get("glyf", {}).keys() if "glyf" in font else []:
            font["glyf"][t].removeHinting()
        font.save(f"{OUT}/{name}.ttf")
        weights[w] = name
    index[family] = weights
json.dump(index, open(OUT + "/tv.json", "w"), indent=1)
print(len(glob.glob(OUT + "/*.ttf")), "fonts,", sum(os.path.getsize(f) for f in glob.glob(OUT + "/*.ttf")) // 1024, "KB")
