"""Inspect a local CTranslate2 model or caption one private PCM recording."""
import hashlib
import json
import os
from pathlib import Path
import sys

os.environ.update(HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1", OMP_NUM_THREADS="2")

from faster_whisper import WhisperModel, __version__
import numpy as np


def fingerprint(folder):
    names = ["config.json", "model.bin", "tokenizer.json"]
    names += [n for n in ("vocabulary.json", "vocabulary.txt", "preprocessor_config.json")
              if (folder / n).is_file()]
    if not any(n.startswith("vocabulary.") for n in names):
        raise ValueError("Missing vocabulary")
    h = hashlib.sha256(__version__.encode())
    for name in names:
        with (folder / name).open("rb") as source:
            h.update(name.encode())
            for chunk in iter(lambda: source.read(1024 * 1024), b""):
                h.update(chunk)
    return h.hexdigest()


def run():
    folder = Path(sys.argv[1])
    if not folder.is_absolute() or not folder.is_dir():
        raise ValueError("Expected a local model folder")
    digest = fingerprint(folder)
    if len(sys.argv) == 2:
        return {"digest": digest, "version": __version__}
    draft = sys.argv[2:] == ["--dictate"]
    if not draft and digest != sys.argv[2]:
        return {"changed": True}
    model = WhisperModel(str(folder), device="cpu", compute_type="int8", cpu_threads=2,
                         local_files_only=True)
    if fingerprint(folder) != digest:
        return {"changed": True}
    if draft:
        samples = np.frombuffer(sys.stdin.buffer.read(90 * 16000 * 2 + 1), dtype="<i2")
    else:
        samples = np.fromfile(sys.argv[3], dtype="<i2")
    audio = samples.astype(np.float32) / 32768.0
    # A short pause can mark a new line even while the musical score continues.
    segments, info = model.transcribe(
        audio, vad_filter=True, vad_parameters={"min_silence_duration_ms": 650, "speech_pad_ms": 200},
        word_timestamps=True, condition_on_previous_text=False, beam_size=5,
    )
    words = []
    for segment in segments:
        for w in segment.words or []:
            words.append([round(1000 * w.start), round(1000 * w.end), w.word])
    return {"language": info.language, "words": words}


if __name__ == "__main__":
    print(json.dumps(run(), allow_nan=False))
