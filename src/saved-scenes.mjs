import { savedCinematic } from './game-cinematics.mjs';
import { storyEvent } from './story-game.mjs';

export function screeningPath(project, review, discussion = review.discussion) {
  const path = '/studio/projects/' + project + '/content/playable-film/sound/' + review.original + '/room/' + review.takeId;
  return path + '?take=' + review.take + (discussion ? '&discussion=' + discussion : '');
}

export function filmScene(store, project, revision) {
  const preview = store.content.comparisonPreview(project, revision);
  const review = preview.render && store.missions.savedSoundReview(project, preview.render.id);
  if (review && review.sha256 === preview.sha256) return [{ review, labels: [preview.label] }];
}

// A button and a timeout can both visit the same scene. A second placement of
// one recording, on the other hand, must keep its own name and scene number.
export function playableScenes(store, project, build, paths) {
  const sources = new Map();
  for (const jobId of build.playableFilm.sourceRenders ?? []) {
    const review = store.missions.savedSoundReview(project, jobId);
    if (review) sources.set('media/' + review.media + '.mp4', { review, labels: new Map() });
  }
  const visit = (id, scene) => {
    const link = sources.get(scene.clip);
    if (link?.review.sha256 === scene.sha256) link.labels.set(id, id + ' · ' + scene.label);
  };
  for (const { reference, from, to } of paths.values()) {
    visit(reference.fromId, from);
    visit(reference.toId, to);
  }
  return [...sources.values()].filter(s => s.labels.size).map(({ review, labels }) => ({ review, labels: [...labels.values()] }));
}

// A game borrows a clip, never the film team's messages. Only the private
// Studio route can follow a saved event back to the source workspace.
function borrowedScene(store, project, build, event) {
  const cue = savedCinematic(build, event);
  return cue && store.content.gameSoundSource(project, cue);
}

export function gameScenes(store, project, build) {
  const scenes = [];
  for (const { event } of build.cinematic.cues) {
    const source = borrowedScene(store, project, build, event);
    if (!source) continue;
    const label = event === 'start' ? 'Opening' : storyEvent(build.cinematic.kind, event).label;
    const { assetId, versionId } = source;
    scenes.push({ event, label, ...(!source.renderId && { missingPin: { assetId, versionId } }) });
  }
  return scenes;
}

export function gameScreeningPath(store, project, revision, event) {
  const { build } = store.revisionWebBuild(project, revision);
  const source = borrowedScene(store, project, build, event);
  if (!source?.renderId) return;
  const review = store.missions.savedSoundReview(source.projectId, source.renderId);
  if (review) return screeningPath(source.projectId, review);
}
