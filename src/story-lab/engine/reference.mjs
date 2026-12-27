import {publicScene} from '../scene.mjs';
import {offlineScene,offlinePaths} from '../portable.mjs';
import {filmCaptions,filmPlan,sequencePlan} from '../film.mjs';

// An immutable comparison for an engine project. Package only audience data
// and put captions on the authored film's clock, excluding unchosen endings.
export async function playableReference(first,linked){
  if(!linked)return {
    'Play.html':await offlineScene(first.scene,first.location),
    'Film.vtt':filmCaptions(filmPlan(first.scene))
  };
  const {takes,next}=linked;
  const second=takes[next[first.scene.film]];
  const cut=[first,second].filter(Boolean).map(t=>filmPlan(t.scene));
  return {
    'Play.html':await offlinePaths({scenes:takes.map(t=>publicScene(t.scene,t.location)),next}),
    'Film.vtt':filmCaptions(sequencePlan(cut))
  };
}
