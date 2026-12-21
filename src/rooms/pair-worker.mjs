import { workerData,parentPort,isMarkedAsUntransferable } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { combine } from '../splats/combine.mjs';
import { decode } from '../splats/input.mjs';

const {raw,frames,cut,preview}=workerData;
const sources=raw.map(v=>decode(Buffer.from(v.buffer),'view.ply'));
const {kept,bytes}=combine(sources,frames,cut);
// Use exactly the data that a second application or offline copy will open.
const model=decode(bytes,'view.ply');
if(model.degree!==Math.max(...sources.map(s=>s.degree)))throw Error('Invalid colour data.');
if(preview){
  const {points,color,degree,count}=model;
  parentPort.postMessage({points,color,degree,count,kept},color?[points.buffer,color.buffer]:[points.buffer]);
}else{
  const sha256=createHash('sha256').update(bytes).digest('hex');
  const raw=isMarkedAsUntransferable(bytes.buffer)||bytes.byteLength!==bytes.buffer.byteLength?Uint8Array.from(bytes):bytes;
  parentPort.postMessage({raw,sha256,count:model.count,kept},[raw.buffer]);
}
