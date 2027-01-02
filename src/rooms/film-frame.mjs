import {world} from './world.mjs';
import {fromDrawings} from './flights.mjs';
import {stagePlan,architecture} from './stair-mesh.mjs';

export function setup(film){
  const canvas=document.createElement('canvas');
  const stage=film.mode==='location'?fromDrawings(film.location):null;
  const set=stage?world(canvas,stagePlan(stage),{
    quality:film.quality,time:film.time,geometry:architecture(stage,film.quality)
  }):world(canvas,film.plan,film);
  return i=>{
    set.draw(film.images[i],1280,720);
    return canvas;
  };
}
