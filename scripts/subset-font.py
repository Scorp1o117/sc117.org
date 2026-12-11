"""Subsets Resource Han Rounded CN 0.990 (SIL OFL 1.1) to the characters /support uses, as WOFF2.

    python scripts/subset-font.py <dir with ResourceHanRoundedCN-*.ttf>

Writes public/assets/support/fonts/ResourceHanRounded-{Regular,Medium,Bold}.woff2, then prints the
file sizes and the fallback metrics that public/assets/support.css puts in its @font-face rules.

Run it again whenever the page text changes: the subset only holds the characters found in the
four sources below, so a new character would silently fall back to a system font.

The full fonts (14 MB each) stay outside the repo. Needs fonttools + brotli; the venv at
D:\\Workspace\\toolchains\\fonttools-venv\\Scripts\\python.exe has both.
"""
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

repo = Path(__file__).resolve().parent.parent
out_dir = repo / "public/assets/support/fonts"

# Everything the page can paint: the two HTML files, the script (it swaps text in at run time)
# and the stylesheet (for `content:` strings).
SOURCES = [
    "public/support/index.html",
    "public/support/zh/index.html",
    "public/assets/support.js",
    "public/assets/support.css",
]

# Regular serves 400, Medium serves 500-600 (buttons, eyebrows, item titles), Bold serves 700 and
# up, the same mapping as the Plinth app's ui/css/fonts.css. The release has no 600.
WEIGHTS = {"Regular": "400", "Medium": "500", "Bold": "700"}

# Basic Latin (digits and ASCII punctuation), the yen sign, and whatever else the sources hold.
ALWAYS = [chr(c) for c in range(0x20, 0x7F)] + ["\u00a5"]


def page_chars():
    chars = set(ALWAYS)
    for rel in SOURCES:
        text = (repo / rel).read_text(encoding="utf-8")
        chars.update(c for c in text if c.isprintable() or c == " ")
    return chars


def page_text():
    """The text the page paints, roughly: markup without its tags and comments, plus the strings
    the script swaps in. Used to weight the fallback metrics by how often a character appears."""
    import re

    out = []
    for rel in SOURCES:
        text = (repo / rel).read_text(encoding="utf-8")
        if rel.endswith(".html"):
            text = re.sub(r"<!--.*?-->", " ", text, flags=re.S)
            text = re.sub(r"<(script|style)\b.*?</\1>", " ", text, flags=re.S | re.I)
            text = re.sub(r"<[^>]+>", " ", text)
        elif rel.endswith(".js"):
            block = re.search(r"var TEXT = \{.*?\n  \};", text, flags=re.S)
            text = block.group(0) if block else ""
        else:
            text = " ".join(re.findall(r'content:\s*"([^"]*)"', text))
        out.append(re.sub(r"\s+", " ", text))
    return "".join(out)


def avg_advance(font, chars):
    cmap, hmtx = font.getBestCmap(), font["hmtx"]
    widths = [hmtx[cmap[ord(c)]][0] for c in chars if ord(c) in cmap]
    return sum(widths) / len(widths) / font["head"].unitsPerEm


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    src_dir = Path(sys.argv[1])

    chars = page_chars()
    cmap = TTFont(str(src_dir / "ResourceHanRoundedCN-Regular.ttf"), lazy=True).getBestCmap()
    missing = sorted(c for c in chars if ord(c) not in cmap)
    print(f"{len(chars)} characters wanted; {len(missing)} not in the font: {''.join(missing) or 'none'}")

    out_dir.mkdir(parents=True, exist_ok=True)
    for name, weight in WEIGHTS.items():
        opts = subset.Options()
        opts.flavor = "woff2"
        opts.hinting = False
        opts.layout_features = ["kern", "ccmp", "locl", "tnum", "pnum", "palt", "vert", "vrt2", "calt", "liga"]
        opts.name_IDs = [0, 1, 2, 3, 4, 5, 6, 8, 9, 11, 13, 14, 16, 17]
        opts.notdef_outline = True
        opts.glyph_names = False
        font = subset.load_font(str(src_dir / f"ResourceHanRoundedCN-{name}.ttf"), opts)
        sub = subset.Subsetter(opts)
        sub.populate(unicodes=[ord(c) for c in chars])
        sub.subset(font)
        target = out_dir / f"ResourceHanRounded-{name}.woff2"
        subset.save_font(font, str(target), opts)
        print(f"{target.name}  weight {weight}  {target.stat().st_size / 1024:.1f} KB  {len(font.getGlyphOrder())} glyphs")

    # Fallback metrics for the @font-face rules in support.css. Each latin face is scaled to the
    # subset's own average advance at that weight, weighted by how often each character is
    # painted; CJK is one em wide in every font, so those faces only need the vertical overrides.
    print("\nFallback metrics for public/assets/support.css:")
    latin_text = [c for c in page_text() if ord(c) <= 0xB6 and ord(c) >= 0x20]
    for name, weight in WEIGHTS.items():
        rhr = TTFont(str(src_dir / f"ResourceHanRoundedCN-{name}.ttf"), lazy=True)
        upm = rhr["head"].unitsPerEm
        ascent, descent = rhr["hhea"].ascent / upm, -rhr["hhea"].descent / upm
        line_gap = rhr["hhea"].lineGap / upm
        fallback = {"Regular": "segoeui.ttf", "Medium": "seguisb.ttf", "Bold": "segoeuib.ttf"}[name]
        try:
            other = TTFont(f"C:/Windows/Fonts/{fallback}", lazy=True)
        except OSError:
            print(f"  {fallback} not found; compute size-adjust on a machine that has it")
            continue
        adjust = avg_advance(rhr, latin_text) / avg_advance(other, latin_text)
        print(
            f"  weight {weight} ({name}) vs {fallback}: size-adjust {adjust * 100:.2f}%  "
            f"ascent-override {ascent / adjust * 100:.2f}%  descent-override {descent / adjust * 100:.2f}%  "
            f"line-gap-override {line_gap / adjust * 100:.2f}%"
        )
    print(f"  CJK faces (size-adjust 100%): ascent-override 116.00%  descent-override 28.80%  line-gap-override 0.00%")


if __name__ == "__main__":
    main()
