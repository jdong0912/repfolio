from pathlib import Path
import struct, zlib
def block(kind, data):
    return struct.pack('!I', len(data)) + kind + data + struct.pack('!I', zlib.crc32(kind + data))
for size, name in ((180, 'apple-touch-icon.png'), (192, 'icon-192.png'), (512, 'icon-512.png')):
    rows = bytearray()
    for y in range(size):
        rows.append(0)
        for x in range(size):
            a, b = x / size, y / size
            mark = (.24 <= a <= .34 and .34 <= b <= .67) or (.45 <= a <= .55 and .23 <= b <= .67) or (.66 <= a <= .76 and .34 <= b <= .67)
            rows.extend((168, 239, 188) if mark else (16, 21, 29))
    data = b'\x89PNG\r\n\x1a\n' + block(b'IHDR', struct.pack('!IIBBBBB', size, size, 8, 2, 0, 0, 0)) + block(b'IDAT', zlib.compress(rows)) + block(b'IEND', b'')
    Path('dist', name).write_bytes(data)
