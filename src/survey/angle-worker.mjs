import { parentPort,workerData } from 'node:worker_threads';
import { decode } from '../splats/input.mjs';
import { combine } from '../splats/combine.mjs';
import { aligned,defaults } from '../splats/align.mjs';
import { placeSplats } from './frame.mjs';
import { probe } from './angles.mjs';
import { reverse } from './retakes.mjs';

const {raw,frames,cameras,cut,path}=workerData;
const models=raw.map(v=>decode(Buffer.from(v.buffer),'view.ply'));
let first,data;
if(cut){
  // Use the same sampled centres and the same dividing plane as the
  // shared viewer. A point from A can only claim camera evidence from A.
  const {bytes,kept}=combine(models,frames,cut);
  const {points}=decode(bytes,'view.ply');
  first=0;
  for(let i=13;i<kept[0]*14;i+=14)if(points[i]>=defaults.alpha/100)first++;
  const local={origin:[0,0,0],scale:1,rows:[[1,0,0],[0,1,0],[0,0,1]]};
  data=placeSplats(aligned(points,defaults),local);
}else data=placeSplats(aligned(models[0].points,defaults),frames[0]);
const inspect=probe(data,cameras,first);
parentPort.postMessage({version:1,metric:frames.every(v=>v.metric),counts:cameras.map(list=>list.length),
  film:path.map(p=>inspect(p)),back:path.map(p=>inspect(reverse(p)))});
