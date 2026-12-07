import { StudioError } from './studio-fields.mjs';

const radians = Math.PI / 180;

export function terrainDownloadBounds({ anchor, west, south, span, region }, spacing) {
  const { latitude, longitude, radius } = anchor;
  const east = west + span * (region?.columns ?? 1);
  const north = south + span * (region?.rows ?? 1);
  // Allow the raster's pixel centres and the terrain compiler's radial height correction.
  const farEdge = Math.max(Math.abs(west), Math.abs(east), Math.abs(south), Math.abs(north));
  const padding = Math.ceil(farEdge * 13_000 / (radius - 13_000) + 3 * spacing + 2);
  const sin = Math.sin(latitude * radians);
  const cos = Math.cos(latitude * radians);
  const westEdge = west - padding, eastEdge = east + padding;
  const southEdge = south - padding, northEdge = north + padding;
  const points = [];
  // Latitude can reach its extreme at the centre meridian. Longitude can reach its extreme between latitudinal edges.
  for (const x of [westEdge, Math.max(westEdge, Math.min(0, eastEdge)), eastEdge]) {
    const extreme = -sin * Math.sqrt(radius * radius - x * x);
    for (const y of [southEdge, northEdge, Math.max(southEdge, Math.min(extreme, northEdge))]) {
      const radial = Math.sqrt(radius * radius - x * x - y * y);
      const horizontal = radial * cos - y * sin;
      if (horizontal <= 0) throw new StudioError('Keep the download clear of either pole or import a suitable GeoTIFF.', 422);
      points.push([longitude + Math.atan2(x, horizontal) / radians, Math.asin((radial * sin + y * cos) / radius) / radians]);
    }
  }
  const xs = points.map(point => point[0]), ys = points.map(point => point[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
