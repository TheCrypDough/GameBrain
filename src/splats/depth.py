"""One offline inference. Read bounded image bytes and emit a plain RGBAD grid."""

import hashlib
import io
from pathlib import Path
import struct
import sys
import warnings

import numpy as np
from PIL import Image, ImageOps

MAX_FILE = 16 * 1024 * 1024
MAX_GRID = 115200
Image.MAX_IMAGE_PIXELS = 24_000_000
warnings.simplefilter("error", Image.DecompressionBombWarning)


def picture(data):
    if not 1 <= len(data) <= MAX_FILE:
        raise ValueError("length")
    with Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP")) as src:
        w, h = src.size
        if min(w, h) < 32 or max(w, h) > 4 * min(w, h) or getattr(src, "n_frames", 1) != 1:
            raise ValueError("geometry")
        return ImageOps.exif_transpose(src)


def estimate(src):
    import onnxruntime as ort
    model = Path(sys.argv[1]).read_bytes()
    if hashlib.sha256(model).hexdigest() != sys.argv[2]:
        raise RuntimeError("weights")
    options = ort.SessionOptions()
    options.intra_op_num_threads, options.inter_op_num_threads = 4, 1
    options.log_severity_level = 3
    session = ort.InferenceSession(model, sess_options=options, providers=["CPUExecutionProvider"])
    ratio = min(518 / min(src.size), 924 / max(src.size))
    size = tuple(14 * round(n * ratio / 14) for n in src.size)
    rgb = np.asarray(src.convert("RGB").resize(size, Image.Resampling.BICUBIC), dtype=np.float32) / 255
    rgb -= np.array([.485, .456, .406], dtype=np.float32)
    rgb /= np.array([.229, .224, .225], dtype=np.float32)
    tensor = np.ascontiguousarray(rgb.transpose(2, 0, 1)[None, ...])
    values = session.run(["predicted_depth"], {"pixel_values": tensor})[0][0]
    if values.shape != size[::-1] or not np.isfinite(values).all():
        raise RuntimeError("depth")
    lo, hi = np.quantile(values, [.01, .99])
    depth = (values - lo) / max(hi - lo, 1e-6)
    return Image.fromarray(np.clip(depth, 0, 1).astype(np.float32))


def supplied(image):
    if image.mode.startswith("I;16"):
        values = np.asarray(image, dtype=np.float32) / 65535
    else:
        values = np.asarray(image.convert("L"), dtype=np.float32) / 255
    return Image.fromarray(values)


def main():
    stream = sys.stdin.buffer
    length, = struct.unpack("<I", stream.read(4))
    if not 1 <= length <= MAX_FILE:
        raise ValueError("length")
    data = stream.read(length)
    manual = stream.read(MAX_FILE + 1)
    if len(data) != length:
        raise ValueError("short read")
    src = picture(data)
    w, h = src.size
    ratio = min(1, (MAX_GRID / (w * h)) ** .5)
    shape = (int(w * ratio), int(h * ratio))
    rgba = src.convert("RGBA").resize(shape, Image.Resampling.LANCZOS)
    if manual:
        depth = picture(manual)
        if depth.size != src.size:
            return 4
        field = supplied(depth)
    else:
        try:
            field = estimate(src)
        except Exception:
            return 5
    values = np.asarray(field.resize(shape, Image.Resampling.BILINEAR))
    out = sys.stdout.buffer
    out.write(struct.pack("<4s4I", b"GBD1", w, h, *shape))
    out.write(rgba.tobytes())
    out.write(np.rint(np.clip(values, 0, 1) * 65535).astype("<u2").tobytes())
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception:
        sys.exit(3)
