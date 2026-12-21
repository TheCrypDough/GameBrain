import { fit,cameraOnFloor,photoRotation } from './frame.mjs';
import { compile,clear,cameraHit } from '../rooms/navigation.mjs';
import { contains } from '../rooms/geometry.mjs';
import { StudioError } from '../studio-fields.mjs';

const unavailable='This photo or floor changed. Reopen the camera check to choose a view.';
const missing='Pin the model and its source photos again to revisit the cameras.';

export function samePicture(photo,pin){
  return !!photo?.pinned&&photo.role!=='plan'&&photo.sha256===pin.sha256&&photo.revision===pin.revision;
}

// Only the exact saved picture can supply a reference. A check and a
// numbered photo may share a camera solution but have different pins.
function photographs(store,p,record,wanted){
  if(!record.pinned||!record.training)return [];
  const places=store.library.places;
  if(!places.reconstruction.get(p,record.place,record.parent).pinned)return [];
  const sources=new Map(places.rooms.sources(p,record.place).map(pic=>[pic.version,pic]));
  const all=[];
  function include(key,label,pose,pin){
    const photo=sources.get(pin.version);
    if(samePicture(photo,pin))
      all.push({key,label,pose,photo});
  }
  for(const pose of record.report.poses)
    include('p'+pose.index,'Photo '+(pose.index+1),pose,record.sources[pose.index]);
  const checks=store.viewChecks.history(p,record.place,record.capture);
  if(/^c[0-9a-f-]{36}$/.test(wanted)&&!checks.some(v=>'c'+v.id===wanted)){
    // A direct link may refer to a check older than the recent list.
    try{checks.push(store.viewChecks.open(p,wanted.slice(1),record.parent));}
    catch(e){if(!(e instanceof StudioError&&e.status===404))throw e;}
  }
  for(const check of checks)include('c'+check.id,'Extra photo v'+check.version,check.pose,
    {version:check.photo,revision:check.revision,sha256:check.sha256});
  return all;
}

export function floorRequest(store,p,record,at){
  if(at==null)return null;
  const photo=photographs(store,p,record,at).find(v=>v.key===at);
  if(!photo)throw new StudioError(unavailable,409);
  return {key:photo.key,label:photo.label};
}

export function stand(plan,model,frame,pose,fov){
  const local=cameraOnFloor(frame,pose,fov);
  const {east,north,heading,height,pitch}=local;
  if(!plan.floors.some(f=>contains(f.points,east,north)))
    return {issue:'This camera is outside the drawn floor. Choose a different photo or check the boundary in Plan.'};
  if(!clear(model,east,north))
    return {issue:'This camera is over an obstacle. Choose an open spot or check the geometry in Plan.'};
  if(!Number.isFinite(pitch)||Math.abs(pitch)>85)
    return {issue:'This camera points too nearly straight up or down. Choose a more level picture.'};
  const feet={east,north,heading,pitch:0,height:1.63,fov:72,seconds:2};
  if(height<.4||height>5||fov<25||fov>105||cameraHit(model,local)||
    model.ceilings.some(f=>f.height<=height&&contains(f.points,east,north)))
    return {feet,issue:'The camera would clip the room or exceed its lens or height limits. Try Eye level here.'};
  return {feet,eye:{...local,seconds:2},turn:photoRotation(frame,pose,local)};
}

function surveys(store,p,place,anchor){
  const {rooms,reconstruction}=store.library.places;
  if(anchor.pair){
    const {pins,frames,cut}=rooms.pair(p,place,anchor);
    return frames.map((frame,i)=>({record:reconstruction.find(p,pins[i].id),frame,cut}));
  }
  const record=reconstruction.get(p,place,anchor.capture);
  try{return [{record,frame:fit(record,anchor)}];}
  catch{throw new StudioError(missing,409);}
}

// A doorway keeps only one side of each scan. Don't suggest a photo from
// discarded space, even when the other model has a floor in that position.
function retained(cut,first,entry){
  if(!cut||!entry.feet)return entry;
  const {east,north}=entry.feet;
  const kept=cut.nx*(east-cut.x)+cut.nz*(-north-cut.z)>=-1e-6;
  return kept===first?entry:{issue:'This camera is on the other side of the join. Pick a photo from the kept side.'};
}

// Keep image identifiers inside the host. The private page gets local
// camera positions and choices, never a direct link into another room.
function resolve(store,p,place,version,query){
  const wanted=query.get('at'),anchor=version?.plan.anchor;
  const failed=issue=>({issue,choices:[]});
  if(!anchor)return null;
  if(wanted!==null&&query.get('on')!==version.id)return failed(unavailable);
  try{
    const choices=[],model=compile(version.plan);
    let selected,pin;
    for(const [i,{record,frame,cut}] of surveys(store,p,place,anchor).entries()){
      const prefix='ab'[i]+'.';
      const at=wanted?.startsWith(prefix)?wanted.slice(2):'';
      const {fov,width,height}=record.report;
      for(const {key,label,pose,photo} of photographs(store,p,record,at)){
        const entry=retained(cut,i===0,stand(version.plan,model,frame,pose,fov));
        const name=anchor.pair?'AB'[i]+' · '+label:label;
        const choice={key:prefix+key,label:name,...entry,metric:frame.metric,aspect:width/height};
        choices.push(choice);
        if(choice.key===wanted){
          selected=choice.key;
          if(choice.eye)pin=photo;
        }
      }
    }
    return {choices,selected,pin,issue:wanted!==null&&!selected?unavailable:choices.length?'':missing};
  }catch(e){
    if(e instanceof StudioError)return failed(missing);
    throw e;
  }
}

export function photoEntries(store,p,place,version,query){
  const data=resolve(store,p,place,version,query);
  if(!data)return null;
  const {choices,selected,issue}=data;
  return {choices,selected,issue};
}

export function referencePhoto(store,p,place,query){
  const version=store.library.places.rooms.latest(p,place);
  const pin=resolve(store,p,place,version,query)?.pin;
  if(!pin)throw new StudioError(unavailable,409);
  return store.library.version(pin.asset_id,pin.version);
}
