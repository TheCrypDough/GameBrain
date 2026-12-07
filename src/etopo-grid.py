"""Read exact ETOPO grid cells from NOAA ERDDAP into one geographic GeoTIFF."""

import csv
import json
import math
import sys
from pathlib import Path

import numpy as np
import rasterio
from rasterio.transform import from_origin


def read_subset(source, y_start, rows, heights):
    path = Path(source["path"])
    with path.open(encoding="utf-8-sig", newline="") as handle:
        cells = csv.reader(handle)
        if (next(cells, []) != ["latitude", "longitude", "z"]
                or next(cells, []) not in (["degrees_north", "degrees_east", ""], ["degrees_north", "degrees_east", "m"])):
            raise ValueError("The NOAA response does not identify a numeric ETOPO grid.")
        for row in range(rows):
            latitude = (y_start + row + 0.5) / 240 - 90
            for col in range(heights.shape[1]):
                value = next(cells, [])
                if len(value) != 3:
                    raise ValueError("The NOAA ETOPO grid is incomplete.")
                lat, lon, z = map(float, value)
                longitude = (source["firstColumn"] + col + 0.5) / 240
                if not math.isclose(lat, latitude, rel_tol=0, abs_tol=1e-8) or not math.isclose(lon, longitude, rel_tol=0, abs_tol=1e-8):
                    raise ValueError("The NOAA ETOPO grid does not match the requested extent or sample order.")
                if not -12_000 <= z <= 10_000:
                    raise ValueError("The NOAA ETOPO grid contains a missing or unsupported elevation.")
                heights[rows - 1 - row, col] = z
        if next(cells, None) is not None:
            raise ValueError("The NOAA ETOPO response has more samples than requested.")


def build(plan, output):
    rows, columns = plan["rows"], plan["columns"]
    heights = np.empty((rows, columns), dtype="float32")
    column = 0
    for source in plan["sources"]:
        end = column + source["columns"]
        read_subset(source, plan["yStart"], rows, heights[:, column:end])
        column = end
    if column != columns:
        raise ValueError("The NOAA ETOPO source rasters do not fill the requested columns.")
    transform = from_origin(plan["xStart"] / 240, (plan["yStart"] + rows) / 240 - 90, 1 / 240, 1 / 240)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_PAM_ENABLED="NO", PROJ_NETWORK="OFF"):
        with rasterio.open(output, "w", driver="GTiff", width=columns, height=rows, count=1, dtype="float32",
                           crs="EPSG:4326", transform=transform, compress="deflate", predictor=3) as raster:
            raster.write(heights, 1)
            raster.set_band_unit(1, "m")
            raster.update_tags(COPYRIGHT=plan["credit"], TERRAIN_LICENCE=plan["rights"], VERTICAL_DATUM="EGM2008")


if __name__ == "__main__":
    try:
        build(json.loads(Path(sys.argv[1]).read_text(encoding="utf-8")), Path(sys.argv[2]))
    except (ValueError, csv.Error, rasterio.errors.RasterioError) as error:
        print(f"GameBrain ETOPO: {error}", file=sys.stderr)
        raise SystemExit(2)
