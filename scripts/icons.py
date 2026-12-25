from pathlib import Path
from bisect import bisect_right
import math
import struct
import zlib

# Silver Ink A (雾银 A), with the device-tested palette and approved 100 × 100 geometry.
# These asymmetric six-point faces are intentional. The tile itself is square;
# the launcher, not the artwork, supplies any rounded mask or system finish.
INK = (31, 40, 56)  # #1f2838
# Broad diagonal highlight derived from the silver calendar header. These
# stops and the interpolation weights match the accepted home-screen probe.
SILVER_STOPS = (0.0, 0.28, 0.46, 0.66, 0.82, 1.0)
SILVER_COLORS = (
    (247, 248, 250), (233, 237, 243), (245, 247, 250),
    (191, 204, 221), (233, 237, 243), (220, 227, 237),
)
FACES = (
    ((15, 39), (29, 33), (33, 33), (33, 71), (19, 77), (15, 77)),
    ((41, 23), (55, 17), (59, 17), (59, 74), (45, 80), (41, 80)),
    ((67, 38), (81, 32), (85, 32), (85, 70), (71, 76), (67, 76)),
)


def clip(points, axis, bound, keep_above):
    """Clip a polygon to one half-plane of a pixel's rectangle."""
    if not points:
        return []
    out = []
    a = points[-1]
    for b in points:
        a_in = a[axis] >= bound if keep_above else a[axis] <= bound
        b_in = b[axis] >= bound if keep_above else b[axis] <= bound
        if a_in != b_in:
            t = (bound - a[axis]) / (b[axis] - a[axis])
            out.append(tuple(a[k] + t * (b[k] - a[k]) for k in (0, 1)))
        if b_in:
            out.append(b)
        a = b
    return out


def silver_at(x, y, size):
    t = .68 * (x / (size - 1)) + .32 * (y / (size - 1))
    i = min(len(SILVER_STOPS) - 2, bisect_right(SILVER_STOPS, t) - 1)
    lo, hi = SILVER_STOPS[i:i + 2]
    return tuple((b - a) / (hi - lo) * (t - lo) + a
                 for a, b in zip(SILVER_COLORS[i], SILVER_COLORS[i + 1]))


def raster(size):
    pixels = bytearray(size * size * 3)
    for y in range(size):
        for x in range(size):
            i = (y * size + x) * 3
            pixels[i:i + 3] = bytes(round(c) for c in silver_at(x, y, size))
    for face in FACES:
        points = [(x * size / 100, y * size / 100) for x, y in face]
        for x in range(math.floor(min(p[0] for p in points)), math.ceil(max(p[0] for p in points))):
            strip = clip(clip(points, 0, x, True), 0, x + 1, False)
            top, bottom = min(p[1] for p in strip), max(p[1] for p in strip)
            for y in range(math.floor(top), math.ceil(bottom)):
                polygon = clip(clip(strip, 1, y, True), 1, y + 1, False)
                area = abs(sum(a[0]*b[1] - b[0]*a[1] for a, b in zip(polygon, polygon[1:] + polygon[:1]))) / 2
                # The approved mock uses the original geometric 8-bit
                # coverage mask, keeping exact edges at every size.
                coverage = round(min(1, area) * 255) / 255
                i = (y * size + x) * 3
                pixels[i:i + 3] = bytes(round(bg * (1 - coverage) + fg * coverage)
                                         for bg, fg in zip(silver_at(x, y, size), INK))
    return pixels


def filtered_rows(pixels, stride):
    """Lossless RGB PNG filters used for deterministic icon exports."""
    previous = bytes(stride)
    rows = bytearray()
    for i in range(0, len(pixels), stride):
        row = pixels[i:i + stride]
        if row == previous:
            rows.append(2)  # Up yields all zero residuals
            rows.extend(bytes(stride))
        else:
            sub, up, paeth = bytearray(), bytearray(), bytearray()
            for v, a, b, c in zip(row, bytes(3) + row[:-3], previous, bytes(3) + previous[:-3]):
                da, db, dc = abs(b-c), abs(a-c), abs(a+b-2*c)
                p = a if da <= db and da <= dc else b if db <= dc else c
                sub.append((v-a) & 255)
                up.append((v-b) & 255)
                paeth.append((v-p) & 255)
            kind, residual = min(((1, sub), (2, up), (4, paeth)),
                                 key=lambda pair: sum(min(v, 256-v) for v in pair[1]))
            rows.append(kind)
            rows.extend(residual)
        previous = row
    return rows


def block(kind, data):
    return struct.pack('!I', len(data)) + kind + data + struct.pack('!I', zlib.crc32(kind + data))


def render(size):
    # Direct geometric pixel coverage at each output size, never a resized PNG.
    rows = filtered_rows(raster(size), size * 3)
    enc = zlib.compressobj(9, strategy=zlib.Z_FILTERED)
    return (b'\x89PNG\r\n\x1a\n'
            + block(b'IHDR', struct.pack('!IIBBBBB', size, size, 8, 2, 0, 0, 0))
            + block(b'IDAT', enc.compress(rows) + enc.flush())
            + block(b'IEND', b''))


if __name__ == '__main__':
    for size, name in ((180, 'apple-touch-icon.png'), (192, 'icon-192.png'), (512, 'icon-512.png')):
        Path('dist', name).write_bytes(render(size))
