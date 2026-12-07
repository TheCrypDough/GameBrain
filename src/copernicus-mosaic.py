"""Crop public Copernicus geocells into the elevation raster for a Studio region."""

import json
import math
import sys
from itertools import groupby
from operator import itemgetter
from pathlib import Path

import numpy as np
import rasterio
from affine import Affine
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from rasterio.windows import Window, from_bounds


def output_axis(low, high, density):
    # Align output sample centres to the provider's degree grid, including the antimeridian.
    step = max(1, math.ceil((high - low) * density / 4093)) / density
    first = math.floor(low / step)
    last = math.ceil(high / step)
    return first * step, last * step, step, last - first + 1


def source_window(dataset, bounds, shift):
    west, south, east, north = bounds
    selection = from_bounds(west - shift, south, east - shift, north, transform=dataset.transform)
    left = max(0, math.floor(selection.col_off) - 2)
    top = max(0, math.floor(selection.row_off) - 2)
    right = min(dataset.width, math.ceil(selection.col_off + selection.width) + 2)
    bottom = min(dataset.height, math.ceil(selection.row_off + selection.height) + 2)
    return Window(left, top, right - left, bottom - top)


def read_cell(tile, bounds):
    dx, dy = 1 / tile["columns"], 1 / tile["rows"]
    expected = from_origin(tile["west"] - dx / 2, tile["south"] + 1 + dy / 2, dx, dy)
    shift = tile["mosaicWest"] - tile["west"]
    with rasterio.open(tile["path"], driver="GTiff", sharing=False, GEOREF_SOURCES="INTERNAL") as dataset:
        if (dataset.driver != "GTiff" or dataset.count != 1 or dataset.dtypes[0] != "float32"
                or dataset.crs is None or dataset.crs.to_epsg() != 4326 or dataset.tags().get("AREA_OR_POINT") != "Point"
                or dataset.width != tile["columns"] or dataset.height != tile["rows"]
                or not np.allclose(dataset.transform, expected, rtol=0, atol=1e-9)):
            raise ValueError("A Copernicus GeoTIFF does not match its published source tile grid.")
        window = source_window(dataset, bounds, shift)
        if window.width <= 0 or window.height <= 0:
            return None
        heights = dataset.read(1, window=window, masked=True).filled(np.nan)
        return heights, Affine.translation(shift, 0) * dataset.window_transform(window)


def read_band(tiles, bounds):
    cells = [cell for tile in tiles if (cell := read_cell(tile, bounds)) is not None]
    if not cells:
        return None
    if len(cells) == 1:
        return cells[0]
    # Join this band's native columns before warping so bilinear sampling can cross a provider seam.
    transform = min((placement for _, placement in cells), key=lambda placement: placement.c)
    windows = [(round((placement.c - transform.c) / transform.a), pixels) for pixels, placement in cells]
    width = max(start + pixels.shape[1] for start, pixels in windows)
    heights = np.full((cells[0][0].shape[0], width), np.nan, dtype="float32")
    for start, pixels in windows:
        heights[:, start:start + pixels.shape[1]] = pixels
    return heights, transform


def mosaic(plan, output):
    west, south, east, north = plan["bounds"]
    sources = plan["sources"]
    west, _, dx, width = output_axis(west, east, max(tile["columns"] for tile in sources))
    _, north, dy, height = output_axis(south, north, max(tile["rows"] for tile in sources))
    transform = from_origin(west - dx / 2, north + dy / 2, dx, dy)
    bounds = rasterio.transform.array_bounds(height, width, transform)
    heights = np.full((height, width), np.nan, dtype="float32")
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_PAM_ENABLED="NO", PROJ_NETWORK="OFF"):
        # Latitude spacing is constant. Output rows land on native rows, while longitude spacing varies by band.
        by_south = itemgetter("south")
        for _, tiles in groupby(sorted(sources, key=by_south), key=by_south):
            band = read_band(tiles, bounds)
            if band is None:
                continue
            pixels, placement = band
            reproject(pixels, heights, src_transform=placement, dst_transform=transform,
                      src_crs="EPSG:4326", dst_crs="EPSG:4326", src_nodata=np.nan, dst_nodata=np.nan,
                      init_dest_nodata=False, resampling=Resampling.bilinear, num_threads=2)
        if not np.isfinite(heights).any():
            raise ValueError("The public Copernicus tiles do not cover the selected extent.")
        with rasterio.open(output, "w", driver="GTiff", width=width, height=height, count=1, dtype="float32",
                           crs="EPSG:4326", transform=transform, nodata=np.nan, compress="deflate", predictor=3) as raster:
            raster.write(heights, 1)
            raster.set_band_unit(1, "m")
            raster.update_tags(COPYRIGHT=plan["credit"], TERRAIN_LICENCE=plan["rights"])


if __name__ == "__main__":
    try:
        mosaic(json.loads(Path(sys.argv[1]).read_text(encoding="utf-8")), Path(sys.argv[2]))
    except (ValueError, rasterio.errors.RasterioError) as error:
        print(f"GameBrain Mosaic: {error}", file=sys.stderr)
        raise SystemExit(2)
