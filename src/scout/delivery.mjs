import { isDeepStrictEqual } from 'node:util';
import { StudioError } from '../studio-fields.mjs';
import { fps, measure, route } from './plan.mjs';
import { encodeScene, hash } from './scene.mjs';

// The browser receives geometry, lens data and the motion only. Project
// identities, notes and the geographic origin have no role in rendering.
const approved=new WeakMap();
export function acceptPlan(value,take,credits) {
  const ref=approved.get(value);
  return !!ref && (!take || (take.digest===ref.digest && hash(credits)===ref.credits)) && ref.stamp===hash(value);
}

export function workprint(take,{scene,field}) {
  const path=route(take.plan,field);
  const checks=measure(path,field);
  if(checks.blocked||!isDeepStrictEqual(checks,take.report))throw new StudioError(
    'The ground or roofs obstruct this move, or the original survey changed. Check and save a clear camera route first.',409);
  const {terrain,city,street,bounds,trees,bellBase,landmark}=scene;
  const geometry=encodeScene({terrain,city,street,bounds,...(landmark&&{landmark,trees,bellBase})});
  const stops=path.stops.map(({east,north,height,heading,pitch,fov,seconds})=>
    ({east,north,height,heading,pitch,fov,seconds}));
  const movie={version:1,frames:checks.frames,fps,branch:'scout',stops,geometry};
  approved.set(movie,{stamp:hash(movie),digest:take.digest,credits:hash(scene.credits)});
  return movie;
}

export function delivery(take,input) {
  const movie=workprint(take,input);
  return {movie,credits:input.scene.credits.map(({credit,rights})=>({credit,rights}))};
}
