"""Draws the PNG icons (the same cage glyph as icons/icon.svg) with no dependencies.
Run from the repo root:  python3 tools/make_icons.py"""
import struct, zlib, pathlib

BG, FG = (0x4A, 0x35, 0x90), (0xFB, 0xFA, 0xF6)
F0, F1, W = 128.0, 384.0, 24.0            # frame edges and stroke width on a 512 canvas
T1, T2 = F0 + (F1 - F0) / 3, F0 + 2 * (F1 - F0) / 3
H = W / 2
RECTS = [                                  # (x0, y0, x1, y1, colour), painted in order
    (F0 - H, F0 - H, F1 + H, F1 + H, FG),  # frame, outer edge
    (F0 + H, F0 + H, F1 - H, F1 - H, BG),  # frame, inner edge
    (T1 - H, T1 - H, F1, T1 + H, FG),      # upper wall, attached on the right
    (F0, T2 - H, T2 + H, T2 + H, FG),      # lower wall, attached on the left
]

def render(size):
    k = size / 512.0
    px = [[list(BG) for _ in range(size)] for _ in range(size)]
    for x0, y0, x1, y1, col in RECTS:
        x0, y0, x1, y1 = x0 * k, y0 * k, x1 * k, y1 * k
        for y in range(max(0, int(y0)), min(size, int(y1) + 1)):
            cy = min(y + 1, y1) - max(y, y0)
            if cy <= 0: continue
            for x in range(max(0, int(x0)), min(size, int(x1) + 1)):
                cx = min(x + 1, x1) - max(x, x0)
                if cx <= 0: continue
                a = cx * cy                # exact pixel coverage, so edges stay crisp
                p = px[y][x]
                for i in range(3): p[i] = p[i] * (1 - a) + col[i] * a
    raw = b"".join(b"\x00" + bytes(int(round(c)) for p in row for c in p) for row in px)
    def chunk(tag, data): return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")

out = pathlib.Path(__file__).resolve().parent.parent / "icons"
for name, size in [("icon-192.png", 192), ("icon-512.png", 512), ("apple-touch-icon.png", 180)]:
    (out / name).write_bytes(render(size))
    print(name, size)
