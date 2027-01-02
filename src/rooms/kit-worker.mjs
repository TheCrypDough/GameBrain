import { workerData,parentPort,isMarkedAsUntransferable } from 'node:worker_threads';
import { kitFiles } from './kit.mjs';
import { locationFiles } from './location-kit.mjs';

// No client paths or input programs. Tile generation and packing stay off
// the web server. The two GLB buffers come from Buffer.concat.
const files=workerData.location?locationFiles(workerData):kitFiles(workerData);
// Small proxies sometimes share Node's buffer pool. Give each its own
// bytes, regardless of the runtime's pool size.
for(const [name,v] of Object.entries(files))
  if(isMarkedAsUntransferable(v.buffer)||v.buffer.byteLength!==v.length)files[name]=Uint8Array.from(v);
parentPort.postMessage(files,Object.values(files).map(v=>v.buffer));
