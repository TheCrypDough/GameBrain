import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { choice, StudioError } from './studio-fields.mjs';
import { terrainDownloadBounds } from './terrain-download-bounds.mjs';

const mib = 1024 * 1024;
const cellLimit = 12;
const downloadLimit = 224 * mib;
const licence = 'https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM';
const datasets = {
  glo30: { label: 'GLO-30 Public · 30 m', metres: 30, code: 10, rows: 3600, limit: 72 * mib },
  glo90: { label: 'GLO-90 · 90 m', metres: 90, code: 30, rows: 1200, limit: 8 * mib }
};
export const copernicusOptions = Object.fromEntries(Object.entries(datasets).map(([id, data]) => [id, data.label]));
export const terrainCreditsFile = 'terrain-credits.txt';

export function copernicusNotices(sources) {
  const notices = new Set(sources.filter(source => source.geocells).map(({ credit, rights }) => `${credit}\n\n${rights}`));
  return notices.size ? Buffer.from([...notices].join('\n\n') + '\n') : null;
}

export function copernicusSource(selected) {
  const dataset = choice(selected, copernicusOptions, 'Copernicus dataset');
  const title = dataset === 'glo90' ? 'Copernicus WorldDEM™-90' : 'Copernicus WorldDEM-30';
  return { dataset, provider: `copernicus-${dataset}`, verticalDatum: 'EGM2008', sourceName: `${dataset}-mosaic.tif`, sourceUrl: licence,
    credit: `produced using ${title} © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved`,
    rights: `The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the ${title}. Redistribute under the source licence and retain these notices. ${licence}` };
}

export function planCopernicus(settings) {
  const { metres, code, rows } = datasets[settings.dataset];
  const bounds = terrainDownloadBounds(settings, metres + 5);
  const [west, south, east, north] = [Math.floor(bounds[0]), Math.floor(bounds[1]), Math.ceil(bounds[2]), Math.ceil(bounds[3])];
  if ((east - west) * (north - south) > cellLimit || south < -90 || north > 90) {
    throw new StudioError(`Use a region that fits within ${cellLimit} Copernicus source tiles.`, 422);
  }
  const cells = [];
  for (let lat = south; lat < north; lat++) {
    const latitude = Math.abs(lat + 0.5);
    const ratio = latitude < 50 ? 1 : latitude < 60 ? 1.5 : latitude < 70 ? 2 : latitude < 80 ? 3 : latitude < 85 ? 5 : 10;
    for (let x = west; x < east; x++) {
      const lon = ((x % 360) + 540) % 360 - 180;
      const northing = (lat < 0 ? 'S' : 'N') + String(Math.abs(lat)).padStart(2, '0');
      const easting = (lon < 0 ? 'W' : 'E') + String(Math.abs(lon)).padStart(3, '0');
      const id = `Copernicus_DSM_COG_${code}_${northing}_00_${easting}_00_DEM`;
      cells.push({ id, url: `https://copernicus-dem-${metres}m.s3.amazonaws.com/${id}/${id}.tif`,
        west: lon, mosaicWest: x, south: lat, columns: rows / ratio, rows });
    }
  }
  return { bounds, cells };
}

export async function stageCopernicus(settings, scratch, request = fetch) {
  const { bounds, cells } = planCopernicus(settings);
  const limit = datasets[settings.dataset].limit;
  const signal = AbortSignal.timeout(120_000);
  const options = { redirect: 'error', credentials: 'omit', signal };
  const sources = [], missing = [];
  let total = 0;
  try {
    for (const cell of cells) {
      let response = await request(cell.url, options);
      if ([502, 503, 504].includes(response.status)) {
        await response.body?.cancel();
        response = await request(cell.url, options);
      }
      if ([403, 404].includes(response.status)) {
        await response.body?.cancel();
        missing.push(cell.id);
        continue;
      }
      const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
      if (!response.ok || !response.body || !['image/tiff', 'application/octet-stream'].includes(type)) {
        await response.body?.cancel();
        throw new StudioError('Copernicus did not return a usable source GeoTIFF.', 502);
      }
      const budget = Math.min(limit, downloadLimit - total);
      if (Number(response.headers.get('content-length')) > budget) {
        await response.body.cancel();
        throw new StudioError('The Copernicus download exceeds the raster limit. Try a smaller region or the 90 m dataset.', 422);
      }
      const path = join(scratch, `${cell.id}.tif`);
      const hash = createHash('sha256');
      let bytes = 0;
      const digest = new Transform({ transform(chunk, _, done) {
        bytes += chunk.length;
        if (bytes > budget) return done(new StudioError('The Copernicus download exceeds the raster limit. Try a smaller region or the 90 m dataset.', 422));
        hash.update(chunk);
        done(null, chunk);
      } });
      await pipeline(response.body, digest, createWriteStream(path, { flags: 'wx', mode: 0o600 }), { signal });
      total += bytes;
      sources.push({ ...cell, path, bytes, sha256: hash.digest('hex') });
    }
  } catch (error) {
    if (error instanceof StudioError) throw error;
    if (signal.aborted) throw new StudioError('The Copernicus elevation download timed out. Try again or import a GeoTIFF.', 504);
    throw new StudioError('The Copernicus elevation service could not be reached. Try again or import a GeoTIFF.', 502);
  }
  if (!sources.length) throw new StudioError('Copernicus has no public tiles for this extent. Try the other dataset or import a GeoTIFF.', 422);
  return { bounds, sources, missing };
}
