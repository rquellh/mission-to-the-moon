"""Contact sheets of path-sweep.sh's pictures: one sheet to a moment, one tile to a flight.

    python3 path-sheets.py <folder of pictures>

Writes <folder>/sheets/<sheet>.html, each tile a crop of one 1280x800
picture (the corner of the journey view that holds Earth or the Moon at
full size, the body views scaled down), and prints each sheet's name and
size for path-sweep.sh to photograph. Needs only Python 3.
"""

import os
import sys

# suffix of the picture's name: (crop x, y, width, height, scale, columns, title)
SHEETS = {
    "moon-1-park-journey": (0, 130, 480, 400, 1.0, 3, "In Earth parking orbit (1:30), journey view, Earth's corner"),
    "moon-2-park-earth": (240, 40, 1040, 540, 0.46, 3, "In Earth parking orbit (1:30), Earth view"),
    "moon-3-loi-journey": (900, 160, 380, 380, 1.0, 4, "Lunar orbit insertion, journey view, the Moon's corner"),
    "moon-4-splash-journey": (0, 100, 1280, 480, 0.37, 3, "Splashdown, journey view, the whole path"),
    "earth-1-orbit": (260, 30, 760, 540, 0.5, 4, "Reaching orbit, Earth view"),
    "earth-2-down": (260, 30, 760, 540, 0.5, 4, "Retrofire or deorbit, Earth view"),
    "earth-3-splash": (260, 30, 760, 540, 0.5, 4, "Splashdown, Earth view"),
}
PAGE = (
    '<!doctype html><meta charset="utf-8"><style>body{{margin:0;background:#111;color:#eee;font:14px system-ui}}'
    "h1{{font-size:15px;margin:8px}}.g{{display:grid;grid-template-columns:repeat({cols},{tw}px);gap:8px;padding:0 8px}}"
    ".i{{background-repeat:no-repeat;background-color:#000}}p{{margin:2px 0 6px;font-weight:600}}</style>"
    '<h1>{title}</h1><div class="g">{tiles}</div>'
)
TILE = (
    '<div class="t"><div class="i" style="width:{tw}px;height:{th}px;background-image:url(\'file://{path}\');'
    'background-size:{bw}px {bh}px;background-position:-{bx}px -{by}px"></div><p>{flight}</p></div>'
)


def flight_order(name: str) -> tuple:
    """Gemini before Apollo, then by number: gemini-9a before gemini-10."""
    family, _, number = name.partition("-")
    digits = "".join(ch for ch in number if ch.isdigit())
    return (family != "gemini", int(digits or 0), number)


def main() -> None:
    folder = os.path.abspath(sys.argv[1])
    out = os.path.join(folder, "sheets")
    os.makedirs(out, exist_ok=True)
    pictures = [name for name in os.listdir(folder) if name.endswith(".png")]
    for suffix, (x, y, w, h, scale, cols, title) in SHEETS.items():
        flights = sorted((name[: -len(suffix) - 5] for name in pictures if name.endswith(f"-{suffix}.png")), key=flight_order)
        if not flights:
            continue
        tw, th = round(w * scale), round(h * scale)
        tiles = "".join(
            TILE.format(
                tw=tw,
                th=th,
                path=os.path.join(folder, f"{flight}-{suffix}.png"),
                bw=round(1280 * scale),
                bh=round(800 * scale),
                bx=round(x * scale),
                by=round(y * scale),
                flight=flight,
            )
            for flight in flights
        )
        rows = -(-len(flights) // cols)
        with open(os.path.join(out, f"{suffix}.html"), "w") as page:
            page.write(PAGE.format(cols=cols, tw=tw, title=title, tiles=tiles))
        print(f"{suffix} {cols * (tw + 8) + 8}x{rows * (th + 30) + 44}")


if __name__ == "__main__":
    main()
