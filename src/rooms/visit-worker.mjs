import { workerData,parentPort,isMarkedAsUntransferable } from 'node:worker_threads';
import { endianness } from 'node:os';
import { decode } from '../splats/input.mjs';
import { aligned,defaults } from '../splats/align.mjs';
import { lighting } from '../splats/radiance.mjs';
import { scorePass } from '../splats/music.mjs';
import { placeSplats } from '../survey/frame.mjs';
import { follow } from './navigation.mjs';

function binary(floats){
  // Trim the unused tails after opacity filtering before transfer.
  const bytes=Buffer.from(floats.buffer,floats.byteOffset,floats.byteLength);
  return endianness()==='LE'?bytes:bytes.swap32();
}
const {plan,quality,time,coast,label,scan,raw,credit}=workerData;
const data={plan,quality,time,coast,label};
const files={};
const frames=follow(plan);
if(frames.length){
  const stops=[];
  for(let i=0;i<frames.length;i++)if(frames[i].leg!==frames[i-1]?.leg)stops.push(i);
  stops.push(frames.length);
  const cue=scorePass({frames:frames.length,contacts:[],stops},{room:'gallery',feet:0,score:58});
  files['sound.bin']=cue.wave();
}
if(raw){
  const model=decode(Buffer.from(raw.buffer),'view.ply');
  const pts=placeSplats(aligned(model.points,defaults),scan);
  const light=lighting(model,defaults,scan.rows);
  files['points.bin']=binary(pts);
  if(light)files['color.bin']=binary(light.values);
  data.scan={count:pts.length/16,metric:scan.metric,degree:model.degree,axes:light?.axes};
  data.credit=credit;
}
files['visit.json']=Buffer.from(JSON.stringify(data));
for(const [name,v] of Object.entries(files))
  if(isMarkedAsUntransferable(v.buffer)||v.buffer.byteLength!==v.length)files[name]=Uint8Array.from(v);
parentPort.postMessage(files,Object.values(files).map(v=>v.buffer));
