from pathlib import Path
import sys
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


with ZipFile(sys.argv[1], "x") as package:
    for name in ("conf.lua", "main.lua"):
        entry = ZipInfo(name)
        entry.compress_type = ZIP_DEFLATED
        entry.external_attr = 0o100644 << 16
        package.writestr(entry, Path(name).read_bytes())
