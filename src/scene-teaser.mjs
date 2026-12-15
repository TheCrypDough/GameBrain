import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { filmOutcomes } from './film-outcomes.mjs';
import { saveSnapshot } from './private-media.mjs';
import { storyEvent } from './story-game.mjs';
import { StudioError } from './studio-fields.mjs';
import { webBuildFingerprint } from './web-build.mjs';

export const momentPath = (base, revision, key) => `${base}/revisions/${revision}/teasers/${encodeURIComponent(key)}`;

// The revision and placement matter even if two scenes share their bytes.
// A submitted form must describe the exact source that was on screen.
export const sceneToken = (revision, source) =>
  createHash('sha256').update(JSON.stringify([revision, source])).digest('hex');

export function filmMoment(media) {
  if (!['video/mp4', 'video/webm'].includes(media.type)) throw new StudioError('Choose a video preview.', 409);
  return { moment: 'cut', scene: 'Film preview', file: { sha256: media.sha256, bytes: media.size }, media: { ...media } };
}

export async function buildMoments(build, webBuilds) {
  const moments = new Map();
  const manifestSha256 = webBuildFingerprint(build);
  function add(moment, scene, path, sha256) {
    const file = build.files.find(item => item.path === path && item.sha256 === sha256);
    if (!file?.bytes) throw new StudioError('Restore the original scene in this build.', 409);
    moments.set(moment, { moment, scene, buildId: build.id, manifestSha256, file });
  }
  if (build.playableFilm) {
    for (const { reference, from, to } of (await filmOutcomes(build, webBuilds)).values()) {
      add(reference.fromId, reference.fromId + ' · ' + from.label, from.clip, from.sha256);
      add(reference.toId, reference.toId + ' · ' + to.label, to.clip, to.sha256);
    }
  } else if (build.cinematic) {
    for (const cue of build.cinematic.cues) {
      if (!/^clip-\d+\.(?:mp4|webm)$/u.test(cue.file)) throw new StudioError('Choose a packaged video.', 409);
      const label = cue.event === 'start' ? 'Opening' : storyEvent(build.cinematic.kind, cue.event).label;
      add('event-' + cue.event, label, 'gb-cinematics/' + cue.file, cue.sha256);
    }
  }
  return moments;
}

export async function stageSceneTeaser(plan, path, { getWebRevision, getRevisionPreview, webBuilds, reviewMedia }) {
  const { source, projectId, revisionId } = plan;
  const film = source.moment === 'cut';
  const build = !film && getWebRevision(projectId, revisionId).build;
  const current = film ? filmMoment(getRevisionPreview(projectId, revisionId).media)
    : (await buildMoments(build, webBuilds)).get(source.moment);
  if (!isDeepStrictEqual(current, source)) throw new StudioError('The selected scene changed. Review the source again.', 409);
  const save = (handle, info) => saveSnapshot(handle, info, path);
  const copy = film ? await reviewMedia.withVerified(current.media, save)
    : await webBuilds.withVerifiedAsset(build, current.file, save);
  if (copy.sha256 !== current.file.sha256) throw new StudioError('The scene changed during export.', 409);
}
