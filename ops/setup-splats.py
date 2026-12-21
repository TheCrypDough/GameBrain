"""Install the optional local photo worker into its own per-user directory."""

import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from urllib.parse import urlsplit
from urllib.request import urlopen
import venv


def main():
    target, url, digest, size = sys.argv[1:]
    root = Path(target)
    marker = root / "gamebrain-depth.json"
    env = root / "python"
    runtime = env / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    model = root / "depth-anything-v2-small.onnx"
    if not root.is_absolute() or not root.name or root.is_symlink():
        sys.exit("Choose a dedicated local photo tools folder.")
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    if marker.exists():
        record = json.loads(marker.read_text("utf8"))
        if record.get("format") != 1 or record.get("model") != digest:
            sys.exit("Check the existing photo tools installation before changing it.")
    elif any(root.iterdir()):
        sys.exit("Choose an unused GAMEBRAIN_PHOTO_TOOLS directory.")
    else:
        with marker.open("x", encoding="utf8") as out:
            json.dump({"format": 1, "model": digest, "installed": False}, out)

    if env.is_symlink() or model.is_symlink() or marker.is_symlink():
        sys.exit("Use a local folder for the photo tools.")
    if not runtime.is_file():
        venv.EnvBuilder(with_pip=True).create(env)
    command = [str(runtime), "-I", "-B"]
    packages = ["numpy==2.5.5", "onnxruntime==1.32.0", "Pillow==13.0.0"]
    probe = ("from importlib.metadata import version,PackageNotFoundError\n"
             "import sys\ntry:\n"
             "    sys.exit(any(version(k) != v for k,v in [p.split('==') for p in sys.argv[1:]]))\n"
             "except PackageNotFoundError:\n    sys.exit(1)")
    if subprocess.run(command + ["-c", probe, *packages], timeout=25).returncode:
        subprocess.run(command + ["-m", "pip", "--isolated", "install",
                                  "--disable-pip-version-check", "--no-cache-dir", "--no-compile",
                                  "--only-binary=:all:", "--index-url", "https://pypi.org/simple",
                                  *packages], check=True, timeout=420)
    if model.exists():
        if model.stat().st_size != int(size) or hashlib.sha256(model.read_bytes()).hexdigest() != digest:
            sys.exit("Existing weights differ. Verify the original before replacing them.")
    else:
        print("Fetching the pinned Depth Anything V2 Small ONNX weights (99 MB).", flush=True)
        with tempfile.TemporaryDirectory(dir=root) as tmp:
            part = Path(tmp) / "weights"
            sha = hashlib.sha256()
            with urlopen(url, timeout=90) as response, part.open("xb") as dst:
                if urlsplit(response.geturl()).scheme != "https":
                    sys.exit("Use an encrypted connection to the model host.")
                while block := response.read(1024 * 1024):
                    sha.update(block)
                    dst.write(block)
                    if dst.tell() > int(size):
                        sys.exit("Unexpected weight size.")
            if sha.hexdigest() != digest or part.stat().st_size != int(size):
                sys.exit("Weight verification failed. Check the source and retry.")
            os.link(part, model)
    subprocess.run(command + ["-c", "import PIL,numpy,onnxruntime"], check=True, timeout=45)
    marker.write_text(json.dumps({"format": 1, "model": digest, "installed": True,
                                  "packages": packages, "source": url, "license": "Apache-2.0"},
                                 indent=2) + "\n", encoding="utf8")
    print("Ready for local photo splats. Restart Studio to enable the worker.")


if __name__ == "__main__":
    main()
