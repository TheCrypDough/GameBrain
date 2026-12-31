import {StudioError,required} from '../studio-fields.mjs';
import {editPositions} from './detail-store.mjs';
import {compose} from './reframe.mjs';

const invalid=()=>new StudioError('Check the camera path, format and zoom. The shot needs at least one position.');

export function readFraming(value,track,take=false){
  let data;
  try{data=JSON.parse(value)}catch{throw invalid()}
  if(!data||typeof data!=='object'||typeof data.ratio!=='string'||!['silent','source'].includes(data.sound))throw invalid();
  const {ratio,zoom,camera,anchor,sound,pin}=data;
  const path=editPositions(data,track);
  const points=path.map((p,i)=>p===false?track.points[i]:p&&{x:p[0],y:p[1],source:p[2]});
  const plan=compose(track,points,{ratio,zoom,camera,anchor});
  if(!plan)throw invalid();
  if(take&&pin!==undefined)throw invalid();
  const title=!take&&pin===undefined?'':required(data.title,'Shot title',80);
  if(!title.isWellFormed()||/[\u0000-\u001f\u007f]/u.test(title))throw invalid();
  return {settings:{ratio,zoom,camera,anchor,sound,path},plan,pin,title};
}
