"""Generate the 81x81 tabBar PNG icons with no third-party dependencies."""

import os
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets")
SIZE = 81
SS = 6
INACTIVE = (154, 159, 181)
ACTIVE = (108, 92, 231)


def write_png(path, pixels, width, height):
    raw = bytearray()
    for y in range(height):
        raw.append(0)
        for r, g, b, a in pixels[y * width : (y + 1) * width]:
            raw.extend((r, g, b, a))

    def chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    png += chunk(b"IEND", b"")
    with open(path, "wb") as handle:
        handle.write(png)


def rrect_sdf(x, y, cx, cy, hw, hh, r):
    qx = abs(x - cx) - hw + r
    qy = abs(y - cy) - hh + r
    return (
        (max(qx, 0.0) ** 2 + max(qy, 0.0) ** 2) ** 0.5
        + min(max(qx, qy), 0.0)
        - r
    )


def rrect(x, y, cx, cy, hw, hh, r):
    return rrect_sdf(x, y, cx, cy, hw, hh, r) <= 0


def rrect_stroke(x, y, cx, cy, hw, hh, r, stroke):
    return abs(rrect_sdf(x, y, cx, cy, hw, hh, r)) <= stroke / 2


def circle(x, y, cx, cy, r):
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def segment(x, y, x1, y1, x2, y2, width):
    dx, dy = x2 - x1, y2 - y1
    t = ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)
    t = max(0.0, min(1.0, t))
    px, py = x1 + t * dx, y1 + t * dy
    return (x - px) ** 2 + (y - py) ** 2 <= (width / 2) ** 2


def icon_home(x, y):
    return (
        rrect_stroke(x, y, 13.5, 13.5, 8.8, 6.9, 3.2, 1.9)
        or segment(x, y, 4.9, 10.6, 22.1, 10.6, 1.5)
        or rrect(x, y, 9.7, 15.6, 2.6, 0.95, 0.95)
        or segment(x, y, 13.6, 15.6, 17.2, 15.6, 1.7)
    )


def icon_stats(x, y):
    return (
        rrect(x, y, 8.6, 16.1, 1.95, 4.9, 1.7)
        or rrect(x, y, 13.5, 13.2, 1.95, 7.8, 1.7)
        or rrect(x, y, 18.4, 15.0, 1.95, 6.0, 1.7)
    )


def icon_calendar(x, y):
    return (
        rrect_stroke(x, y, 13.5, 14.4, 8.8, 8.0, 2.7, 1.85)
        or segment(x, y, 6.1, 10.7, 20.9, 10.7, 1.55)
        or segment(x, y, 9.4, 4.2, 9.4, 8.2, 2.0)
        or segment(x, y, 17.6, 4.2, 17.6, 8.2, 2.0)
        or circle(x, y, 9.8, 14.6, 1.05)
        or circle(x, y, 13.5, 14.6, 1.05)
        or circle(x, y, 17.2, 14.6, 1.05)
        or circle(x, y, 9.8, 18.0, 1.05)
        or circle(x, y, 13.5, 18.0, 1.05)
    )


def icon_mine(x, y):
    shoulders = (
        14.6 <= y <= 22.3
        and ((x - 13.5) / 8.6) ** 2 + ((y - 22.3) / 7.35) ** 2 <= 1
    )
    return circle(x, y, 13.5, 9.0, 4.05) or shoulders


ICONS = {
    "home": icon_home,
    "calendar": icon_calendar,
    "stats": icon_stats,
    "mine": icon_mine,
}


def render(shape, rgb):
    pixels = []
    for py in range(SIZE):
        for px in range(SIZE):
            hits = 0
            for sy in range(SS):
                for sx in range(SS):
                    x = (px + (sx + 0.5) / SS) / 3.0
                    y = (py + (sy + 0.5) / SS) / 3.0
                    if shape(x, y):
                        hits += 1
            alpha = round(255 * hits / (SS * SS))
            pixels.append((rgb[0], rgb[1], rgb[2], alpha) if alpha else (0, 0, 0, 0))
    return pixels


def main():
    os.makedirs(ASSETS, exist_ok=True)
    for name, shape in ICONS.items():
        for suffix, rgb in (("", INACTIVE), ("-active", ACTIVE)):
            path = os.path.join(ASSETS, "tab-%s%s.png" % (name, suffix))
            write_png(path, render(shape, rgb), SIZE, SIZE)
            print("wrote", os.path.relpath(path, ROOT), os.path.getsize(path), "bytes")


if __name__ == "__main__":
    main()
