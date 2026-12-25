"""Subsets Resource Han Rounded CN 0.990 (SIL OFL 1.1) to what /support/ needs beyond the home pages.

    python scripts/subset-support-font.py <dir with ResourceHanRoundedCN-*.ttf>

The page uses the home pages' font files. This adds the characters they do not have, as
public/assets/support/fonts/rhr-{300,400,500,700}-sign.woff2 (signs both languages use, such as the
yuan sign), rhr-{400,500,700}-more.woff2 (Chinese) and rhr-500-said.woff2 (what only 117-chan says in its
bubbles, so nobody waits for it), plus support/fonts.json with the ranges scripts/build-support.mjs
puts into the CSS.

Run it again when the copy changes, then run scripts/build-support.mjs. test/support.test.mjs
notices a missing character. Names and messages of supporters are not covered on purpose: they are
set in the system's Chinese font, see support/support.css.
"""
import importlib.util
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

repo = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("home_font", repo / "scripts/subset-home-font.py")
home = importlib.util.module_from_spec(spec)
spec.loader.exec_module(home)
out_dir = repo / "public/assets/support/fonts"


def covered():
    codes = set()
    for part in json.loads((repo / "home/fonts.json").read_text(encoding="utf-8")).values():
        for item in part.split(","):
            first, _, last = item[2:].partition("-")
            codes |= set(range(int(first, 16), int(last or first, 16) + 1))
    return codes


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    # \u escapes in the JSON files count as the characters they stand for
    copy = [json.loads((repo / f"support/i18n/{n}.json").read_text(encoding="utf-8")) for n in ("en", "zh")]
    said = "".join(json.dumps(c["js"].pop("buddy"), ensure_ascii=False) for c in copy)
    text = "".join(json.dumps(c, ensure_ascii=False) for c in copy)
    text += (repo / "support/page.html").read_text(encoding="utf-8") + (repo / "scripts/render-support.mjs").read_text(encoding="utf-8")
    text += "爱发电"  # a channel name the list prints
    need = {ord(c) for c in text if c.isprintable()} - covered()
    only = {ord(c) for c in said if c.isprintable()} - covered() - need
    sets = {"sign": sorted(c for c in need if c < 0x2E80), "more": sorted(c for c in need if c >= 0x2E80), "said": sorted(only)}
    out_dir.mkdir(parents=True, exist_ok=True)
    jobs = [
        (str(Path(sys.argv[1]) / f"ResourceHanRoundedCN-{name}.ttf"), str(out_dir / f"rhr-{weight}-{part}.woff2"), codes)
        for name, weight in home.WEIGHTS.items()
        for part, codes in sets.items()
        if not (weight == 300 and part == "more") and not (part == "said" and weight != 500)
    ]
    with ProcessPoolExecutor(4, initializer=sys.path.append, initargs=(str(repo / "scripts"),)) as pool:
        for line in pool.map(cut, jobs):
            print(line)
    (repo / "support/fonts.json").write_text(json.dumps({k: home.ranges(v) for k, v in sets.items()}, indent=2) + "\n", encoding="utf-8", newline="\n")


def cut(job):
    return home.cut(job)


if __name__ == "__main__":
    main()
