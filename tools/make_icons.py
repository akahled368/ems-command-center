#!/usr/bin/env python3
"""Draw the app icons (three rising bars) with the standard library. Re-run only to change them."""
import struct
import zlib
from pathlib import Path

BG, FG = (11, 18, 32), (85, 194, 165)
BARS = [(0.22, 0.56), (0.43, 0.42), (0.64, 0.26)]  # (left, top) as fractions; width 0.14, bottom 0.76


def png(size):
    rows = bytearray()
    for y in range(size):
        rows.append(0)
        for x in range(size):
            u, v = x / size, y / size
            on = any(left <= u < left + 0.14 and top <= v < 0.76 for left, top in BARS)
            rows += bytes(FG if on else BG)

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    head = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", zlib.compress(bytes(rows), 9)) + chunk(b"IEND", b"")


out = Path(__file__).resolve().parent.parent / "web/icons"
for s in (180, 192, 512):
    (out / ("icon-%d.png" % s)).write_bytes(png(s))
