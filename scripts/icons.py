from pathlib import Path
import math
import struct
import zlib

# Approved 02 雾蓝 artwork on a 100 x 100 design grid.
# Each face is a vertical-sided parallelogram: (x0, top0, x1, top1, height, RGB).
# Keep an opaque, full-square tile; iOS applies its own icon mask.
BACKGROUND = (249, 250, 255)
FRONT = (69, 101, 210)
SIDE = (41, 68, 151)
FACES = (
    (22, 40, 34, 36, 36, FRONT),
    (34, 36, 37, 39, 36, SIDE),
    (42, 27, 54, 23, 51, FRONT),
    (54, 23, 57, 26, 51, SIDE),
    (62, 39, 74, 35, 37, FRONT),
    (74, 35, 77, 38, 37, SIDE),
)


def block(kind, data):
    return struct.pack('!I', len(data)) + kind + data + struct.pack('!I', zlib.crc32(kind + data))


def render(size):
    # Integrate the exact vertical overlap at eight equally spaced samples
    # across each covered pixel column. Accumulate both faces against the same
    # background before rounding (no background seam where facets join).
    scale = size / 100
    pixels = list(BACKGROUND) * (size * size)
    for x0, top0, x1, top1, height, color in FACES:
        left, right = x0 * scale, x1 * scale
        slope = (top1 - top0) / (x1 - x0)
        y0, h = top0 * scale, height * scale
        delta = tuple(c - b for c, b in zip(color, BACKGROUND))
        for x in range(math.floor(left), math.ceil(right)):
            lo, hi = max(x, left), min(x + 1, right)
            width = hi - lo
            tops = [y0 + (lo + (i + .5) * width / 8 - left) * slope for i in range(8)]
            for y in range(math.floor(min(tops)), math.ceil(max(tops) + h)):
                coverage = (width if y >= max(tops) and y + 1 <= min(tops) + h else
                            width * sum(max(0, min(y + 1, t + h) - max(y, t)) for t in tops) / 8)
                index = (y * size + x) * 3
                for c in range(3):
                    pixels[index + c] += delta[c] * coverage
    rows = bytearray()
    for y in range(size):
        rows.append(0)
        rows.extend(round(c) for c in pixels[y * size * 3:(y + 1) * size * 3])
    return (b'\x89PNG\r\n\x1a\n'
            + block(b'IHDR', struct.pack('!IIBBBBB', size, size, 8, 2, 0, 0, 0))
            + block(b'IDAT', zlib.compress(rows))
            + block(b'IEND', b''))


if __name__ == '__main__':
    for size, name in ((180, 'apple-touch-icon.png'), (192, 'icon-192.png'), (512, 'icon-512.png')):
        Path('dist', name).write_bytes(render(size))
