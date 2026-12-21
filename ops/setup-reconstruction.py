"""Optional CPU pose recovery and local Gaussian training. Runs only at host setup."""

import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tarfile
import tempfile
from urllib.request import Request, urlopen
import venv
import zipfile

WIN = os.name == "nt"
ROOT = "https://github.com/ArthurBrussee/brush/releases/download/v0.3.0/"
BUNDLE = {
    "Windows": ("brush-app-x86_64-pc-windows-msvc.zip", 158791348,
                "b68e3e9cf052d51bf3ee30776fa5a364de7f2ba13b58443128ff797bb7bcfcd6",
                "37e46cbf808b9983dd15a5f9a25328dbe43e7e06d53c4f59fbeaeb10e3a5b34a"),
    "Linux": ("brush-app-x86_64-unknown-linux-gnu.tar.xz", 44242224,
              "4f0f9a8785d1951c62df26aae247c02c5bba32b00f40b06df4e1c9b867399e20",
              "13d28ee06a388bc4e987774e890b594d60a75bba26064e82b4ee338a78f158a4"),
}
WHEELS = {
    "Windows": [
        "pupil-apriltags==1.0.4.post11 --hash=sha256:9c7401e008a2d0725167a08398764dd9b1a35085aad79e9ae8ea8b2e19f00c1e",
        "pycolmap==4.2.1 --hash=sha256:b6a562b33bcbf0757c7b28c33b9166e095fa5451f9a4b38236018cf8a8d49380",
        "numpy==2.5.5 --hash=sha256:919eb420662b0b4ba34889df503f3d5329775b0c1d5f7e5f5af4fba8315b1e30",
        "pillow==13.0.0 --hash=sha256:ff3fe9eb621fbb9db4c4be33ab946f6bac5f98ab50ca8d3260503653656c961b",
    ],
    "Linux": [
        "pupil-apriltags==1.0.4.post11 --hash=sha256:eb7a4f1228b71dbb94ba26f16ffc6378cf86b6be8ebb7a4b7d3d4a48aa121916",
        "pycolmap==4.2.1 --hash=sha256:711cef7bd0d30326a5d75967043371c98667f24db305b8cd5cd19339d02a7073",
        "numpy==2.5.5 --hash=sha256:704d819265e5d1064d932968e9ee85fff2103ccc78c05b878c06943ba27b8507",
        "pillow==13.0.0 --hash=sha256:42d63be3af4f9b951b199b0a9d23365d37ab14687e6d77b74940432c8515c4ca",
    ],
}


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def install_brush(root, exe):
    archive, size, expected, binary_hash = BUNDLE[platform.system()]
    if exe.exists():
        if digest(exe) != binary_hash:
            sys.exit("The local Brush binary differs. Check the installation before continuing.")
        return
    print("Checking the official Brush 0.3.0 package…", flush=True)
    with tempfile.TemporaryDirectory(prefix="setup-", dir=root) as folder:
        bundle = Path(folder) / archive
        req = Request(ROOT + archive, headers={"User-Agent": "GameBrain-host-setup"})
        with urlopen(req, timeout=90) as src, bundle.open("xb") as f:
            while data := src.read(1024 * 1024):
                if f.tell() + len(data) > size:
                    sys.exit("The Brush package is larger than expected.")
                f.write(data)
        if bundle.stat().st_size != size or digest(bundle) != expected:
            sys.exit("The Brush package does not match the published release.")
        binary = Path(folder) / exe.name
        for name, target in [(exe.name, binary), ("LICENSE", Path(folder) / "Brush-LICENSE")]:
            with target.open("xb") as output:
                if WIN:
                    with zipfile.ZipFile(bundle) as z, z.open(name) as src:
                        shutil.copyfileobj(src, output)
                else:
                    member = archive.removesuffix(".tar.xz") + "/" + name
                    with tarfile.open(bundle, "r:xz") as z, z.extractfile(member) as src:
                        shutil.copyfileobj(src, output)
        if digest(binary) != binary_hash:
            sys.exit("Unexpected Brush executable.")
        license_file = root / "Brush-LICENSE"
        if not license_file.exists():
            (Path(folder) / "Brush-LICENSE").rename(license_file)
        binary.chmod(0o700)
        binary.rename(exe)


def main():
    system = platform.system()
    if system not in WHEELS or platform.machine().lower() not in {"x86_64", "amd64"} or sys.version_info[:2] != (3, 12):
        sys.exit("Use 64-bit Python 3.12 on x86-64 Linux or Windows for these pinned builds.")
    root = Path(sys.argv[1])
    if not root.is_absolute() or not root.name or root.is_symlink():
        sys.exit("Choose a dedicated local reconstruction directory.")
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    marker = root / "gamebrain-reconstruction.json"
    environment = root / "python"
    runtime = environment / ("Scripts/python.exe" if WIN else "bin/python")
    brush = root / ("brush_app.exe" if WIN else "brush_app")
    if any(v.is_symlink() for v in [marker, environment, brush]):
        sys.exit("Use a local directory for the reconstruction tools.")
    record = {"format": 1, "brush": "0.3.0", "pycolmap": "4.2.1", "installed": False}
    if marker.is_file():
        current = json.loads(marker.read_text("utf8"))
        if {**current, "installed": False} != record:
            sys.exit("Inspect the existing reconstruction setup before changing it.")
    elif any(root.iterdir()):
        sys.exit("Choose an empty GAMEBRAIN_RECONSTRUCTION_TOOLS directory.")
    else:
        with marker.open("x", encoding="utf8") as f:
            json.dump(record, f)
    if not runtime.is_file():
        venv.EnvBuilder(with_pip=True).create(environment)
    command = [str(runtime), "-I", "-B"]
    with tempfile.TemporaryDirectory(prefix="packages-", dir=root) as tmp:
        requirements = Path(tmp) / "requirements.txt"
        requirements.write_text("\n".join(WHEELS[system]), encoding="ascii")
        subprocess.run(command + ["-m", "pip", "--isolated", "install", "--disable-pip-version-check",
                                  "--only-binary=:all:", "--no-input", "--no-cache-dir", "--no-deps",
                                  "--require-hashes", "-r", str(requirements)], check=True, timeout=400)
    subprocess.run(command + ["-c", "import numpy,pycolmap,PIL;assert (pycolmap.__version__,numpy.__version__,PIL.__version__)==('4.2.1','2.5.5','13.0.0')"],
                   check=True, timeout=60)
    subprocess.run(command + ["-c", "from importlib.metadata import version; from pupil_apriltags import Detector; "
                              "assert version('pupil-apriltags')=='1.0.4.post11'; Detector(families='tag36h11')"],
                   check=True, timeout=60)
    install_brush(root, brush)
    record["installed"] = True
    marker.write_text(json.dumps(record), encoding="utf8")
    print("Installed the private reconstruction tools. Run a sample to check GPU support on this host.")


if __name__ == "__main__":
    main()
