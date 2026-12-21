import {parentPort,workerData} from 'node:worker_threads';
import {buildIsland} from './island.mjs';
import {snapshot} from './volume.mjs';
import {surface} from './surface.mjs';

try{
  const {world,cell}=buildIsland(workerData);
  let faces=0;
  for(const id of world.takeDirty()){
    faces+=surface(world,id).count;
    if(faces>120000)throw new Error('Use a smaller layout.');
  }
  parentPort.postMessage({cell,blocks:snapshot(world)});
}catch{
  parentPort.postMessage(null);
}
