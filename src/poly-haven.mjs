import { createHash } from 'node:crypto';
import { crc32, inflateSync } from 'node:zlib';
import { limitedBody, providerJson } from './provider-http.mjs';
import { rasterImageTypes } from './raster-image.mjs';
import { StudioError } from './studio-fields.mjs';

const catalogUrl = 'https://api.polyhaven.com/assets?t=textures';
const filesUrl = 'https://api.polyhaven.com/files/';
const userAgent = 'GameBrain/1.0 (+https://github.com/TheCrypDough/GameBrain)';
const previewHost = 'https://cdn.polyhaven.com/asset_img/thumbs/';
const textureHost = 'https://dl.polyhaven.org/file/ph-assets/Textures/png/1k/';
const hash = (bytes, algorithm = 'sha256') => createHash(algorithm).update(bytes).digest('hex');
const mapLimit = 8 * 1024 * 1024;
const batchLimit = 24 * 1024 * 1024;
const pageSize = 8;
const slug = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/u;
const roles = [
  ['Diffuse', 'diff', 'Base color', 'sRGB'],
  ['Rough', 'rough', 'Roughness', 'Data'],
  ['nor_gl', 'nor_gl', 'Normal · OpenGL', 'Data'],
  ['nor_dx', 'nor_dx', 'Normal · DirectX', 'Data'],
  ['Metal', 'metal', 'Metalness', 'Data'],
  ['AO', 'ao', 'Ambient occlusion', 'Data'],
  ['Displacement', 'disp', 'Height', 'Data'],
  ['arm', 'arm', 'AO, roughness and metalness', 'Data']
];

function clean(value, limit) {
  return typeof value === 'string' && value.trim() && value.length <= limit && !/[\u0000-\u001f\u007f]/u.test(value)
    ? value.trim() : '';
}

function catalogEntry(id, asset) {
  if (!slug.test(id) || asset?.type !== 1 || !clean(asset.name, 96)) return;
  const authors = asset.authors && typeof asset.authors === 'object' && !Array.isArray(asset.authors)
    ? Object.keys(asset.authors).map(name => clean(name, 94)).filter(Boolean).join(', ') : '';
  const terms = [asset.tags, asset.categories].filter(Array.isArray).flat().map(item => clean(item, 64)).filter(Boolean);
  const size = Array.isArray(asset.dimensions) ? asset.dimensions.slice(0, 2) : null;
  const preview = /^[a-f0-9]{8,40}$/u.test(asset.img_version ?? '')
    ? previewHost + id + '.png?width=256&height=256&format=webp&v=' + asset.img_version : '';
  return { id, name: asset.name.trim(), credit: clean(authors, 175) || 'Poly Haven contributors',
    source: 'https://polyhaven.com/a/' + id, preview: preview && preview === asset.thumbnail_url ? preview : '',
    dimensions: Array.isArray(size) && size.length === 2 && size.every(n => Number.isInteger(n) && n > 0 && n < 1000000) ? size : null,
    terms: [id.replaceAll('_', ' '), asset.name, ...terms, authors].join(' ').toLowerCase() };
}

// The reviewed export is an ordinary, non-interlaced 1K PNG. Check its
// chunks and bounded scanlines before it can enter a Library or build.
function verifyMap(bytes) {
  if (!rasterImageTypes.get('image/png')(bytes) || bytes.length < 57 || bytes.readUInt32BE(8) !== 13) throw new Error();
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  const channels = ({ 0: 1, 2: 3, 4: 2, 6: 4 })[bytes[25]];
  if (!channels || ![8, 16].includes(bytes[24]) || !width || !height || Math.max(width, height) !== 1024 ||
      bytes[26] || bytes[27] || bytes[28]) throw new Error();
  const stride = width * channels * bytes[24] / 8 + 1;
  const pixels = [];
  let ended = false;
  let chunks = 0;
  for (let i = 8; i < bytes.length;) {
    if (i + 12 > bytes.length || ++chunks > 4096) throw new Error();
    const size = bytes.readUInt32BE(i);
    const next = i + size + 12;
    const name = bytes.toString('latin1', i + 4, i + 8);
    if ((i === 8 && name !== 'IHDR') || next > bytes.length ||
        crc32(bytes.subarray(i + 4, next - 4)) !== bytes.readUInt32BE(next - 4)) throw new Error();
    if (name === 'IDAT') pixels.push(bytes.subarray(i + 8, next - 4));
    else if (name === 'IEND') {
      if (size || next !== bytes.length) throw new Error();
      ended = true;
    } else if (i !== 8 && !['cHRM', 'sRGB', 'gAMA', 'bKGD', 'pHYs', 'tEXt', 'tIME', 'sBIT', 'iCCP', 'eXIf', 'tRNS'].includes(name)) {
      throw new Error();
    }
    i = next;
  }
  if (!pixels.length || !ended) throw new Error();
  const raw = inflateSync(Buffer.concat(pixels), { maxOutputLength: height * stride });
  if (raw.length !== height * stride) throw new Error();
  for (let i = 0; i < raw.length; i += stride) if (raw[i] > 4) throw new Error();
  return [width, height];
}

function availableMaps(id, files) {
  return roles.flatMap(([key, suffix, title, space]) => {
    const file = files?.[key]?.['1k']?.png;
    const filename = `${id}_${suffix}_1k.png`;
    if (!file || file.url !== textureHost + id + '/' + filename || !Number.isSafeInteger(file.size) ||
        file.size < 57 || file.size > mapLimit || typeof file.md5 !== 'string' || !/^[a-f0-9]{32}$/u.test(file.md5)) return [];
    return [{ key, suffix, title, space, size: file.size, md5: file.md5, filename, url: file.url }];
  });
}

// Weather Signal has one optional material. Only prefill companion maps
// when the project pins a single exact choice from the same public source.
export function stationMaterial(versions, selected) {
  const color = versions.find(asset => asset.id === selected);
  const id = /^([a-zA-Z0-9_-]+)_diff_1k\.png$/u.exec(color?.filename ?? '')?.[1];
  if (!id || color.source !== 'https://polyhaven.com/a/' + id) {
    throw new StudioError('Choose a pinned base color from Poly Haven.', 409);
  }
  const rows = [{ version: selected, path: 'station/color.png' }];
  for (const [suffix, name] of [['rough', 'roughness'], ['nor_gl', 'normal'], ['metal', 'metalness']]) {
    const matches = versions.filter(v => v.source === color.source && v.filename === id + '_' + suffix + '_1k.png');
    if (matches.length === 1) rows.push({ version: matches[0].id, path: 'station/' + name + '.png' });
  }
  return rows;
}

export function createPolyHaven({ request = fetch, clock = Date.now } = {}) {
  let catalog;
  let outstanding;
  let expires = 0;
  const thumbs = new Map();

  async function fetchPublic(url, format, limit) {
    try {
      const response = await request(url, { headers: { 'User-Agent': userAgent, Accept: format },
        credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(18000) });
      if (!response.ok || !response.body || response.headers.get('content-type')?.split(';')[0] !== format ||
          Number(response.headers.get('content-length')) > limit) {
        await response.body?.cancel();
        throw new Error();
      }
      if (format === 'application/json') return await providerJson(response.body, 'Poly Haven', limit);
      const chunks = [];
      for await (const chunk of limitedBody(response.body, limit, 'Poly Haven')) chunks.push(chunk);
      return Buffer.concat(chunks);
    } catch {
      throw new StudioError('Poly Haven could not supply this file. Check the source or try again later.', 502);
    }
  }

  async function listing() {
    if (catalog && clock() < expires) return catalog;
    outstanding ??= fetchPublic(catalogUrl, 'application/json', 3 * 1024 * 1024).then(data => {
      const assets = new Map();
      for (const [id, raw] of Object.entries(data ?? {})) {
        const asset = catalogEntry(id, raw);
        if (asset) assets.set(id, asset);
      }
      if (!assets.size) throw new StudioError('No readable Poly Haven textures were returned.', 502);
      catalog = assets;
      expires = clock() + 15 * 60_000;
      return catalog;
    }).finally(() => { outstanding = undefined; });
    return outstanding;
  }

  async function inspect(id) {
    if (!slug.test(id ?? '')) throw new StudioError('Select a texture from the catalog.');
    const item = (await listing()).get(id);
    if (!item) throw new StudioError('Reopen the Poly Haven catalog and choose a listed texture.', 404);
    const { terms, ...asset } = item;
    const maps = availableMaps(id, await fetchPublic(filesUrl + id, 'application/json', 512 * 1024));
    if (!maps.length) throw new StudioError('This material has no supported 1K PNG maps. Choose another or open the source.', 409);
    return { asset, maps, digest: hash(JSON.stringify({ asset, maps })) };
  }

  return {
    async search(query, page = 1) {
      if (typeof query !== 'string' || query.length > 90 || !Number.isSafeInteger(page) || page < 1 || page > 1000) {
        throw new StudioError('Use a short material name and a valid results page.');
      }
      const words = query.trim().toLowerCase().split(/[\s_]+/u);
      const matches = [...(await listing()).values()].filter(asset => words.every(word => asset.terms.includes(word)));
      const exact = words.join('_');
      const hit = matches.findIndex(asset => asset.id.toLowerCase() === exact);
      if (hit > 0) matches.unshift(...matches.splice(hit, 1));
      const start = (page - 1) * pageSize;
      return { query, total: matches.length, page, more: matches.length > start + pageSize,
        items: matches.slice(start, start + pageSize).map(({ terms, ...asset }) => asset) };
    },
    async thumbnail(id) {
      const url = catalog?.get(id)?.preview;
      if (!url) throw new StudioError('Preview unavailable.', 404);
      if (!thumbs.has(url)) {
        if (thumbs.size >= 48) thumbs.delete(thumbs.keys().next().value);
        thumbs.set(url, fetchPublic(url, 'image/webp', 192 * 1024).then(bytes => {
          if (!rasterImageTypes.get('image/webp')(bytes)) throw new StudioError('Preview unavailable.', 502);
          return bytes;
        }).catch(error => { thumbs.delete(url); throw error; }));
      }
      return thumbs.get(url);
    },
    inspect,
    async download(id, digest, selection) {
      if (!Array.isArray(selection) || !selection.length || selection.length > roles.length ||
          new Set(selection).size !== selection.length || selection.some(key => !roles.some(role => role[0] === key))) {
        throw new StudioError('Select one or more distinct texture maps.');
      }
      const plan = await inspect(id);
      const maps = plan.maps.filter(map => selection.includes(map.key));
      if (digest !== plan.digest || maps.length !== selection.length) {
        throw new StudioError('The material has changed. Review its maps again before importing.', 409);
      }
      if (maps.reduce((sum, map) => sum + map.size, 0) > batchLimit) throw new StudioError('Choose up to 24 MiB at a time.');
      let dimensions;
      const files = [];
      for (const map of maps) {
        const bytes = await fetchPublic(map.url, 'image/png', map.size);
        try {
          // MD5 matches the publisher's transport checksum. The managed
          // Library records its own SHA-256 for every file actually stored.
          if (map.size !== bytes.length || hash(bytes, 'md5') !== map.md5) throw new Error();
          const size = verifyMap(bytes);
          if (dimensions && size.join() !== dimensions.join()) throw new Error();
          dimensions = size;
        } catch {
          throw new StudioError('The downloaded maps did not match the reviewed PNGs. No maps were saved.', 409);
        }
        files.push({ ...map, bytes, sha256: hash(bytes) });
      }
      return { asset: plan.asset, files, dimensions };
    }
  };
}
