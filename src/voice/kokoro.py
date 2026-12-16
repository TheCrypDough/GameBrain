"""Local CPU worker for the reviewed Kokoro 1.0 English voice pack."""
import hashlib
import importlib.metadata
import json
import math
from pathlib import Path
import sys
import wave

# thewh1teagle/kokoro-onnx release model-files-v1.1, English v1.0 weights.
# Verify both before either model is loaded, including after a readiness probe.
FILES = {
    "kokoro-v1.0.int8.onnx": (114119327, "ae315a79b623f244700e4afb9246c46a26066782e049ba174bf3ba433970ee9c"),
    "voices-v1.0.bin": (28214398, "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d"),
}


def verified(root, name):
    path = root / name
    size, expected = FILES[name]
    if not path.is_file() or path.stat().st_size != size:
        raise ValueError("Missing voice pack")
    with path.open("rb") as file:
        if hashlib.file_digest(file, "sha256").hexdigest() != expected:
            raise ValueError("Changed voice pack")
    return str(path)


def main(folder, mode, *args):
    if importlib.metadata.version("kokoro-onnx") != "0.6.1":
        raise ValueError("Unexpected Kokoro runtime")
    model, voices = (verified(Path(folder), name) for name in FILES)
    import numpy as np
    import onnxruntime as ort
    from kokoro_onnx import Kokoro

    if mode == "check":
        return {"version": "0.6.1"}

    voice, speed = args
    if mode != "record" or not 0.75 <= float(speed) <= 1.25:
        raise ValueError("Use the reviewed direction")
    language = {"a": "en-us", "b": "en-gb"}[voice[0]]
    text = Path("script.txt").read_text(encoding="utf-8")
    if not text.strip() or len(text) > 3000:
        raise ValueError("Invalid script")

    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(model, options, providers=["CPUExecutionProvider"])
    engine = Kokoro.from_session(session, voices)
    audio, rate, timings = engine.create_timed(text, voice=voice, speed=float(speed), lang=language)
    if (rate != 24000 or audio.ndim != 1 or not 0 < len(audio) <= 300 * rate
            or not np.isfinite(audio).all() or np.max(np.abs(audio)) < 0.001):
        raise ValueError("No usable reading")
    # The portrait uses four seconds. A playable line can use up to twelve.
    # Keep timing from this synthesis only. Repeating the line can change it.
    cues = []
    for phone in timings:
        if not math.isfinite(phone.start) or not math.isfinite(phone.end):
            raise ValueError("Invalid timing")
        if phone.start >= 12:
            break
        cues.append([phone.phoneme, round(phone.start * 1000), round(phone.end * 1000)])
    with wave.open("take.wav", "wb") as output:
        output.setparams((1, 2, rate, 0, "NONE", "not compressed"))
        output.writeframes(np.rint(np.clip(audio, -0.98, 0.98) * 32767).astype("<i2").tobytes())
    return {"voice": voice, "samples": len(audio), "cues": cues}


if __name__ == "__main__":
    print(json.dumps(main(*sys.argv[1:]), allow_nan=False, separators=(",", ":")))
