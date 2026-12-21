import {style,stamp,screen} from './recipe.mjs';
import {restore,snapshot} from './volume.mjs';
import {planets,roomTone} from '../splats/cue.mjs';

export function blockFilm(record){
  const world=restore(record.blocks);
  screen(world);
  return {version:1,branch:'orbit',frames:240,fps:24,blocks:snapshot(world),...style(record)};
}

export const blockStamp=stamp;
export function blockScore(plan){
  const samples=new Float32Array(480000);
  if(plan.score){
    planets(samples,[0,60,120,180,240],.82);
    roomTone(samples,.23);
    for(let i=0;i<9600;i++)samples[samples.length-1-i]*=i/9600;
  }
  return Int16Array.from(samples,x=>Math.round(Math.min(1,Math.max(-1,x))*32767));
}
