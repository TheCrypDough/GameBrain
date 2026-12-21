import {createHash} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {reviewClock} from './notes.mjs';

export const stillSchema=`
  CREATE TABLE IF NOT EXISTS frame_still(
    project_id TEXT NOT NULL REFERENCES project(id),
    movie TEXT NOT NULL REFERENCES library_version(id),
    clock TEXT NOT NULL CHECK(json_valid(clock)), frame INTEGER NOT NULL CHECK(frame>=0),
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    proof TEXT NOT NULL, PRIMARY KEY(project_id,movie,clock,frame)
  ) STRICT;
  PRAGMA user_version=155;
`;

const changed=()=>new StudioError('The picture or its timing has changed. Preview this frame again.',409);
const hash=data=>createHash('sha256').update(data).digest('hex');
const identify=({p,file,clock,frame})=>[p,file.id,JSON.stringify(clock),frame];
const proofFor=(key,digest)=>hash(JSON.stringify(['frame-still/1',...identify(key),key.file.sha256,digest]));

export function movieStills(db,write,saveVersion,pinVersion){
  function cached(key){
    const image=db.prepare(`SELECT a.kind,v.*,s.proof FROM frame_still s
      JOIN library_version v ON v.id=s.version_id JOIN library_asset a ON a.id=v.asset_id
      WHERE s.project_id=? AND s.movie=? AND s.clock=? AND s.frame=?`).get(...identify(key));
    if(image&&(image.proof!==proofFor(key,image.sha256)||image.kind!=='image'||image.preview!=='image/png'))throw changed();
    return image;
  }
  function keep(key,proof,prior,snapshot){
    return write(()=>{
      const {p,file,clock,frame}=key;
      const original=db.prepare(`SELECT v.* FROM library_version v JOIN project_library_version p ON p.version_id=v.id
        WHERE p.project_id=? AND v.id=?`).get(p,file.id);
      if(!original||original.sha256!==file.sha256)throw changed();
      const image=cached(key);
      if(image?.id!==prior?.id)throw changed();
      if(image){
        if(proof!==image.proof)throw changed();
        pinVersion(p,image.id);
        return {assetId:image.asset_id,versionId:image.id};
      }
      if(!snapshot||proofFor(key,snapshot.sha256)!==proof)throw changed();
      const label=`${Number(clock.fps.toFixed(3))} fps · ${(frame/clock.fps).toFixed(3)} s`;
      const title=file.title.slice(0,96).trimEnd().toWellFormed()+' · Frame '+frame;
      const {credit,rights,source}=original;
      const saved=saveVersion(null,{title,label,credit,rights,source,tool:'GameBrain · Frame notes'},snapshot);
      pinVersion(p,saved.versionId);
      db.prepare('INSERT INTO frame_still VALUES(?,?,?,?,?,?)').run(...identify(key),saved.versionId,proof);
      return saved;
    });
  }
  return {cached,keep};
}

function selection(book,p,id,data){
  const {file,clock:locked}=book.open(p,id);
  if(data?.digest!==file.sha256)throw changed();
  let clock;
  try{clock=reviewClock(data.clock??{});}
  catch(e){throw new StudioError(e.message);}
  if(locked&&JSON.stringify(locked)!==JSON.stringify(clock))throw changed();
  const {frame}=data;
  if(!Number.isInteger(frame)||frame<0||frame>=clock.frames)throw new StudioError('Choose a frame in this video.');
  return {p,file,frame,clock};
}

export async function movieFrame(p,id,value,{store,libraryFiles,sheetWorker,check}){
  if(!libraryFiles||!sheetWorker?.canRender||!sheetWorker.still)throw new StudioError('Enable local FFmpeg and the Studio Library first.',409);
  if(!['preview','pin'].includes(value?.mode)||value.mode==='pin'&&
    (typeof value.proof!=='string'||!/^[a-f0-9]{64}$/u.test(value.proof)))throw new StudioError('Preview this frame first.');
  function current(){
    check();
    return selection(store.frameNotes,p,id,value);
  }
  const key=current(),book=store.library.stills,prior=book.cached(key);
  if(prior)await libraryFiles.verify(key.file);
  const bytes=prior?await libraryFiles.readImage(prior):await sheetWorker.still({...key,check});
  const proof=proofFor(current(),hash(bytes));
  if(value.mode==='preview')return {bytes,proof};
  if(value.proof!==proof)throw changed();
  if(!prior)await libraryFiles.verify(key.file);
  const save=snapshot=>book.keep(current(),proof,prior,snapshot);
  const [image]=prior?[save()]:await libraryFiles.retainGeneratedSet([{filename:`frame-${key.frame}.png`,bytes}],
    ([snapshot])=>[save(snapshot)]);
  return image;
}

export async function serveStill(p,id,tools){
  const {request,response,formData}=tools;
  if(request.method!=='POST')throw new StudioError('Preview a paused frame first.',405);
  const {data}=await formData(request,2048,['data']);
  let value;
  try{value=JSON.parse(data);}catch{throw new StudioError('Check the selected frame.');}
  const result=await movieFrame(p,id,value,tools);
  if(value.mode==='preview'){
    const {bytes,proof}=result;
    response.writeHead(200,{'Content-Type':'image/png','Cache-Control':'private, no-store','X-Still-Proof':proof});
    return response.end(bytes);
  }
  response.writeHead(201,{'Content-Type':'application/json'}).end(JSON.stringify(result));
}
