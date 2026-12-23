from pathlib import Path
import math
import struct
import zlib

# Probe D (蓝底反白), from the approved 100 × 100 vector artwork.
# These asymmetric six-point faces are intentional. The tile itself is square;
# the launcher, not the artwork, supplies any rounded mask or system finish.
BACKGROUND = (24, 60, 157)  # #183C9D
WHITE = (255, 255, 255)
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


def raster(size):
    pixels = bytearray(BACKGROUND) * (size * size)
    for face in FACES:
        points = [(x * size / 100, y * size / 100) for x, y in face]
        for x in range(math.floor(min(p[0] for p in points)), math.ceil(max(p[0] for p in points))):
            strip = clip(clip(points, 0, x, True), 0, x + 1, False)
            top, bottom = min(p[1] for p in strip), max(p[1] for p in strip)
            for y in range(math.floor(top), math.ceil(bottom)):
                polygon = clip(clip(strip, 1, y, True), 1, y + 1, False)
                area = abs(sum(a[0]*b[1] - b[0]*a[1] for a, b in zip(polygon, polygon[1:] + polygon[:1]))) / 2
                coverage = min(1, area)
                i = (y * size + x) * 3
                pixels[i:i + 3] = bytes(round(bg + coverage * (fg - bg)) for bg, fg in zip(BACKGROUND, WHITE))
    return pixels


def filtered_rows(pixels, stride):
    """Lossless RGB PNG filters used for the device-tested Probe D export."""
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
