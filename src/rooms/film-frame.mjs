import {world} from './world.mjs';

export function setup(film){
  const canvas=document.createElement('canvas');
  const set=world(canvas,film.plan,film);
  return i=>{
    set.draw(film.images[i],1280,720);
    return canvas;
  };
}
