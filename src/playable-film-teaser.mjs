import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { isDeepStrictEqual } from 'node:util';
import { clipTimes } from './content-store.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';
import { promoFraming } from './promo.mjs';
import { webBuildFingerprint } from './web-build.mjs';

export const teaserFormats = {
  portrait: 'Portrait · 720 × 1280', landscape: 'Landscape · 1280 × 720',
  square: 'Square · 1080 × 1080', feed: 'Feed · 4:5 · 1080 × 1350'
};

export async function readPlayableFilm(build, webBuilds) {
  return (await readFilmDocument(build, webBuilds)).film;
}

// Keep the original player markup around the serialized scene graph.
export async function readFilmDocument(build, webBuilds) {
  if (!build?.playableFilm) throw new StudioError('Choose a saved playable film revision.', 409);
  const entry = build.files.find(file => file.path === 'index.html' && file.bytes <= 64 * 1024);
  if (!entry) throw new StudioError('The saved film has no readable scene graph.', 409);
  const chunks = [];
  for await (const chunk of webBuilds.archiveChunks(build, entry)) chunks.push(chunk);
  const html = Buffer.concat(chunks).toString('utf8');
  const script = /(<script type="application\/json" id="film">)([^<]+)(<\/script>)/u;
  const data = script.exec(html)?.[2];
  try {
    const film = JSON.parse(data);
    if (Array.isArray(film?.scenes) && film.scenes.some(scene => scene?.id === film.opening)) {
      return { film, serialize: () => Buffer.from(html.replace(script, (_, open, data, close) =>
        open + JSON.stringify(film).replaceAll('<', '\\u003c') + close)) };
    }
  } catch {
    // Invalid saved players must not be interpreted as a different revision.
  }
  throw new StudioError('The saved film has no readable scene graph.', 409);
}

export async function playableTeaserSource(build, webBuilds) {
  const film = await readPlayableFilm(build, webBuilds);
  const opening = film.scenes.find(scene => scene.id === film.opening);
  const file = /^media\/[a-f0-9-]{36}\.mp4$/u.test(opening?.clip ?? '') &&
    build.files.find(file => file.path === opening.clip && file.bytes > 0);
  if (!file || typeof opening.label !== 'string' || !opening.label.trim()) {
    throw new StudioError('The saved film has no verified opening clip.', 409);
  }
  return { buildId: build.id, manifestSha256: webBuildFingerprint(build), scene: opening.label, file };
}

export function draftPlayableTeaser(projectId, revisionId, fields, source) {
  const [startMs, endMs] = clipTimes(fields);
  if (endMs - startMs > 30_000) throw new StudioError('Choose a teaser up to 30 seconds.');
  const playableTeaser = { projectId, revisionId, source, startMs, endMs };
  if (source.moment) {
    playableTeaser.framing = choice(fields.framing, promoFraming, 'framing');
    if (!/^(?:[0-9]{1,2}|100)$/u.test(fields.focus ?? '')) throw new StudioError('Choose a crop position from 0 to 100.');
    playableTeaser.focus = Number(fields.focus);
  }
  return { title: required(fields.title, 'Teaser title', 100), format: choice(fields.format, teaserFormats, 'teaser format'), playableTeaser };
}

export async function stagePlayableTeaser(plan, build, webBuilds, output) {
  if (!build || build.id !== plan.source.buildId || webBuildFingerprint(build) !== plan.source.manifestSha256) {
    throw new StudioError('The teaser source revision changed after review.', 409);
  }
  const opening = await playableTeaserSource(build, webBuilds);
  if (!isDeepStrictEqual(opening, plan.source)) throw new StudioError('The reviewed opening clip changed.', 409);
  await pipeline(webBuilds.archiveChunks(build, opening.file), createWriteStream(output, { flags: 'wx', mode: 0o600 }));
}
