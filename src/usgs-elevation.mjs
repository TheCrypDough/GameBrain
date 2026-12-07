import { StudioError } from './studio-fields.mjs';
import { terrainDownloadBounds } from './terrain-download-bounds.mjs';

const endpoint = 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage';
const rasterSizes = [129, 257, 513, 1025, 2048];
const maxPixels = rasterSizes.at(-1);
const maxBytes = 20 * 1024 * 1024;
const radians = Math.PI / 180;

export const usgsTerrainSource = {
  provider: 'usgs-3dep', sourceName: 'usgs-3dep.tif', verticalDatum: 'NAVD88',
  credit: 'USGS 3D Elevation Program (3DEP)', rights: 'Public domain'
};

export function usgsElevationRequest(settings) {
  const { anchor, span, samples, region } = settings;
  const { radius } = anchor;
  const spacing = Math.max(1, span / (samples - 1), span * Math.max(region?.columns ?? 1, region?.rows ?? 1) / maxPixels);
  const bbox = terrainDownloadBounds(settings, spacing);
  if (bbox[0] < -126 || bbox[1] < 24 || bbox[2] > -66 || bbox[3] > 50) {
    throw new StudioError('USGS download supports the contiguous United States. Use Copernicus or import a GeoTIFF for another area.', 422);
  }
  const midLatitude = (bbox[1] + bbox[3]) / 2;
  const width = (bbox[2] - bbox[0]) * radians * radius * Math.cos(midLatitude * radians);
  const height = (bbox[3] - bbox[1]) * radians * radius;
  const pixels = metres => rasterSizes.find(size => size >= metres / spacing) ?? maxPixels;
  const url = new URL(endpoint);
  url.search = new URLSearchParams({ bbox: bbox.map(value => value.toFixed(9)).join(','), bboxSR: '4326', imageSR: '4326',
    size: `${pixels(width)},${pixels(height)}`, format: 'tiff', pixelType: 'F32', interpolation: 'RSP_BilinearInterpolation',
    adjustAspectRatio: 'false', f: 'image' });
  return url;
}

export async function fetchUsgsElevation(settings, request = fetch) {
  const url = usgsElevationRequest(settings);
  const signal = AbortSignal.timeout(45_000);
  const options = { redirect: 'error', credentials: 'omit', signal, headers: { Accept: 'image/tiff' } };
  try {
    let response = await request(url, options);
    if ([502, 503, 504].includes(response.status)) {
      await response.body?.cancel();
      response = await request(url, options);
    }
    const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
    if (!response.ok || !response.body || !['image/tiff', 'application/octet-stream'].includes(type) ||
        Number(response.headers.get('content-length')) > maxBytes) {
      await response.body?.cancel();
      throw new StudioError('USGS did not return a supported elevation raster. Try again or import a GeoTIFF.', 502);
    }
    const chunks = [];
    let length = 0;
    for await (const chunk of response.body) {
      length += chunk.length;
      if (length > maxBytes) throw new StudioError('The USGS response exceeds the elevation download limit.', 502);
      chunks.push(chunk);
    }
    return { url: url.href, bytes: Buffer.concat(chunks, length),
      raster: { bounds: url.searchParams.get('bbox').split(',').map(Number), size: url.searchParams.get('size').split(',').map(Number) } };
  } catch (error) {
    if (error instanceof StudioError) throw error;
    if (signal.aborted) throw new StudioError('The USGS elevation request timed out. Try again or import a GeoTIFF.', 504);
    throw new StudioError('The USGS elevation service could not be reached. Try again or import a GeoTIFF.', 502);
  }
}
