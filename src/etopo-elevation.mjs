import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { StudioError } from './studio-fields.mjs';
import { terrainDownloadBounds } from './terrain-download-bounds.mjs';

const dataset = 'https://oceanwatch.pifsc.noaa.gov/erddap/griddap/ETOPO_2022_v1_15s.csv';
const samplesPerDegree = 240;
const longitudeCount = 360 * samplesPerDegree;
const latitudeCount = 180 * samplesPerDegree;
const mib = 1024 * 1024;

export const etopoSource = {
  provider: 'noaa-etopo-2022', sourceName: 'etopo-2022-15s.tif', verticalDatum: 'EGM2008',
  credit: 'NOAA NCEI ETOPO 2022 15 Arc-Second Global Relief Model',
  rights: 'Available for free use and redistribution. This global relief model is intended for visualization and modelling. https://doi.org/10.25921/fd45-gt74',
  sourceUrl: 'https://www.ncei.noaa.gov/products/etopo-global-relief-model'
};

export function planEtopo(settings) {
  const bounds = terrainDownloadBounds(settings, 470);
  const [west, south, east, north] = bounds;
  // ERDDAP's grid is cell-centred. Retain the enclosing samples so the compiler can interpolate at both edges.
  const first = value => Math.floor(value * samplesPerDegree - 0.5);
  const last = value => Math.ceil(value * samplesPerDegree - 0.5);
  const yStart = Math.max(0, first(south + 90)), yStop = Math.min(latitudeCount - 1, last(north + 90));
  const xStart = first(west), xStop = last(east);
  const rows = yStop - yStart + 1, columns = xStop - xStart + 1;
  if (rows < 2 || columns < 2 || rows * columns > 300_000) {
    throw new StudioError('Use a smaller ETOPO region or import a suitable GeoTIFF.', 422);
  }
  const subsets = [];
  // NOAA numbers longitude samples from 0 to 360. Split only when that coordinate range wraps.
  for (let i = xStart; i <= xStop;) {
    const period = Math.floor(i / longitudeCount);
    const offset = period * longitudeCount;
    const end = Math.min(xStop, offset + longitudeCount - 1);
    const firstColumn = i - offset, lastColumn = end - offset;
    const query = `z[${yStart}:1:${yStop}][${firstColumn}:1:${lastColumn}]`;
    subsets.push({ url: `${dataset}?${encodeURIComponent(query)}`, firstColumn, columns: end - i + 1 });
    i = end + 1;
  }
  return { bounds, xStart, yStart, rows, columns, subsets };
}

export async function stageEtopo(settings, scratch, request = fetch) {
  const plan = planEtopo(settings);
  const signal = AbortSignal.timeout(60_000);
  const options = { redirect: 'error', credentials: 'omit', signal, headers: { Accept: 'text/csv' } };
  const sources = [];
  try {
    for (const subset of plan.subsets) {
      let response = await request(subset.url, options);
      if ([502, 503, 504].includes(response.status)) {
        await response.body?.cancel();
        response = await request(subset.url, options);
      }
      const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
      const limit = Math.min(16 * mib, 2048 + plan.rows * subset.columns * 80);
      if (!response.ok || !response.body || type !== 'text/csv' || Number(response.headers.get('content-length')) > limit) {
        await response.body?.cancel();
        throw new StudioError('NOAA did not return a readable ETOPO grid subset. Try again or import a GeoTIFF.', 502);
      }
      const chunks = [];
      let count = 0;
      for await (const chunk of response.body) {
        count += chunk.length;
        if (count > limit) throw new StudioError('The NOAA response exceeds the ETOPO download limit.', 502);
        chunks.push(chunk);
      }
      const bytes = Buffer.concat(chunks, count);
      const path = join(scratch, `etopo-${sources.length + 1}.csv`);
      await writeFile(path, bytes, { mode: 0o600 });
      sources.push({ ...subset, path, bytes: count, sha256: createHash('sha256').update(bytes).digest('hex') });
    }
  } catch (error) {
    if (error instanceof StudioError) throw error;
    if (signal.aborted) throw new StudioError('The NOAA ETOPO download timed out. Try again or import a GeoTIFF.', 504);
    throw new StudioError('The NOAA ETOPO service could not be reached. Try again or import a GeoTIFF.', 502);
  }
  const { subsets, ...extent } = plan;
  return { ...extent, sources };
}
