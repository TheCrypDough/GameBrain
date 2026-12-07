"""Build an elevation grid in the Earth Studio local frame."""

import hashlib
import json
import struct
import sys
import zlib
from decimal import Decimal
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


def open_elevation(path):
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
            return (samples, ~source.transform, source.crs, {"horizontalCrs": source.crs.to_string(),
                    "rasterSize": [source.width, source.height], "bounds": list(source.bounds)})


def coordinate_grid(settings):
    size = settings["samples"]
    step = Decimal(str(settings["span"])) / (size - 1)
    west, south = Decimal(str(settings["west"])), Decimal(str(settings["south"]))
    east = np.array([float(west + index * step) for index in range(size)])
    north = np.array([float(south + index * step) for index in range(size - 1, -1, -1)])
    return np.meshgrid(east, north)


def read_elevation(raster, settings, region=False):
    samples, inverse, crs, source = raster
    anchor = settings["anchor"]
    radius = anchor["radius"]
    projection = CRS.from_proj4(
        f"+proj=ortho +lat_0={anchor['latitude']} +lon_0={anchor['longitude']} +R={radius} +units=m +no_defs"
    )
    wrap = settings.get("sourceGeocells") or settings.get("sourceSubsets")
    if wrap:
        west, _, east, _ = source["bounds"]
        center = (west + east) / 2
    if region:
        east, north = coordinate_grid(settings)
    else:
        west, south, span, size = (settings[field] for field in ("west", "south", "span", "samples"))
        east, north = np.meshgrid(np.linspace(west, west + span, size), np.linspace(south + span, south, size))
    ground_east, ground_north = east.ravel(), north.ravel()
    # Projected horizontal distance expands with radial height. Find the ground
    # coordinates that land on the requested regular grid at the sampled height.
    with rasterio.Env(PROJ_NETWORK="OFF", GDAL_CHECK_WITH_INVERT_PROJ="YES"):
        for _ in range(8):
            x, y = transform(projection, crs, ground_east, ground_north)
            x = np.asarray(x)
            if wrap:
                x += np.rint((center - x) / 360) * 360
            columns, rows = inverse * (x, np.asarray(y))
            heights = interpolate(samples, columns, rows, clamp_edges=True).reshape(east.shape)
            if heights.min() < -12000 or heights.max() > 10000:
                raise ValueError("Elevation samples fall outside the supported range in metres.")
            radial = radius + heights + settings["verticalOffset"]
            next_east, next_north = (east * radius / radial).ravel(), (north * radius / radial).ravel()
            stable = (np.abs(next_east - ground_east) <= 0.001) & (np.abs(next_north - ground_north) <= 0.001)
            if stable.all():
                # The first estimate may be clamped. The final samples must all have real data.
                interpolate(samples, columns, rows)
                return np.sqrt(radial * radial - east * east - north * north) - radius, source
            if region:
                # Freeze a sample at its own convergence point, including at shared tile edges.
                ground_east = np.where(stable, ground_east, next_east)
                ground_north = np.where(stable, ground_north, next_north)
            else:
                ground_east, ground_north = next_east, next_north
    raise ValueError("The elevation surface could not be aligned to the regular tile grid.")


def lattice(x, y, seed):
    # Hash signed lattice coordinates, keeping all arithmetic in unsigned 32-bit space.
    value = x.astype(np.uint32) * np.uint32(374761393) ^ y.astype(np.uint32) * np.uint32(668265263) ^ np.uint32(seed)
    value = (value ^ (value >> 13)) * np.uint32(1274126177)
    value ^= value >> 16
    return value.astype(np.float64) / 2147483647.5 - 1


def value_noise(east, north, seed):
    x, y = np.floor(east).astype(np.int64), np.floor(north).astype(np.int64)
    u, v = east - x, north - y
    u = u**3 * (u * (u * 6 - 15) + 10)
    v = v**3 * (v * (v * 6 - 15) + 10)
    south = (1 - u) * lattice(x, y, seed) + u * lattice(x + 1, y, seed)
    north = (1 - u) * lattice(x, y + 1, seed) + u * lattice(x + 1, y + 1, seed)
    return (1 - v) * south + v * north


def generate_elevation(recipe):
    options = recipe["generator"]
    if recipe["schema"] != 1 or options["algorithm"] != "gamebrain-terrain-v1":
        raise ValueError("This terrain recipe version is unsupported.")
    east, north = coordinate_grid(recipe)
    x, y = east / options["scaleMeters"], north / options["scaleMeters"]
    seed = options["seed"]
    broad = value_noise(x, y, seed)
    fine = value_noise(2 * x, 2 * y, seed ^ 0x9E3779B9)
    detail = value_noise(4 * x, 4 * y, seed ^ 0x85EBCA6B)
    rolling = 0.67 * broad + 0.23 * fine + 0.10 * detail
    shape = options["landform"]
    if shape == "coast":
        shore = np.clip(y * 1.5 + broad * 0.9, -1, 1)
        surface = 0.74 * shore + 0.26 * rolling
    elif shape == "mountains":
        ridges = 2 * (1 - np.abs(broad + 0.24 * fine).clip(0, 1)) ** 2 - 1
        surface = 0.84 * ridges + 0.16 * detail
    elif shape == "hills":
        surface = rolling
    else:
        raise ValueError("This landform is unsupported.")
    heights = options["baseElevationMeters"] + options["reliefMeters"] * np.clip(surface, -1, 1)
    return heights, {"kind": "procedural", "generator": options}


def write_tile(work_dir, settings, heights, source, source_hash):
    west, south, span, size = (settings[field] for field in ("west", "south", "span", "samples"))
    north = south + span
    step = span / (size - 1)
    tiles = {
        "axisOrder": ["east", "north", "up"],
        "metersPerSample": step,
        "rows": size, "columns": size,
        "westMeters": west, "southMeters": south, "northMeters": north, "eastMeters": west + span,
    }
    heightmap_path = work_dir / "heightmap.png"
    heightmap = write_heightmap(heightmap_path, heights, settings["heightEncoding"])
    source = {**source, "filename": settings["sourceName"], "sha256": source_hash,
              "verticalDatum": settings["verticalDatum"], "verticalOffsetMeters": settings["verticalOffset"],
              "credit": settings["credit"], "rights": settings["rights"], "url": settings["sourceUrl"]}
    if settings.get("provider"):
        source["provider"] = settings["provider"]
    if settings.get("sourceGeocells"):
        source["geocells"] = settings["sourceGeocells"]
    if settings.get("sourceSubsets"):
        source["subsets"] = settings["sourceSubsets"]
    receipt = {"schema": 1, "rasterio": rasterio.__version__, "title": settings["title"], "anchor": settings["anchor"],
               "source": source, "grid": tiles,
               "camera": settings["camera"], "axisOrderGlb": ["east", "up", "south"], "heightmap": heightmap}
    (work_dir / "terrain.json").write_text(json.dumps(receipt, indent=2), encoding="utf-8")
    heights.astype("<f4").tofile(work_dir / "heights.bin")


def build_region(entries):
    first = Path(entries[0]["source"])
    imported = first.suffix != ".json"
    raster = open_elevation(first) if imported else None
    requested = entries[0]["settings"].get("sourceRaster")
    if requested:
        source = raster[3]
        if (source["horizontalCrs"] != "EPSG:4326" or source["rasterSize"] != requested["size"]
                or not np.allclose(source["bounds"], requested["bounds"], rtol=0, atol=1e-8)):
            raise ValueError("The USGS GeoTIFF does not match the requested extent and raster size.")
    raster_hash = digest(first) if imported else None
    derive_range = imported and len(entries) > 1 and entries[0]["settings"]["heightEncoding"] is None
    low, high = np.inf, -np.inf
    for entry in entries:
        source_path, work_dir = Path(entry["source"]), Path(entry["directory"])
        settings = entry["settings"]
        if imported:
            heights, source = read_elevation(raster, settings, region=len(entries) > 1)
        else:
            heights, source = generate_elevation(json.loads(source_path.read_text(encoding="utf-8")))
        if derive_range:
            low = min(low, float(heights.min()))
            high = max(high, float(heights.max()))
            np.save(work_dir / "regional-elevations.npy", heights, allow_pickle=False)
        else:
            write_tile(work_dir, settings, heights, source, raster_hash if imported else digest(source_path))
    if derive_range:
        for entry in entries:
            settings = {**entry["settings"], "heightEncoding": {"min": low, "max": high}}
            work_dir = Path(entry["directory"])
            cache = work_dir / "regional-elevations.npy"
            write_tile(work_dir, settings, np.load(cache, allow_pickle=False), raster[3], raster_hash)
            cache.unlink()


if __name__ == "__main__":
    if sys.argv[1:] == ["--check"]:
        print("GameBrain Rasterio " + rasterio.__version__)
    else:
        try:
            if sys.argv[1] == "--region":
                build_region(json.loads(Path(sys.argv[2]).read_text(encoding="utf-8")))
            else:
                source, config, directory = sys.argv[1:]
                build_region([{"source": source, "directory": directory,
                               "settings": json.loads(Path(config).read_text(encoding="utf-8"))}])
        except ValueError as error:
            print(f"GameBrain Terrain: {error}", file=sys.stderr)
            raise SystemExit(2)
