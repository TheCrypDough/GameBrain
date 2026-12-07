"""Resample an independent elevation GeoTIFF into an Earth Studio local tile."""

import hashlib
import json
import struct
import sys
import zlib
from pathlib import Path

import numpy as np
import rasterio
from rasterio.crs import CRS
from rasterio.warp import transform


def digest(path):
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def png_chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def write_heightmap(path, heights, shared):
    minimum = float(heights.min())
    maximum = float(heights.max())
    low, high = (shared["min"], shared["max"]) if shared else (minimum, maximum)
    if not low <= minimum <= maximum <= high:
        raise ValueError("The shared heightmap range does not cover this tile's elevations.")
    units = (high - low) / 65535
    encoded = np.rint((heights - low) / units).astype(">u2") if units else np.zeros(heights.shape, dtype=">u2")
    rows = b"".join(b"\0" + row.tobytes() for row in encoded)
    shape = struct.pack(">2I5B", heights.shape[1], heights.shape[0], 16, 0, 0, 0, 0)
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + png_chunk(b"IHDR", shape) +
                     png_chunk(b"IDAT", zlib.compress(rows)) + png_chunk(b"IEND", b""))
    return {"minimumMeters": low, "maximumMeters": high, "metersPerCode": units, "rowOrder": "north-to-south",
            "elevationMinimumMeters": minimum, "elevationMaximumMeters": maximum}


def interpolate(raster, columns, rows, clamp_edges=False):
    columns = columns - 0.5
    rows = rows - 0.5
    last_row, last_column = np.array(raster.shape) - 1
    if not np.isfinite(columns).all() or not np.isfinite(rows).all():
        raise ValueError("The elevation projection is invalid at this location.")
    if not clamp_edges and (columns.min() < -1e-8 or columns.max() > last_column + 1e-8
                            or rows.min() < -1e-8 or rows.max() > last_row + 1e-8):
        raise ValueError("The selected tile extends outside valid elevation coverage. Move it or reduce its size.")
    columns = np.clip(columns, 0, last_column)
    rows = np.clip(rows, 0, last_row)
    left, top = columns.astype(np.intp), rows.astype(np.intp)
    right, bottom = np.minimum(left + 1, last_column), np.minimum(top + 1, last_row)
    across, down = columns - left, rows - top
    heights = np.zeros(columns.size)
    for row, column, weight in (
        (top, left, (1 - down) * (1 - across)), (top, right, (1 - down) * across),
        (bottom, left, down * (1 - across)), (bottom, right, down * across),
    ):
        heights += np.where(weight > 0, raster[row, column], 0) * weight
    if not np.isfinite(heights).all():
        raise ValueError("The selected tile contains missing elevation samples.")
    return heights


def read_elevation(path, projection, east, north, radius, offset):
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_PAM_ENABLED="NO", GDAL_NUM_THREADS="2",
                      PROJ_NETWORK="OFF", GDAL_CHECK_WITH_INVERT_PROJ="YES"):
        with rasterio.open(path, driver="GTiff", sharing=False, GEOREF_SOURCES="INTERNAL") as source:
            if (source.driver != "GTiff" or source.count != 1 or not source.crs
                    or not (source.crs.is_geographic or source.crs.is_projected)
                    or source.crs.to_wkt().startswith(("COMPD_CS[", "COMPOUNDCRS["))
                    or source.width < 2 or source.height < 2 or source.width * source.height > 25_000_000
                    or source.dtypes[0] not in {"int16", "uint16", "int32", "uint32", "float32", "float64"}):
                raise ValueError("Use a single-band elevation GeoTIFF with a 2D horizontal CRS and up to 25 million samples.")
            if source.units[0] and source.units[0].lower() not in {"m", "meter", "metre", "meters", "metres"}:
                raise ValueError("The elevation band must use metres.")
            if not np.isfinite([source.scales[0], source.offsets[0], *source.transform]).all() or source.scales[0] == 0:
                raise ValueError("The elevation scale or georeferencing is invalid.")

            samples = source.read(1, masked=True, out_dtype="float64").filled(np.nan)
            samples *= source.scales[0]
            samples += source.offsets[0]
            inverse = ~source.transform
            ground_east, ground_north = east, north
            # Projected horizontal distance expands with radial height. Find the ground
            # coordinates that land on the requested regular grid at the sampled height.
            for _ in range(8):
                x, y = transform(projection, source.crs, ground_east, ground_north)
                columns, rows = inverse * (np.asarray(x), np.asarray(y))
                heights = interpolate(samples, columns, rows, clamp_edges=True)
                if heights.min() < -12000 or heights.max() > 10000:
                    raise ValueError("Elevation samples fall outside the supported range in metres.")
                radial = radius + heights + offset
                next_east, next_north = east * radius / radial, north * radius / radial
                if max(np.max(np.abs(next_east - ground_east)), np.max(np.abs(next_north - ground_north))) <= 0.001:
                    # Clamping can initialize an elevated sample whose ground point
                    # moves inside the raster. The final position must have real data.
                    interpolate(samples, columns, rows)
                    local_height = np.sqrt(radial * radial - east * east - north * north) - radius
                    return local_height, {"horizontalCrs": source.crs.to_string(),
                                          "rasterSize": [source.width, source.height], "bounds": list(source.bounds)}
                ground_east, ground_north = next_east, next_north
            raise ValueError("The elevation surface could not be aligned to the regular tile grid.")


def build(input_path, settings_path, work_dir):
    settings = json.loads(settings_path.read_text(encoding="utf-8"))
    anchor = settings["anchor"]
    radius = anchor["radius"]
    west, south, span, size = (settings[field] for field in ("west", "south", "span", "samples"))
    north = south + span
    step = span / (size - 1)
    # Use the spherical orthographic axes already used by the Earth Studio importer.
    projection = CRS.from_proj4(
        f"+proj=ortho +lat_0={anchor['latitude']} +lon_0={anchor['longitude']} +R={radius} +units=m +no_defs"
    )
    east, northing = np.meshgrid(np.linspace(west, west + span, size), np.linspace(north, south, size))
    heights, source = read_elevation(input_path, projection, east.ravel(), northing.ravel(), radius, settings["verticalOffset"])
    heights = heights.reshape((size, size))
    tiles = {
        "axisOrder": ["east", "north", "up"],
        "metersPerSample": step,
        "rows": size, "columns": size,
        "westMeters": west, "southMeters": south, "northMeters": north, "eastMeters": west + span,
    }
    heightmap_path = work_dir / "heightmap.png"
    heightmap = write_heightmap(heightmap_path, heights, settings["heightEncoding"])
    source.update({"filename": settings["sourceName"], "sha256": digest(input_path),
                   "verticalDatum": settings["verticalDatum"], "verticalOffsetMeters": settings["verticalOffset"],
                   "credit": settings["credit"], "rights": settings["rights"], "url": settings["sourceUrl"]})
    receipt = {"schema": 1, "rasterio": rasterio.__version__, "title": settings["title"], "anchor": anchor, "source": source, "grid": tiles,
               "camera": settings["camera"], "axisOrderGlb": ["east", "up", "south"], "heightmap": heightmap}
    (work_dir / "terrain.json").write_text(json.dumps(receipt, indent=2), encoding="utf-8")
    heights.astype("<f4").tofile(work_dir / "heights.bin")


if __name__ == "__main__":
    if sys.argv[1:] == ["--check"]:
        print("GameBrain Rasterio " + rasterio.__version__)
    else:
        try:
            build(*(Path(path) for path in sys.argv[1:]))
        except ValueError as error:
            print(f"GameBrain Terrain: {error}", file=sys.stderr)
            raise SystemExit(2)
