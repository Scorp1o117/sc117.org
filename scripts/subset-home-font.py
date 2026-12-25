"""Subsets Resource Han Rounded CN 0.990 (SIL OFL 1.1) to the characters the home pages use.

    python scripts/subset-home-font.py <dir with ResourceHanRoundedCN-*.ttf>

Writes public/assets/home/fonts/rhr-{300,400,500,700}-en.woff2 with every character of the
English page, and rhr-{400,500,700}-zh.woff2 with what only the Chinese page adds, plus
home/fonts.json with the unicode ranges scripts/build-home.mjs puts into the CSS.

Run it again when the copy changes, then run scripts/build-home.mjs. A character missing from the
subset would silently fall back to a system font; test/home.test.mjs catches that.

The full fonts (14 MB each) stay outside the repo. Needs fonttools + brotli; the venv at
D:\\Workspace\\toolchains\\fonttools-venv\\Scripts\\python.exe has both.
"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from fontTools import subset

repo = Path(__file__).resolve().parent.parent
out_dir = repo / "public/assets/home/fonts"
WEIGHTS = {"Light": 300, "Regular": 400, "Medium": 500, "Bold": 700}
ASCII = {chr(c) for c in range(0x20, 0x7F)}


def chars(name):
    text = (repo / f"home/i18n/{name}.json").read_text(encoding="utf-8")
    if name == "zh":  # the bilingual 404 page uses the same files
        text += (repo / "public/404.html").read_text(encoding="utf-8")
    return {c for c in text if c.isprintable()}


def ranges(codes):
    out, codes = [], sorted(codes)
    while codes:
        start = end = codes.pop(0)
        while codes and codes[0] == end + 1:
            end = codes.pop(0)
        out.append(f"U+{start:X}" if start == end else f"U+{start:X}-{end:X}")
    return ",".join(out)


def cut(job):
    source, target, codes = job
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.hinting = False
    opts.layout_features = ["kern", "ccmp", "locl", "tnum", "calt", "liga"]
    opts.name_IDs = [0, 1, 2, 3, 4, 5, 6, 8, 9, 11, 13, 14, 16, 17]
    opts.notdef_outline = True
    opts.glyph_names = False
    font = subset.load_font(source, opts)
    cmap = font.getBestCmap()
    missing = "".join(chr(c) for c in codes if c not in cmap)
    cutter = subset.Subsetter(opts)
    cutter.populate(unicodes=codes)
    cutter.subset(font)
    subset.save_font(font, target, opts)
    return f"{Path(target).name}  {Path(target).stat().st_size / 1024:.1f} KB  missing: {missing or 'none'}"


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    # the language switch and the date on the Chinese page are built in code
    en = ASCII | chars("en")
    zh = (chars("zh") | set("年月日万")) - en
    sets = {"en": sorted(map(ord, en)), "zh": sorted(map(ord, zh))}
    out_dir.mkdir(parents=True, exist_ok=True)
    jobs = []
    for name, weight in WEIGHTS.items():
        for lang, codes in sets.items():
            if weight == 300 and lang == "zh":
                continue
            source = Path(sys.argv[1]) / f"ResourceHanRoundedCN-{name}.ttf"
            jobs.append((str(source), str(out_dir / f"rhr-{weight}-{lang}.woff2"), codes))
    with ProcessPoolExecutor(4) as pool:
        for line in pool.map(cut, jobs):
            print(line)
    (repo / "home/fonts.json").write_text(json.dumps({k: ranges(v) for k, v in sets.items()}, indent=2) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
