"""Local-only normalization of one selected image; stdout contains canonical PNG."""
import io
import os
import sys
import warnings
from PIL import Image, ImageOps

MAX_BYTES = 384 * 1024
Image.MAX_IMAGE_PIXELS = 25_000_000
warnings.simplefilter('error', Image.DecompressionBombWarning)

def main():
    if len(sys.argv) != 2 or os.path.getsize(sys.argv[1]) > 24 * 1024 * 1024:
        raise ValueError()
    with Image.open(sys.argv[1]) as image:
        if image.format not in ('JPEG', 'PNG', 'WEBP') or getattr(image, 'n_frames', 1) != 1:
            raise ValueError()
        image = ImageOps.exif_transpose(image).convert('RGBA')
        # A fresh RGB image has no metadata from the original camera/photo.
        clean = Image.new('RGB', image.size, 'white')
        clean.paste(image, mask=image.getchannel('A'))
        for size in (768, 640, 512, 448, 384, 320, 256):
            output = clean.copy()
            output.thumbnail((size, size), Image.Resampling.LANCZOS)
            buffer = io.BytesIO()
            output.save(buffer, 'PNG', optimize=True)
            if buffer.tell() <= MAX_BYTES:
                sys.stdout.buffer.write(buffer.getvalue())
                return
        raise ValueError()

if __name__ == '__main__':
    try:
        main()
    except Exception:
        # Do not put input paths or metadata in errors.
        print('Unable to normalize selected image', file=sys.stderr)
        sys.exit(1)
