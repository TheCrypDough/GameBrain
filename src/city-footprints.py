"""Prepare local building footprints with constrained roof triangulation."""

import json
import math
import sys
from pathlib import Path

from shapely import constrained_delaunay_triangles
from shapely.errors import GEOSException
from shapely.geometry import MultiPolygon, Polygon
from shapely.geometry.polygon import orient


class OutsideDistrict(ValueError):
    pass


class DistrictVertexLimit(ValueError):
    pass


def number(value):
    return type(value) in (int, float) and math.isfinite(value)


def local_projection(anchor):
    lat0 = math.radians(anchor["latitude"])
    lon0 = math.radians(anchor["longitude"])
    radius = anchor["radius"]

    def project(coord):
        if (not isinstance(coord, list) or len(coord) not in (2, 3)
                or not all(number(value) for value in coord)
                or not -180 <= coord[0] <= 180 or not -90 <= coord[1] <= 90):
            raise ValueError("Invalid geographic coordinate")
        longitude, latitude = map(math.radians, coord[:2])
        delta = longitude - lon0
        cos_lat = math.cos(latitude)
        east = radius * cos_lat * math.sin(delta)
        north = radius * (math.cos(lat0) * math.sin(latitude) - math.sin(lat0) * cos_lat * math.cos(delta))
        up = math.sin(lat0) * math.sin(latitude) + math.cos(lat0) * cos_lat * math.cos(delta)
        if up <= 0 or math.hypot(east, north) > 80_000:
            raise OutsideDistrict("Footprint is outside the terrain region")
        return east, north

    return project


def read_polygons(geometry, project, count_vertices):
    if not isinstance(geometry, dict) or geometry.get("type") not in ("Polygon", "MultiPolygon"):
        raise ValueError("Expected Polygon or MultiPolygon")
    coordinates = geometry.get("coordinates")
    groups = [coordinates] if geometry["type"] == "Polygon" else coordinates
    if not isinstance(groups, list) or not groups:
        raise ValueError("Empty footprint")
    for group in groups:
        if not isinstance(group, list) or not group:
            raise ValueError("Empty footprint polygon")
        for ring in group:
            if not isinstance(ring, list) or not 4 <= len(ring) <= 8192 or ring[0] != ring[-1]:
                raise ValueError("Footprint rings must be closed with at least three vertices")
            count_vertices(len(ring) - 1)
    polygons = []
    for group in groups:
        rings = []
        for ring in group:
            points = [project(coord) for coord in ring]
            points = [point for index, point in enumerate(points) if index == 0 or point != points[index - 1]]
            if len(points) < 4 or len(set(points[:-1])) != len(points) - 1:
                raise ValueError("Repeated footprint vertex")
            rings.append(points)
        polygons.append(Polygon(rings[0], rings[1:]))
    if not MultiPolygon(polygons).is_valid or any(polygon.area <= 0.01 for polygon in polygons):
        raise ValueError("Invalid or overlapping footprint rings")
    return polygons


def layout_polygon(polygon):
    polygon = orient(polygon, sign=1)
    points = []
    rings = []
    for ring in [polygon.exterior, *polygon.interiors]:
        first = len(points)
        points.extend(list(ring.coords)[:-1])
        rings.append(list(range(first, len(points))))
    indices = {point: index for index, point in enumerate(points)}
    triangles = constrained_delaunay_triangles(polygon)
    if not math.isclose(triangles.area, polygon.area, rel_tol=1e-7, abs_tol=0.001):
        raise ValueError("Roof triangulation changed the footprint area")
    roof = [[indices[point] for point in list(orient(face, sign=1).exterior.coords)[:-1]]
            for face in triangles.geoms]
    if not roof:
        raise ValueError("No roof triangles")
    return {"points": points, "rings": rings, "roof": roof}


def building_heights(properties, settings):
    value = properties.get("height")
    floors = properties.get("num_floors")
    bottom = properties.get("min_height")
    if bottom is None:
        min_floor = properties.get("min_floor")
        bottom = min_floor * settings["floorHeight"] if number(min_floor) and min_floor > 0 else 0
    if not number(bottom) or not 0 <= bottom <= 1500:
        raise ValueError("Invalid building base height")
    if value is not None:
        origin = "reported"
    elif number(floors) and floors > 0:
        origin = "floors"
        value = floors * settings["floorHeight"]
    else:
        origin = "fallback"
        value = settings["fallbackHeight"]
    if not number(value) or not 0 < value <= 1500:
        raise ValueError("Invalid building height")
    return bottom, value, origin


def compile_footprints(source, settings, output):
    data = json.loads(source.read_text(encoding="utf-8"))
    options = json.loads(settings.read_text(encoding="utf-8"))
    features = data.get("features") if isinstance(data, dict) and data.get("type") == "FeatureCollection" else None
    if not isinstance(features, list) or not 1 <= len(features) <= 4000 or "crs" in data:
        raise ValueError("Use an RFC 7946 GeoJSON FeatureCollection with one to 4,000 building footprints.")
    project = local_projection(options["anchor"])
    buildings, skipped, used = [], [], set()
    vertex_count = 0

    def count_vertices(count):
        nonlocal vertex_count
        vertex_count += count
        if vertex_count > 150_000:
            raise DistrictVertexLimit("Choose a district with at most 150,000 footprint vertices.")

    for index, feature in enumerate(features, 1):
        identity = str(feature.get("id", f"feature-{index}"))[:150] if isinstance(feature, dict) else f"feature-{index}"
        try:
            if not isinstance(feature, dict) or feature.get("type") != "Feature" or identity in used:
                raise ValueError("Invalid or duplicate feature")
            used.add(identity)
            properties = feature.get("properties") or {}
            if not isinstance(properties, dict):
                raise ValueError("Invalid building properties")
            if properties.get("is_underground") is True:
                skipped.append({"id": identity, "reason": "underground"})
                continue
            polygons = read_polygons(feature.get("geometry"), project, count_vertices)
            bottom, height, height_source = building_heights(properties, options)
            parts = [layout_polygon(polygon) for polygon in polygons]
        except OutsideDistrict:
            skipped.append({"id": identity, "reason": "outside"})
            continue
        except DistrictVertexLimit:
            raise
        except (ValueError, KeyError, OverflowError, GEOSException):
            skipped.append({"id": identity, "reason": "invalid"})
            continue
        names = properties.get("names")
        label = names.get("primary") if isinstance(names, dict) else None
        buildings.append({"id": identity, "name": label[:100] if isinstance(label, str) else f"Building {index}",
                          "height": height, "baseOffset": bottom, "heightSource": height_source, "parts": parts})
    output.write_text(json.dumps({"buildings": buildings, "skipped": skipped}), encoding="utf-8")


if __name__ == "__main__":
    if sys.argv[1:] == ["--check"]:
        print("GameBrain Shapely")
    else:
        try:
            compile_footprints(*(Path(path) for path in sys.argv[1:]))
        except ValueError as error:
            print(f"GameBrain City: {error}", file=sys.stderr)
            raise SystemExit(2)
